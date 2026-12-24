// export.js — getting data out (and back in).
//   • Full export: a ZIP of clean CSV tables + one JSON file. Made for moving to another program later.
//   • Backup: one JSON file that this system can restore.
//   • Stock sheet: a CSV with Arabic headers to open in Excel.
// The layout of every table is documented in docs/DATA.md.

import { need, today, csv, r2, can, unitCost, costAt, variantsOf, S } from './core.js';
import { ACT, H, toast, ask, render, saveFile } from './ui.js';
import { Data, COLLECTIONS, logOp } from './data.js';

const FORMAT = { app: 'angels-store', version: 1 };
const iso = t => (t ? new Date(t).toISOString() : '');

export function toTables(all) {
  const t = {
    products: [['id', 'name', 'category', 'supplier', 'price', 'cost', 'shipping', 'min_qty', 'labels_printed', 'note', 'created_at', 'updated_at']],
    cost_history: [['product_id', 'product_name', 'from', 'cost', 'shipping']],
    variants: [['barcode', 'product_id', 'product_name', 'size', 'color', 'qty', 'sold']],
    sales: [['id', 'number', 'date', 'created_at', 'type', 'ref_sale_id', 'seller', 'created_by', 'payment_method', 'currency', 'subtotal', 'discount', 'total', 'variable_cost', 'voided',
      'rate_syp', 'pay_currency', 'paid_usd', 'paid_syp', 'change_currency', 'change_amount', 'refund_currency', 'refund_amount', 'note']],
    sale_items: [['sale_id', 'sale_number', 'date', 'type', 'line', 'product_id', 'barcode', 'name', 'size', 'color', 'category', 'qty', 'price', 'list_price', 'cost', 'returned_qty']],
    stock_moves: [['move_id', 'date', 'created_at', 'type', 'reason', 'by', 'product_id', 'barcode', 'name', 'size', 'color', 'change']],
    expenses: [['id', 'date', 'created_at', 'name', 'amount', 'kind', 'original_currency', 'original_amount', 'original_rate', 'by', 'note']],
    rate_history: [['id', 'date', 'created_at', 'syp_per_usd', 'source', 'official_rate', 'margin_percent', 'by']],
    activity: [['id', 'date', 'created_at', 'by', 'created_by', 'action', 'text', 'ref']]
  };
  for (const [id, p] of Object.entries(all.products || {})) {
    const c = (all.productCosts || {})[id] || {};
    t.products.push([id, p.name, p.category, c.supplier || '', p.price, c.cost ?? '', c.shipping ?? '', p.minQty, p.labelsPrinted ? 1 : 0, p.note, iso(p.createdAt), iso(p.updatedAt)]);
    for (const h of c.history || []) t.cost_history.push([id, p.name, iso(h.at), h.cost, h.shipping]);
    for (const v of variantsOf(p)) t.variants.push([v.barcode, id, p.name, v.size, v.color, v.qty, v.sold || 0]);
  }
  for (const [id, x] of Object.entries(all.sales || {})) {
    const r = x.rates || {}, pd = x.paid || {};
    t.sales.push([id, x.number, x.date, iso(x.createdAt), x.type, x.refSaleId || '', x.seller, x.createdBy || '', x.paymentMethod, x.currency || all.settings?.currency || 'USD', x.subtotal, x.discount, x.total, x.variableCost || 0, x.voided ? 1 : 0,
      r.SYP || '', x.payCurrency || '', pd.USD || '', pd.SYP || '', x.change ? x.change.currency : '', x.change ? x.change.amount : '',
      x.refund ? x.refund.currency : '', x.refund ? x.refund.amount : '', x.note]);
    (x.items || []).forEach((i, n) => t.sale_items.push([id, x.number, x.date, x.type, n, i.productId, i.barcode, i.name, i.size, i.color, i.category, i.qty, i.price, i.listPrice ?? '',
      i.cost != null ? i.cost : (costAt(i.productId, x.createdAt) ?? ''), (x.returnedQty || {})[n] || 0]));
  }
  for (const [id, m] of Object.entries(all.stockMoves || {}))
    for (const l of m.lines || []) t.stock_moves.push([id, m.date, iso(m.createdAt), m.type, m.reason, m.by, l.productId, l.barcode, l.name, l.size, l.color, l.change]);
  for (const [id, e] of Object.entries(all.expenses || {})) { const o = e.original || {}; t.expenses.push([id, e.date, iso(e.createdAt), e.name, e.amount, e.kind, o.currency || '', o.amount || '', o.rate || '', e.by, e.note]); }
  for (const [id, h] of Object.entries(all.rateHistory || {})) t.rate_history.push([id, h.date, iso(h.createdAt), h.SYP, h.source || '', h.official || '', h.margin ?? '', h.by]);
  for (const [id, a] of Object.entries(all.activity || {})) t.activity.push([id, a.date, iso(a.createdAt), a.by, a.createdBy, a.action, a.text, a.ref]);
  return t;
}

async function exportAll() {
  toast('عم نجهّز البيانات…');
  try {
    const [all] = await Promise.all([Data.all(), need('zip')]);
    const zip = new window.JSZip(), tables = toTables(all);
    for (const [name, rows] of Object.entries(tables)) zip.file(name + '.csv', csv(rows));
    zip.file('angels-data.json', JSON.stringify(Object.assign({}, FORMAT, { exportedAt: new Date().toISOString() }, all), null, 1));
    zip.file('README.txt', 'Angels store data export\n\nCSV tables (UTF-8, comma separated):\n' + Object.keys(tables).map(n => '  ' + n + '.csv').join('\n') +
      '\n\nangels-data.json holds everything, including settings.\nColumn meanings: docs/DATA.md in the project.\n');
    Data.commit([logOp('export', 'صدّر كل البيانات')]);
    saveFile(`angels-data-${today()}.zip`, await zip.generateAsync({ type: 'blob' }), 'application/zip');
  } catch (e) { console.error(e); toast('ما قدرنا نجهّز الملف — تأكد من الإنترنت'); }
}
async function backup() {
  toast('عم نجهّز النسخة…');
  const all = await Data.all();
  Data.commit([logOp('export', 'نزّل نسخة احتياطية')]);
  saveFile(`angels-backup-${today()}.json`, JSON.stringify(Object.assign({}, FORMAT, { exportedAt: new Date().toISOString() }, all)), 'application/json');
}
async function importFile(f) {
  let j; try { j = JSON.parse(await f.text()); } catch (e) { toast('الملف مو نسخة احتياطية صحيحة'); return; }
  if (j.app !== FORMAT.app) { toast('الملف مو نسخة احتياطية من هالسستم'); return; }
  const n = COLLECTIONS.reduce((a, c) => a + Object.keys(j[c] || {}).length, 0);
  if (!(await ask(`رح نضيف ${n} سجل من النسخة (${(j.exportedAt || '').slice(0, 10)}). السجلات اللي إلها نفس الرقم رح تنستبدل. نكمل؟`, 'استرجاع'))) return;
  const ops = [];
  if (j.settings) ops.push({ op: 'merge', col: 'settings', data: j.settings });
  if (j.rates && j.rates.SYP) ops.push({ op: 'set', col: 'rates', data: j.rates });
  for (const c of COLLECTIONS) for (const [id, d] of Object.entries(j[c] || {})) ops.push({ op: 'set', col: c, id, data: d });
  Data.commit(ops); toast('تم الاسترجاع'); render();
}
function stockSheet() {
  const mg = can('costs'), rows = [['الموديل', 'الفئة', 'المقاس', 'اللون', 'الباركود', 'المتوفر', 'المباع', 'سعر البيع', ...(mg ? ['التكلفة'] : [])]];
  for (const [id, p] of Object.entries(S.products)) for (const v of variantsOf(p)) rows.push([p.name, p.category, v.size, v.color, v.barcode, v.qty, v.sold || 0, p.price, ...(mg ? [r2(unitCost(id))] : [])]);
  saveFile(`stock-${today()}.csv`, csv(rows), 'text/csv');
}

Object.assign(ACT, {
  exportAll: () => exportAll(),
  backup: () => backup(),
  importStart: () => document.getElementById('importIn').click(),
  csvStock: () => stockSheet()
});
H.change.push(t => { if (t.id === 'importIn') { const f = t.files[0]; t.value = ''; if (f) importFile(f); } });
