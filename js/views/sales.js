// views/sales.js — sales log by day, invoice details, returns and cancelling an invoice.

import { $, $$, I, S, U, ctx, esc, int, r2, today, addDays, newId, fdate, ftime,
  can, whoAmI, money, P, saleStats, payName, CODES, CURRENCIES, baseCur, rates, rateReady, conv, cashRound, fmtCur } from '../core.js?v=20261224202106';
import { ROUTES, AFTER, ACT, H, SHEET, openSheet, closeSheet, toast, ask, render } from '../ui.js?v=20261224202106';
import { Data, logOp } from '../data.js?v=20261224202106';
import { openReceipt, receiptPay } from './sell.js?v=20261224202106';
import { requestApproval } from './approvals.js?v=20261224202106';
import { openScanner } from '../scanner.js?v=20261224202106';

const cache = {};   // invoices older than the live window, fetched on demand
const getSale = id => S.sales[id] || cache[id];

ROUTES.sales = () => {
  const d = U.salesDay || today();
  return `<section class="band"><h1>سجل المبيعات</h1>
  <div class="row" style="margin-top:12px"><button class="btn ghost" data-act="day" data-d="-1">السابق</button><input type="date" id="slDate" value="${d}" max="${today()}"><button class="btn ghost" data-act="day" data-d="1" ${d >= today() ? 'disabled' : ''}>التالي</button></div>
  <div id="slBody" style="margin-top:14px"><p class="muted">جارِ التحميل…</p></div></section>`;
};
AFTER.sales = async () => {
  const d = U.salesDay || today();
  const list = (await Data.range('sales', d, d)).sort((a, b) => b.createdAt - a.createdAt);
  if (U.route !== 'sales') return;
  list.forEach(x => { cache[x.id] = x; });
  const R = saleStats(list), box = $('#slBody'); if (!box) return;
  box.innerHTML = `<div class="stats" style="margin-top:0"><div><span>صافي المبيعات</span><b>${money(R.net)}</b></div><div><span>فواتير</span><b>${R.count}</b></div><div><span>قطع</span><b>${R.pcs}</b></div>${can('costs') ? `<div><span>الربح</span><b>${money(R.profit - R.variable)}</b></div>` : ''}</div>
  ${can('allSales') ? '' : '<p class="muted small" style="margin-top:8px">عم تشوف فواتيرك انت بس.</p>'}
  ${cashBox(R)}
  ${list.length ? `<div class="res" style="margin-top:14px">${list.map(x => `<button class="rrow" data-act="openSale" data-id="${esc(x.id)}"><span><b>${x.type === 'return' ? 'مرتجع ' : ''}${esc(x.number)}</b> ${x.voided ? '<span class="badge b-bad">ملغاة</span>' : ''}${x.returnedQty && Object.keys(x.returnedQty).length ? '<span class="badge b-warn">فيها مرتجع</span>' : ''}<br>
    <small class="muted">${esc(ftime(x.createdAt))} · ${x.items.reduce((a, i) => a + i.qty, 0)} قطعة · ${esc(payName(x.paymentMethod))} · ${esc(x.seller || '')}</small></span>
    <b class="${x.type === 'return' ? 'neg' : ''}">${x.type === 'return' ? '− ' : ''}${money(x.total)}</b></button>`).join('')}</div>`
    : `<div class="empty small" style="margin-top:14px">${I.list}<p>ما في مبيعات بهاليوم.</p></div>`}`;
};

// Cash in the drawer from sales, per currency (received − change − refunds).
export function cashBox(R, title) {
  const rows = CODES.filter(c => R.cash[c] && (R.cash[c].in || R.cash[c].out));
  if (!rows.length) return '';
  return `<div class="card" style="margin-top:12px"><h2>${title || 'الصندوق من المبيعات'}</h2><div class="cashrows">${rows.map(c => { const v = R.cash[c]; return `<div><b>${CURRENCIES[c].name}</b><span>استلمنا ${fmtCur(v.in, c)}</span><span>طلع (فكة ومرتجع) ${fmtCur(v.out, c)}</span><b>${fmtCur(r2(v.in - v.out), c)}</b></div>`; }).join('')}</div></div>`;
}
function saleHtml() {
  const id = SHEET.id, x = getSale(id); if (!x) return '<p>الفاتورة مو موجودة.</p>';
  const rq = x.returnedQty || {}, left = x.items.some((it, i) => it.qty - (rq[i] || 0) > 0);
  return `<h2>${x.type === 'return' ? 'مرتجع' : 'فاتورة'} ${esc(x.number)}</h2><p class="muted">${esc(fdate(x.date))} · ${esc(ftime(x.createdAt))} · ${esc(x.seller || '')} · ${esc(payName(x.paymentMethod))}</p>${x.voided ? '<p class="badge b-bad">ملغاة</p>' : ''}
  <div class="hist">${x.items.map((it, i) => `<div><span>${esc(it.name)}<br><small class="muted">${esc(it.size)} · ${esc(it.color)} × ${it.qty}${rq[i] ? ` · رجع ${rq[i]}` : ''}</small></span><b>${money(it.qty * it.price)}</b></div>`).join('')}</div>
  <div class="tot">${x.discount ? `<div><span>الخصم</span><b>− ${money(x.discount)}</b></div>` : ''}<div class="grand"><span>الإجمالي</span><b>${money(x.total)}</b></div>${receiptPay(x).replace(/class="ln"/g, '')}${can('costs') && x.type !== 'return' ? `<div class="muted"><span>تكاليف متغيرة تلقائية</span><span>${money(x.variableCost || 0)}</span></div>` : ''}</div>${x.note ? `<p class="muted">${esc(x.note)}</p>` : ''}
  <div class="acts">${x.type !== 'return' && !x.voided && left ? `<button class="btn" data-act="returnStart" data-id="${esc(id)}">إرجاع قطع${can('returns') ? '' : ' (بموافقة المدير)'}</button>` : ''}<button class="btn ghost" data-act="showReceipt" data-id="${esc(id)}">الفاتورة</button>${x.type !== 'return' && !x.voided && !Object.keys(rq).length ? `<button class="btn ghost danger" data-act="voidSale" data-id="${esc(id)}">${can('void') ? 'إلغاء الفاتورة' : 'اطلب إلغاء الفاتورة'}</button>` : ''}</div>
  ${can('void') ? '' : '<p class="muted small">الفاتورة بعد ما تخلص بتنقفل. أي إلغاء أو مرتجع بيروح طلب للمدير.</p>'}`;
}
// Refunds use the rates of the original sale, so the customer gets back what they paid, in Syrian pounds.
// RT: { id, cur, qty: {lineIndex: n}, apId } — the return being prepared (apId when it carries out a request)
let RT = null;
const saleR = x => { const R = Object.assign({}, rates(), { USD: 1 }, x.rates || {}); return R; };
function readQty() { $$('.rt').forEach(i => { RT.qty[i.dataset.i] = Math.min(+i.dataset.max, int(i.value)); }); }
function refundValue() {
  const x = getSale(RT.id), f = x.subtotal ? x.total / x.subtotal : 1; let base = 0;
  for (const [i, n] of Object.entries(RT.qty)) if (n > 0) base += n * x.items[+i].price * f;
  base = r2(base);
  return { base, amount: cashRound(conv(base, x.currency || baseCur(), RT.cur, saleR(x)), RT.cur) };
}
function refreshRefund() { readQty(); const v = refundValue(), el = $('#rtTotal'); if (el) el.textContent = v.base ? `${fmtCur(v.amount, RT.cur)}${RT.cur !== baseCur() ? ' (' + money(v.base) + ')' : ''}` : '—'; }
function returnHtml() {
  const id = RT.id, x = getSale(id), rq = x.returnedQty || {}, R = saleR(x);
  if (!R[RT.cur]) RT.cur = baseCur();
  return `<h2>إرجاع قطع — ${esc(x.number)}</h2>
  <p class="muted">المرتجع بس على هالفاتورة الأصلية. امسح باركود كل قطعة راجعة، أو اكتب العدد.${RT.apId ? ' (طلب من موظف)' : ''}</p>
  <div class="acts"><button class="btn ghost" data-act="returnScan">${I.scan}امسح القطعة الراجعة</button></div>
  <p class="muted small">بنرجّع المبلغ بالليرة السورية، على سعر يوم البيع.</p>
  ${x.items.map((it, i) => { const m = it.qty - (rq[i] || 0); return m > 0 ? `<div class="bcr"><span><b>${esc(it.name)}</b><br><small class="muted">${esc(it.size)} · ${esc(it.color)} · <span class="mono">${esc(it.barcode)}</span> · بقي ${m}</small></span><span>${money(it.price)}</span><input class="rt" data-i="${i}" data-max="${m}" inputmode="numeric" placeholder="0" value="${RT.qty[i] || ''}" aria-label="عدد المرتجع"></div>` : ''; }).join('')}
  <div class="tot"><div class="grand"><span>بنرجّع للزبون</span><b id="rtTotal">—</b></div></div>
  <div class="acts"><button class="btn big" data-act="returnSave">${can('returns') ? 'تأكيد المرتجع' : 'اطلب موافقة المدير'}</button></div>`;
}
function openReturn(id, apId, lines) {
  RT = { id, cur: 'SYP', qty: {}, apId: apId || null };
  for (const l of lines || []) RT.qty[l.i] = l.qty;
  openSheet(returnHtml(), 'return'); refreshRefund();
}
export function startReturn(id, apId, lines) {
  const go = () => openReturn(id, apId, lines);
  if (getSale(id)) go();
  else Data.range('sales', '0000-00-00', today()).then(list => { list.forEach(x => { cache[x.id] = x; }); if (getSale(id)) go(); else toast('الفاتورة مو موجودة'); });
}
async function saveReturn() {
  readQty();
  const id = RT.id, x = getSale(id), rq = Object.assign({}, x.returnedQty || {}), f = x.subtotal ? x.total / x.subtotal : 1, items = [], lines = [];
  for (const [i, n0] of Object.entries(RT.qty)) { const n = Math.min(x.items[+i].qty - (rq[i] || 0), n0); if (n > 0) { items.push(Object.assign({}, x.items[+i], { qty: n })); lines.push({ i: +i, qty: n }); rq[i] = (rq[i] || 0) + n; } }
  if (!items.length) { toast('امسح أو اكتب القطع المرتجعة'); return; }
  if (!can('returns')) { closeSheet(); await requestApproval('return', Object.assign({ id }, x), { lines, items: items.map(i => ({ name: i.name, size: i.size, color: i.color, barcode: i.barcode, qty: i.qty })) }); return; }
  const total = r2(items.reduce((a, i) => a + i.qty * i.price, 0) * f), rid = newId(), v = refundValue();
  const ret = { number: x.number, date: today(), createdAt: Date.now(), type: 'return', refSaleId: id, seller: ctx.me.name, createdBy: whoAmI(), paymentMethod: x.paymentMethod,
    items, lines, subtotal: total, discount: 0, total, variableCost: 0, note: '',
    currency: x.currency || baseCur(), rates: x.rates || {}, refund: { currency: RT.cur, amount: v.amount } };
  if (RT.apId) ret.approvalId = RT.apId;
  const byProduct = {};
  for (const it of items) (byProduct[it.productId] = byProduct[it.productId] || []).push([['variants', it.barcode, 'qty'], it.qty], [['variants', it.barcode, 'sold'], -it.qty]);
  const ops = [{ op: 'set', col: 'sales', id: rid, data: ret }, { op: 'merge', col: 'sales', id, data: { returnedQty: rq } },
    logOp('return', `رجّع ${items.reduce((a, i) => a + i.qty, 0)} قطعة من فاتورة ${x.number} وردّ ${fmtCur(v.amount, RT.cur)}`, rid)];
  for (const pid in byProduct) if (P(pid)) ops.push({ op: 'inc', col: 'products', id: pid, f: byProduct[pid] });
  if (RT.apId) ops.push({ op: 'merge', col: 'approvals', id: RT.apId, data: { status: 'approved', decidedByName: ctx.me.name } });
  if (cache[id]) cache[id].returnedQty = rq;
  const ok = await Data.commit(ops); if (!ok) return;
  openReceipt(Object.assign({ id: rid }, ret)); if (U.route === 'sales') render();
}
export async function voidSale(id, apId) {
  const x = getSale(id) || S.sales[id];
  if (!x) { toast('الفاتورة مو موجودة'); return; }
  if (!can('void')) { closeSheet(); await requestApproval('void', Object.assign({ id }, x)); return; }
  if (!(await ask(`رح تنلغى الفاتورة ${x.number} وترجع قطعها للمخزون. متأكد؟`, 'إلغاء الفاتورة', true))) return;
  const byProduct = {};
  for (const it of x.items) (byProduct[it.productId] = byProduct[it.productId] || []).push([['variants', it.barcode, 'qty'], it.qty], [['variants', it.barcode, 'sold'], -it.qty]);
  const ops = [{ op: 'merge', col: 'sales', id, data: { voided: true, voidedBy: ctx.me.name, voidedAt: Date.now() } },
    logOp('void', `ألغى فاتورة ${x.number} (${money(x.total)}، بائعها ${x.seller || '—'})${apId ? ' بطلب من الموظف' : ''}`, id)];
  for (const pid in byProduct) if (P(pid)) ops.push({ op: 'inc', col: 'products', id: pid, f: byProduct[pid] });
  if (apId) ops.push({ op: 'merge', col: 'approvals', id: apId, data: { status: 'approved', decidedByName: ctx.me.name } });
  const ok = await Data.commit(ops); if (!ok) return;
  if (cache[id]) cache[id].voided = true;
  closeSheet(); toast('انلغت الفاتورة'); if (U.route === 'sales') render();
}

Object.assign(ACT, {
  openSale: t => openSheet('', 'sale', { id: t.dataset.id, refresh: saleHtml }),
  returnStart: t => openReturn(t.dataset.id),
  returnSave: () => saveReturn(),
  returnScan: () => { readQty(); const keep = RT; openScanner('field', code => {
    RT = keep; const x = getSale(RT.id), rq = x.returnedQty || {};
    const i = x.items.findIndex((it, k) => it.barcode === code && (RT.qty[k] || 0) < it.qty - (rq[k] || 0));
    if (i < 0) toast('هالقطعة مو بهالفاتورة، أو رجعت كلها'); else { RT.qty[i] = (RT.qty[i] || 0) + 1; toast('انضافت للمرتجع'); }
    openSheet(returnHtml(), 'return'); refreshRefund();
  }); },
  voidSale: t => voidSale(t.dataset.id),
  showReceipt: t => openReceipt(Object.assign({ id: t.dataset.id }, getSale(t.dataset.id))),
  day: t => { const d = addDays(U.salesDay || today(), +t.dataset.d); if (d > today()) return; U.salesDay = d; render(); }
});
H.input.push(t => { if (t.classList.contains('rt') && RT) refreshRefund(); });
H.change.push(t => { if (t.id === 'slDate') { U.salesDay = t.value > today() ? today() : t.value; render(); } });
