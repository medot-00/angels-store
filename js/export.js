// export.js — getting data out (and back in).
//   • Full export: a ZIP of clean CSV tables + one JSON file. Made for moving to another program later.
//   • Backup: one JSON file that this system can restore.
//   • Stock sheet: a CSV with Arabic headers to open in Excel.
// The layout of every table is documented in docs/DATA.md.

import { need, today, csv, r2, can, unitCost, costAt, variantsOf, S } from './core.js?v=20261224202106';
import { ACT, H, toast, ask, render, saveFile } from './ui.js?v=20261224202106';
import { Data, COLLECTIONS, logOp } from './data.js?v=20261224202106';

const FORMAT = { app: 'angels-store', version: 1 };
const iso = t => (t ? new Date(t).toISOString() : '');

export function toTables(all) {
  const t = {
    products: [['id', 'name', 'category', 'supplier', 'price', 'cost', 'shipping', 'min_qty', 'labels_printed', 'note', 'created_at', 'updated_at']],
    cost_history: [['product_id', 'product_name', 'from', 'cost', 'shipping']],
    variants: [['barcode', 'product_id', 'product_name', 'size', 'color', 'qty', 'sold']],
    sales: [['id', 'number', 'date', 'created_at', 'type', 'ref_sale_id', 'seller', 'created_by', 'payment_method', 'currency', 'subtotal', 'discount', 'total', 'variable_cost', 'voided',
      'rate_syp', 'pay_currency', 'paid_usd', 'paid_syp', 'change_currency', 'change_amount', 'refund_currency', 'refund_amount', 'note', 'total_syp', 'approval_id']],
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
      x.refund ? x.refund.currency : '', x.refund ? x.refund.amount : '', x.note, x.totalSYP ?? '', x.approvalId || '']);
    (x.items || []).forEach((i, n) => t.sale_items.push([id, x.number, x.date, x.type, n, i.productId, i.barcode, i.name, i.size, i.color, i.category, i.qty, i.price, i.listPrice ?? '',
      i.cost != null ? i.cost : (costAt(i.productId, x.createdAt) ?? ''), (x.returnedQty || {})[n] || 0]));
  }
  for (const [id, m] of Object.entries(all.stockMoves || {}))
    for (const l of m.lines || []) t.stock_moves.push([id, m.date, iso(m.createdAt), m.type, m.reason, m.by, l.productId, l.barcode, l.name, l.size, l.color, l.change]);
  for (const [id, e] of Object.entries(all.expenses || {})) { const o = e.original || {}; t.expenses.push([id, e.date, iso(e.createdAt), e.name, e.amount, e.kind, o.currency || '', o.amount || '', o.rate || '', e.by, e.note]); }
  for (const [id, h] of Object.entries(all.rateHistory || {})) t.rate_history.push([id, h.date, iso(h.createdAt), h.SYP, h.source || '', h.official || '', h.margin ?? '', h.by]);
  for (const [id, a] of Object.entries(all.activity || {})) t.activity.push([id, a.date, iso(a.createdAt), a.by, a.createdBy, a.action, a.text, a.ref]);

  // money actually handed over, one row per currency, with the rate that sale used
  t.payments = [['sale_id', 'sale_number', 'date', 'kind', 'currency', 'amount', 'syp_per_usd', 'usd_equivalent']];
  for (const [id, x] of Object.entries(all.sales || {})) {
    if (x.voided) continue;
    const rate = +(x.rates || {}).SYP || 0, usd = (c, v) => (c === 'USD' ? v : rate ? r2(v / rate) : '');
    for (const [c, v] of Object.entries(x.paid || {})) t.payments.push([id, x.number, x.date, 'received', c, v, rate || '', usd(c, v)]);
    if (x.change && x.change.amount) t.payments.push([id, x.number, x.date, 'change_given', x.change.currency, -x.change.amount, rate || '', usd(x.change.currency, -x.change.amount)]);
    if (x.refund && x.refund.amount) t.payments.push([id, x.number, x.date, 'refund', x.refund.currency, -x.refund.amount, rate || '', usd(x.refund.currency, -x.refund.amount)]);
  }
  // requests for the manager's yes (cancel, return, discount above the cap) and who decided
  t.approvals = [['id', 'date', 'kind', 'sale_id', 'summary', 'status', 'requested_by', 'requested_at', 'decided_by', 'decided_at', 'used_by_sale']];
  for (const [id, a] of Object.entries(all.approvals || {})) t.approvals.push([id, a.date, a.kind, a.saleId || '', a.summary, a.status, a.createdBy, iso(a.requestedAt), a.decidedBy || '', iso(a.decidedAt), a.usedBy || '']);

  // A standard double-entry journal in dollars, for importing into an accounting program.
  t.chart_of_accounts = [['code', 'name', 'type'], ...ACCOUNTS];
  t.journal = [['entry_id', 'date', 'account_code', 'account_name', 'debit', 'credit', 'reference', 'memo']];
  const name = Object.fromEntries(ACCOUNTS.map(a => [a[0], a[1]]));
  const post = (eid, date, lines, ref, memo) => { for (const [acc, dr, cr] of lines) if (r2(dr) || r2(cr)) t.journal.push([eid, date, acc, name[acc], r2(dr) || '', r2(cr) || '', ref, memo]); };
  for (const [id, x] of Object.entries(all.sales || {})) {
    if (x.voided) continue;
    const cost = r2((x.items || []).reduce((a, i) => a + i.qty * (i.cost != null ? +i.cost : (costAt(i.productId, x.createdAt) || 0)), 0));
    if (x.type === 'return') {
      post(id, x.date, [['4200', x.total, 0], ['1010', 0, x.total]], x.number, 'مرتجع');
      if (cost) post(id, x.date, [['1200', cost, 0], ['5000', 0, cost]], x.number, 'رجوع البضاعة للمخزون');
    } else {
      post(id, x.date, [['1010', x.total, 0], ['4100', x.discount || 0, 0], ['4000', 0, r2(x.total + (x.discount || 0))]], x.number, 'بيع');
      if (cost) post(id, x.date, [['5000', cost, 0], ['1200', 0, cost]], x.number, 'تكلفة البضاعة المباعة');
      if (x.variableCost) post(id + '-v', x.date, [['6100', x.variableCost, 0], ['1010', 0, x.variableCost]], x.number, 'تكاليف بيع متغيرة');
    }
  }
  for (const [id, e] of Object.entries(all.expenses || {})) post(id, e.date, [['6000', e.amount, 0], ['1010', 0, e.amount]], id, e.name || 'مصروف');
  for (const [id, m] of Object.entries(all.stockMoves || {})) {
    if (m.type !== 'receive' && m.type !== 'opening') continue;
    const value = r2((m.lines || []).reduce((a, l) => a + (+l.change || 0) * (costAt(l.productId, m.createdAt) || 0), 0));
    if (value) post(id, m.date, [['1200', value, 0], [m.type === 'opening' ? '3000' : '2000', 0, value]], id, m.type === 'opening' ? 'رصيد أول للمخزون' : 'استلام بضاعة');
  }
  return t;
}
// The simple chart of accounts the journal uses. Amounts are in US dollars.
export const ACCOUNTS = [
  ['1010', 'Cash (Syrian pounds, valued in USD)', 'asset'],
  ['1200', 'Inventory', 'asset'],
  ['2000', 'Accounts payable - suppliers', 'liability'],
  ['3000', "Owner's equity", 'equity'],
  ['4000', 'Sales', 'revenue'],
  ['4100', 'Sales discounts', 'contra-revenue'],
  ['4200', 'Sales returns', 'contra-revenue'],
  ['5000', 'Cost of goods sold', 'expense'],
  ['6000', 'Operating expenses', 'expense'],
  ['6100', 'Variable selling costs', 'expense']
];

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
