// views/sell.js — selling: scan or search, cart, discount, payment, receipt.

import { $, $$, I, S, U, ctx, esc, num, r2, pad, today, newId, uniq, digits, fshort, ftime,
  st, can, whoAmI, money, P, variantsOf, sizesOf, unitCost, findBarcode, calcVariableCost, PAYMENT_METHODS, payName,
  CODES, CURRENCIES, baseCur, rates, rateReady, conv, cashRound, fmtCur, altLine, rateText, PAY_CUR, toPay, payMoney } from '../core.js?v=20261225111050';
import { requestApproval, discountCap, discountPct, pendingDiscount, discountRequestBox } from './approvals.js?v=20261225111050';
import { rateBar } from './rates.js?v=20261225111050';
import { ROUTES, ACT, H, SHEET, openSheet, closeSheet, toast, ask, render, changed } from '../ui.js?v=20261225111050';
import { Data, logOp } from '../data.js?v=20261225111050';
import { matrix } from './items.js?v=20261225111050';
import { openScanner } from '../scanner.js?v=20261225111050';

export function addToCart(id, barcode, quiet) {
  const p = P(id); if (!p || !p.variants[barcode]) return;
  const v = p.variants[barcode], line = U.cart.find(l => l.barcode === barcode), inCart = line ? line.qty : 0;
  if (line) line.qty++;
  else U.cart.push({ productId: id, barcode, name: p.name, size: v.size, color: v.color, qty: 1, price: +p.price || 0 });
  if (inCart + 1 > (+v.qty || 0)) toast(`انتبه: المتوفر بالسستم من ${v.size} · ${v.color} هو ${+v.qty || 0}`);
  else if (!quiet) toast('انضافت للسلة');
  if (U.route === 'sell') changed();
}
function totals() {
  const subtotal = U.cart.reduce((a, l) => a + l.qty * l.price, 0), d = can('discount') ? num(U.discount) : 0;
  const discount = Math.min(subtotal, U.discountType === 'percent' ? subtotal * d / 100 : d);
  return { subtotal: r2(subtotal), discount: r2(discount), total: r2(subtotal - discount), pcs: U.cart.reduce((a, l) => a + l.qty, 0) };
}
const totalsHtml = () => { const t = totals(); return `<div><span>المجموع</span><b>${money(t.subtotal)}</b></div>${t.discount ? `<div><span>الخصم</span><b>− ${money(t.discount)}</b></div>` : ''}<div><span>الإجمالي بالدولار</span><b>${money(t.total)}</b></div><div class="grand"><span>المطلوب بالليرة</span><b>${payMoney(t.total)}</b></div>`; };

/* ---------- paying in dollars, Syrian pounds, riyals, or a mix ---------- */
// the shop's usual currency — or the base currency while its rate is not set yet
// Syrian law: the customer pays in Syrian pounds only.
const payMode = () => PAY_CUR;
const dueIn = (total, cur) => cashRound(conv(total, baseCur(), cur), cur);
// What the customer gave, what that is worth, and the change.
function payState(total) {
  const R = rates(), base = baseCur(), mode = payMode(), paid = {};
  const used = mode === 'mixed' ? CODES.filter(c => num(U.paid[c]) > 0) : [mode];
  const missing = used.filter(c => !rateReady(c, R));
  if (missing.length) return { missing };
  if (mode === 'mixed') used.forEach(c => { paid[c] = num(U.paid[c]); });
  else paid[mode] = U.paid[mode] === '' || U.paid[mode] == null ? dueIn(total, mode) : num(U.paid[mode]);
  if (!Object.keys(paid).length) paid[base] = total;
  const got = Object.entries(paid).reduce((a, [c, v]) => a + conv(v, c, base, R), 0);
  // cash rounding is not a debt: allow half a rounding step in any currency used
  const tol = Math.max(0.005, ...Object.keys(paid).map(c => conv((c === 'SYP' ? num(st().roundSYP) || 1 : 0.01) / 2, c, base, R)));
  const diff = got - total;
  const changeCur = U.changeCur && rateReady(U.changeCur, R) ? U.changeCur : (mode === 'mixed' ? (rateReady('SYP', R) ? 'SYP' : base) : mode);
  const change = diff > tol ? { currency: changeCur, amount: cashRound(conv(diff, base, changeCur, R), changeCur) } : null;
  return { paid, got, diff, short: diff < -tol, change, changeCur, R };
}
function payRes() {
  const t = totals(); if (!U.cart.length) return '';
  const p = payState(t.total), mode = payMode();
  if (p.missing) return `<p class="warnc">حط سعر ${p.missing.map(c => CURRENCIES[c].name).join(' و')} أول (زر سعر الصرف فوق).</p>`;
  const lines = [];
  if (mode !== 'mixed' && mode !== baseCur()) lines.push(`<div class="grand2"><span>المطلوب ${CURRENCIES[mode].inName}</span><b>${fmtCur(dueIn(t.total, mode), mode)}</b></div>`);
  if (mode === 'mixed') lines.push(`<div><span>المجموع المستلم</span><b>${money(p.got)}</b></div>`);
  if (p.short) { const sc = mode === 'mixed' ? (rateReady('SYP', p.R) ? 'SYP' : baseCur()) : mode;
    lines.push(`<div class="warnc"><span>ناقص</span><b>${fmtCur(cashRound(conv(-p.diff, baseCur(), sc, p.R), sc), sc)}${sc !== baseCur() ? ' (' + money(-p.diff) + ')' : ''}</b></div>`);
    if (can('discount')) lines.push('<div><span class="muted small">الزبون فاصل؟</span><button class="btn ghost" data-act="shortAsDiscount">اعتبر الفرق خصم</button></div>'); }
  else if (p.change) lines.push(`<div class="okc"><span>الفكة للزبون</span><b>${fmtCur(p.change.amount, p.change.currency)}</b></div>`);
  else if (mode === 'mixed' || (U.paid[mode] !== '' && U.paid[mode] != null)) lines.push('<div class="okc"><span>المبلغ مضبوط</span><b>✓</b></div>');
  return lines.join('');
}
function payBox() {
  const t = totals(), mode = payMode();
  const input = c => `<label>${mode === 'mixed' ? 'استلمت ' + CURRENCIES[c].name : 'الزبون دفع (اتركه فاضي إذا دفع المطلوب بالضبط)'}<div class="curin"><input class="paid" data-c="${c}" inputmode="decimal" value="${esc(U.paid[c])}" placeholder="${mode === 'mixed' ? '0' : esc(dueIn(t.total, c).toLocaleString('en-US'))}"><span>${CURRENCIES[c].symbol}</span></div></label>`;
  return `<div class="paybox">${rateBar()}
    <div class="sublabel">الزبون بيدفع بالليرة السورية</div>
    <div>${input(mode)}</div>
    <div class="tot" id="payRes">${payRes()}</div></div>`;
}
function refreshPay() {
  $('#cTot').innerHTML = totalsHtml(); const pr = $('#payRes'); if (pr) pr.innerHTML = payRes();
  const t = totals(); if (payMode() !== 'mixed') $$('.paid').forEach(i => { i.placeholder = dueIn(t.total, i.dataset.c).toLocaleString('en-US'); });
}
function results() {
  const q = digits(U.sellQuery).trim().toLowerCase(); if (!q) return '';
  const ex = findBarcode(q);
  if (ex) return `<button class="rrow" data-act="addCart" data-id="${esc(ex.id)}" data-b="${esc(ex.barcode)}"><span><b>${esc(ex.p.name)}</b><br><small class="muted">${esc(ex.v.size)} · ${esc(ex.v.color)} · متوفر ${+ex.v.qty || 0}</small></span><span class="btn pink">أضف</span></button>`;
  const list = Object.entries(S.products).filter(([, p]) => (p.name + ' ' + (p.category || '')).toLowerCase().includes(q)).slice(0, 12);
  if (!list.length) return '<p class="muted">ما لقينا شي بهالاسم.</p>';
  return list.map(([id, p]) => `<button class="rrow" data-act="pick" data-id="${esc(id)}"><span><b>${esc(p.name)}</b><br><small class="muted">${esc(sizesOf(p).filter(s => variantsOf(p).some(v => v.size === s && v.qty > 0)).join('، ') || 'ما في متوفر')}</small></span><span class="price">${money(p.price)}</span></button>`).join('');
}
ROUTES.sell = () => {
  // On a shared device (no accounts) the seller is picked; with accounts it is always whoever is signed in.
  const s = st(), pick = ctx.mode === 'local' && !ctx.realMe;
  const sellers = pick ? uniq([ctx.me.name, ...(s.sellers || []), ...Object.values(S.members).map(m => m.name)].filter(Boolean)) : [ctx.me.name];
  if (!U.seller || !sellers.includes(U.seller)) U.seller = ctx.me.name;
  const t = totals();
  return `<section class="band"><div class="sec-h"><h1>بيع</h1>${U.cart.length ? '<button class="link" data-act="clearCart">تفريغ السلة</button>' : ''}</div>
  <div class="sellbar"><button class="btn scanbtn" data-act="scan" data-mode="sell">${I.scan}امسح</button><input id="qSell" type="search" placeholder="اسم القطعة أو رقم الباركود" value="${esc(U.sellQuery)}" autocomplete="off" enterkeyhint="search"></div>
  <div id="sellRes" class="res">${results()}</div></section>
  <section class="band">${U.cart.length ? `<div class="cart">${U.cart.map((l, i) => {
    const p = P(l.productId), av = p && p.variants[l.barcode] ? +p.variants[l.barcode].qty || 0 : 0;
    return `<div class="cl"><div class="cl-t"><b>${esc(l.name)}</b><small>${esc(l.size)} · ${esc(l.color)} · <span class="mono">${esc(l.barcode)}</span>${l.qty > av ? ` · <em class="warnc">المتوفر ${av}</em>` : ''}${p && +p.price > l.price ? ` · سعرها ${esc(money(p.price))}` : ''}</small></div>
      <div class="cl-c"><div class="step"><button data-act="cartQty" data-i="${i}" data-d="-1" aria-label="أقل">−</button><span>${l.qty}</span><button data-act="cartQty" data-i="${i}" data-d="1" aria-label="أكثر">+</button></div>
      <input class="pr" data-i="${i}" inputmode="decimal" value="${l.price}" aria-label="بكم انباعت هالقطعة" ${can('discount') || !(p && +p.price > 0) ? '' : 'readonly'}><button class="x" data-act="rmLine" data-i="${i}" aria-label="شيل من السلة">×</button></div></div>`;
  }).join('')}</div>` : `<div class="empty small">${I.bag}<p>السلة فاضية. امسح باركود القطعة أو ابحث عنها بالاسم.</p></div>`}
  <div class="card pay" style="margin-top:14px">
    <div class="grid2">${can('discount') ? `<label>خصم على الفاتورة<div class="row"><input id="cDisc" inputmode="decimal" value="${esc(U.discount)}" placeholder="0"><button class="chip on" data-act="discType" style="min-width:56px">${U.discountType === 'percent' ? '%' : esc(CURRENCIES[baseCur()].symbol)}</button></div></label>` : ''}
    ${pick ? `<label>البائع<select id="cSeller">${sellers.map(n => `<option ${n === U.seller ? 'selected' : ''}>${esc(n)}</option>`).join('')}</select></label>` : `<p class="muted" style="align-self:end">البائع: <b>${esc(ctx.me.name)}</b></p>`}</div>
    <div class="chips">${PAYMENT_METHODS.map(([k, l]) => `<button class="chip ${U.payment === k ? 'on' : ''}" data-act="pay" data-k="${k}">${l}</button>`).join('')}</div>
    <input id="cNote" placeholder="ملاحظة على الفاتورة (اختياري)" value="${esc(U.saleNote)}">
    <div class="tot" id="cTot">${totalsHtml()}</div>
    ${U.cart.length ? payBox() + discountRequestBox(totals()) : ''}
    <button class="btn big" data-act="checkout" ${U.cart.length ? '' : 'disabled'}>إتمام البيع · ${t.pcs} قطعة</button>
  </div></section>`;
};
function openPicker(id) {
  const p = P(id);
  openSheet(`<h2>${esc(p.name)}</h2><p class="muted">اختار المقاس واللون — الرقم هو المتوفر.</p>${matrix(id, p, { act: 'pickCell' })}<p class="price" style="margin-top:10px">${money(p.price)}</p>`, 'pick');
}
const invoiceNo = (d = new Date()) => pad(d.getMonth() + 1) + pad(d.getDate()) + '-' + Math.random().toString(36).slice(2, 6).toUpperCase();

/* ---------- "sold": one piece, after a scan or a tap ----------
   The seller confirms how much was paid and in which currency (pounds or dollars).
   The sale is stored in the base currency (dollars) at today's rate; the amount actually handed over
   is kept too (paid), so a changing pound never changes what was earned. Can be undone for 5 minutes. */
export const UNDO_MS = 5 * 60e3;
let SOLD = null;   // { id, barcode, cur, scan, done }
const listIn = (p, c) => c === baseCur() ? r2(+p.price || 0) : cashRound(conv(+p.price || 0, baseCur(), c), c);
export function openSold(id, barcode, scan) {
  const p = P(id); if (!p || !p.variants[barcode]) return;
  SOLD = { id, barcode, cur: PAY_CUR, scan: !!scan, done: null };
  openSheet(soldHtml(), 'sold'); const e = $('#soldEq'); if (e) e.textContent = soldEq();
}
function soldEq() {
  const p = P(SOLD.id), el = document.getElementById('soldAmt'); if (!p || !el) return '';
  const amt = num(el.value), base = baseCur(); if (!amt) return '';
  const inBase = SOLD.cur === base ? r2(amt) : r2(conv(amt, SOLD.cur, base)), diff = r2(inBase - (+p.price || 0));
  return (SOLD.cur !== base ? `يعني ${money(inBase)} — بينحفظ بالدولار. ` : '')
    + (!(+p.price > 0) ? '' : Math.abs(diff) < 0.01 ? 'بسعر القطعة.' : diff > 0 ? `أعلى من سعر القطعة بـ ${money(diff)}.` : '');
}
// The shop price is fixed (only management changes it). The seller types either the discount or what was paid;
// each one fills in the other, in the currency the customer paid with.
function soldSync(from) {
  const p = P(SOLD.id), list = listIn(p, SOLD.cur), d = $('#soldDisc'), a = $('#soldAmt'); if (!a) return;
  if (from === 'disc' && d) { const v = Math.min(list, Math.max(0, num(d.value))); a.value = d.value === '' ? list : r2(list - v); }
  if (from === 'amt' && d) d.value = num(a.value) && num(a.value) < list ? r2(list - num(a.value)) : '';
  $('#soldEq').textContent = soldEq();
}
function soldHtml() {
  const p = P(SOLD.id); if (!p) return '<p>القطعة انحذفت.</p>';
  const v = p.variants[SOLD.barcode], R = rates();
  if (SOLD.done) {
    const d = SOLD.done;
    return `<h2>${I.check} انسجلت البيعة</h2><div class="flash"><span>${esc(d.text)}</span></div>
    <p class="muted">باقي من ${esc(v ? v.size + ' · ' + v.color : '')}: ${v ? +v.qty || 0 : 0}</p>
    <div class="acts"><button class="btn big" data-act="soldNext">${I.scan} امسح القطعة الجاية</button></div>
    <div class="acts"><button class="btn ghost" data-act="soldReceipt">${I.print}الفاتورة</button><button class="btn ghost" data-act="soldUndo">${can('void') ? 'تراجع (غلط)' : 'اطلب إلغاء من المدير'}</button><button class="btn ghost" data-act="close">خلص</button></div>`;
  }
  const q = +v.qty || 0;
  return `<h2>${esc(p.name)}</h2><p class="muted">${esc(v.size)} · ${esc(v.color)} · <span class="mono">${esc(SOLD.barcode)}</span> · متوفر ${q}</p>
  ${q <= 0 ? '<p class="warnc">الكمية بالسستم صفر. إذا انباعت فعلاً كمّل، وصحّح المخزون بعدين بالجرد.</p>' : ''}
  <div class="rates one"><div><span>سعر القطعة</span><b>${+p.price > 0 ? money(p.price) : 'ما إلها سعر لسا'}</b>${+p.price > 0 && altLine(+p.price) ? `<small class="muted">${esc(altLine(+p.price))}</small>` : ''}</div></div>
  <div class="sublabel">الزبون بيدفع بالليرة السورية</div>
  ${!rateReady('SYP', R) ? '<p class="warnc">للبيع لازم يكون سعر الدولار محدد اليوم. اطلب من المدير يحطه.</p>' : ''}
  ${!(+p.price > 0) ? `<p class="warnc">هالقطعة ما إلها سعر لسا. اكتب بكم انباعت، وبتنسجل بسجل العمليات.</p>
  <label>بكم انباعت؟<div class="curin"><input id="soldAmt" inputmode="decimal" value=""><span class="soldSym">${CURRENCIES[SOLD.cur].symbol}</span></div></label>`
  : can('discount') ? `<div class="grid2">
    <label>خصم للزبون<div class="curin"><input id="soldDisc" inputmode="decimal" value="" placeholder="0"><span class="soldSym">${CURRENCIES[SOLD.cur].symbol}</span></div></label>
    <label>بكم انباعت؟<div class="curin"><input id="soldAmt" inputmode="decimal" value="${listIn(p, SOLD.cur)}"><span class="soldSym">${CURRENCIES[SOLD.cur].symbol}</span></div></label></div>`
  : `<label>بكم انباعت؟<div class="curin"><input id="soldAmt" inputmode="decimal" value="${listIn(p, SOLD.cur)}" readonly><span class="soldSym">${CURRENCIES[SOLD.cur].symbol}</span></div></label>
  <p class="muted small">البيع بسعر القطعة. للخصم لازم صلاحية من المدير.</p>`}
  <p id="soldEq" class="muted"></p>
  <div class="acts sticky"><button class="btn big" data-act="soldConfirm" ${rateReady('SYP', R) ? '' : 'disabled'}>${I.check} تم البيع</button></div>`;
}
function soldConfirm() {
  const p = P(SOLD.id), v = p && p.variants[SOLD.barcode]; if (!v) return;
  const R = rates(), base = baseCur(), cur = SOLD.cur, free = can('discount') || !(+p.price > 0), amt = free ? num($('#soldAmt').value) : listIn(p, cur);
  if (!(amt > 0)) { toast('اكتب المبلغ'); return; }
  if (!rateReady(cur, R)) { toast('حط سعر الدولار أول'); return; }
  const list = r2(+p.price || 0), now = new Date(), sid = newId();
  // paid exactly the shop price in pounds: keep the dollar price exact (no rounding drift)
  const price = list > 0 && amt === listIn(p, cur) ? list : (cur === base ? r2(amt) : r2(conv(amt, cur, base, R)));
  if (list > 0 && discountPct(list, price) > discountCap() + 0.01) { toast(`الخصم أكبر من ${discountCap()}% — من شاشة البيع فيك تطلب موافقة المدير`); return; }
  if (!(list > 0) && !can('void')) { toast('هالقطعة ما إلها سعر. اطلب من المدير يحط سعرها أول.'); return; }
  const items = [{ productId: SOLD.id, barcode: SOLD.barcode, name: p.name, size: v.size, color: v.color, qty: 1, price, listPrice: list, category: p.category || '' }];
  const sale = { number: invoiceNo(now), date: today(), createdAt: now.getTime(), type: 'sale', quick: true, seller: ctx.me.name, createdBy: whoAmI(), paymentMethod: 'cash',
    items, subtotal: price, discount: 0, total: price, variableCost: calcVariableCost(items, price, 'cash'), note: '',
    currency: base, rates: rateReady('SYP', R) ? { SYP: R.SYP } : {}, payCurrency: cur, paid: { [cur]: amt }, totalSYP: amt };
  const what = `${p.name} ${v.size} · ${v.color}`, paidTxt = fmtCur(amt, cur) + (cur !== base ? ` يعني ${money(price)}` : '');
  const ops = [{ op: 'set', col: 'sales', id: sid, data: sale },
    { op: 'inc', col: 'products', id: SOLD.id, f: [[['variants', SOLD.barcode, 'qty'], -1], [['variants', SOLD.barcode, 'sold'], 1]] }];
  if (!(list > 0)) ops.push(logOp('discount', `باع ${what} بـ ${paidTxt} وما كان إلها سعر`, sid));
  else if (price < list - 0.01) ops.push(logOp('discount', `باع ${what} بـ ${paidTxt} وسعرها ${money(list)} (خصم ${money(list - price)})`, sid));
  Data.commit(ops);
  SOLD.done = { saleId: sid, sale: Object.assign({ id: sid }, sale), text: `${what} انباعت بـ ${paidTxt}` };
  $('#sheetBody').innerHTML = soldHtml();
}
// Undo a sale made by this person in the last 5 minutes (stock goes back, the invoice is marked cancelled).
// A finished invoice is locked: only someone with the "void" permission cancels it; anyone else sends a request.
export function undoQuick(id) {
  const x = S.sales[id]; if (!x || x.voided) return false;
  if (!can('void')) { requestApproval('void', Object.assign({ id }, x)); return true; }
  const ops = [{ op: 'merge', col: 'sales', id, data: { voided: true, voidedBy: ctx.me.name, voidedAt: Date.now() } }, logOp('void', `تراجع عن بيع ${x.items.map(i => `${i.name} ${i.size} · ${i.color}`).join('، ')} (${money(x.total)})`, id)];
  for (const it of x.items) if (P(it.productId)) ops.push({ op: 'inc', col: 'products', id: it.productId, f: [[['variants', it.barcode, 'qty'], it.qty], [['variants', it.barcode, 'sold'], -it.qty]] });
  Data.commit(ops); toast('تم التراجع، والقطعة رجعت للمخزون'); return true;
}

function checkout() {
  if (!U.cart.length) return;
  const t = totals(), id = newId(), now = new Date(), ps = payState(t.total);
  if (ps.missing) { toast('سعر الدولار مو محدد اليوم — اطلب من المدير يحطه'); return; }
  if (ps.short) { toast('المبلغ المدفوع أقل من المطلوب'); return; }
  // the item's cost is NOT stored on the sale (staff may not see costs); reports look it up in productCosts by date
  const items = U.cart.map(l => { const p = P(l.productId); return { productId: l.productId, barcode: l.barcode, name: l.name, size: l.size, color: l.color, qty: l.qty, price: r2(l.price), listPrice: p ? +p.price || 0 : r2(l.price), category: p ? p.category || '' : '' }; });
  const sale = {
    number: invoiceNo(now),
    date: today(), createdAt: now.getTime(), type: 'sale', seller: U.seller || ctx.me.name, createdBy: whoAmI(), paymentMethod: U.payment,
    items, subtotal: t.subtotal, discount: t.discount, total: t.total, variableCost: calcVariableCost(items, t.total, U.payment), note: U.saleNote.trim(),
    currency: baseCur(), rates: Object.fromEntries(CODES.filter(c => c !== 'USD' && rateReady(c, ps.R)).map(c => [c, ps.R[c]])),
    payCurrency: payMode(), paid: ps.paid, totalSYP: toPay(t.total, ps.R)
  };
  // above the discount cap the manager has to approve this exact cart first
  const listTotal = r2(items.reduce((a, i) => a + i.qty * i.listPrice, 0)), ap = pendingDiscount(items, t);
  if ((discountPct(listTotal, t.total) > discountCap() + 0.01 || items.some(i => !(i.listPrice > 0))) && !can('void')) {
    if (!ap) { requestApproval('discount', Object.assign({ id }, sale)); return; }
    sale.approvalId = ap;
  }
  if (ps.change) sale.change = ps.change;
  const byProduct = {};
  for (const it of items) (byProduct[it.productId] = byProduct[it.productId] || []).push([['variants', it.barcode, 'qty'], -it.qty], [['variants', it.barcode, 'sold'], it.qty]);
  const ops = [{ op: 'set', col: 'sales', id, data: sale }];
  for (const pid in byProduct) if (P(pid)) ops.push({ op: 'inc', col: 'products', id: pid, f: byProduct[pid] });
  // discounts and price changes go to the activity log
  const off = r2(items.reduce((a, i) => a + i.qty * Math.max(0, i.listPrice - i.price), 0) + t.discount);
  if (off > 0) ops.push(logOp('discount', `باع فاتورة ${sale.number} بخصم ${money(off)} (الإجمالي ${money(t.total)})`, id));
  Data.commit(ops);
  U.cart = []; U.discount = ''; U.saleNote = ''; U.sellQuery = ''; U.paid = { USD: '', SYP: '' }; U.changeCur = '';
  openReceipt(Object.assign({ id }, sale)); render();
}
// "14,200 ل.س" — what was handed over
const paidText = x => Object.entries(x.paid || {}).map(([c, v]) => fmtCur(v, c)).join(' + ');
const saleRates = x => Object.assign({ USD: 1 }, x.rates || {});
// The customer's invoice is in Syrian pounds, at the rate saved with the sale.
const hasRate = x => !!saleRates(x).SYP || (x.currency || baseCur()) === 'SYP';
const lineSYP = (n, x) => fmtCur(cashRound(conv(n, x.currency || baseCur(), 'SYP', saleRates(x)), 'SYP'), 'SYP');
const totalSYP = x => x.totalSYP != null ? fmtCur(x.totalSYP, 'SYP') : lineSYP(x.total, x);
export function receiptText(x) {
  const s = st(), m = n => hasRate(x) ? lineSYP(n, x) : money(n);
  return [s.storeName, x.type === 'return' ? 'مرتجع للفاتورة ' + x.number : 'فاتورة رقم ' + x.number, fshort(x.date) + ' ' + ftime(x.createdAt), x.seller ? 'البائع: ' + x.seller : '', '',
    ...x.items.map(i => `${i.name} (${i.size}/${i.color}) ×${i.qty} = ${m(i.qty * i.price)}`), '',
    x.discount ? 'الخصم: ' + m(x.discount) : '', 'الإجمالي: ' + (hasRate(x) ? totalSYP(x) : money(x.total)),
    x.paid ? 'المدفوع: ' + paidText(x) : '', x.change ? 'الفكة: ' + fmtCur(x.change.amount, x.change.currency) : '',
    x.refund ? 'المرتجع للزبون: ' + fmtCur(x.refund.amount, x.refund.currency) : '',
    'الدفع: ' + payName(x.paymentMethod), '', s.receiptFooter, s.phone]
    .filter((l, i, a) => l !== '' || a[i - 1] !== '').join('\n');
}
// Payment lines for staff screens (they see the dollar total too).
export function receiptPay(x) {
  const out = [];
  if (hasRate(x)) out.push(`<div class="ln"><span>بالليرة</span><b>${totalSYP(x)}</b></div>`);
  if (x.paid) out.push(`<div class="ln"><span>المدفوع</span><span>${esc(paidText(x))}</span></div>`);
  if (x.change) out.push(`<div class="ln"><span>الفكة</span><span>${fmtCur(x.change.amount, x.change.currency)}</span></div>`);
  if (x.refund) out.push(`<div class="ln"><span>المرتجع للزبون</span><b>${fmtCur(x.refund.amount, x.refund.currency)}</b></div>`);
  if (x.rates && x.rates.SYP) out.push(`<div class="ln" style="font-size:12px"><span>سعر الصرف</span><span>الدولار = ${esc(rateText(saleRates(x)))}</span></div>`);
  return out.join('');
}
// The invoice the customer gets: pounds only, the same on screen, on paper and on WhatsApp.
export function invoiceHtml(x) {
  const s = st(), m = n => hasRate(x) ? lineSYP(n, x) : money(n);
  return `<div class="receipt invoice"><img src="assets/logo-pink.png" alt="${esc(s.storeName)}"><div style="text-align:center">${esc(s.address || '')}${s.phone ? ' · ' + esc(s.phone) : ''}</div><hr>
  <div class="ln"><span>${x.type === 'return' ? 'مرتجع للفاتورة' : 'فاتورة'} ${esc(x.number)}</span><span>${esc(fshort(x.date))} ${esc(ftime(x.createdAt))}</span></div>
  ${x.seller ? `<div class="ln"><span>البائع</span><span>${esc(x.seller)}</span></div>` : ''}<hr>
  ${x.items.map(i => `<div class="ln"><span>${esc(i.name)}<br><small>${esc(i.size)} · ${esc(i.color)} × ${i.qty} · <span class="mono">${esc(i.barcode)}</span></small></span><b>${m(i.qty * i.price)}</b></div>`).join('')}<hr>
  ${x.discount ? `<div class="ln"><span>الخصم</span><span>− ${m(x.discount)}</span></div>` : ''}<div class="ln" style="font-size:18px"><b>الإجمالي</b><b>${hasRate(x) ? totalSYP(x) : money(x.total)}</b></div>
  ${x.paid ? `<div class="ln"><span>المدفوع</span><span>${esc(paidText(x))}</span></div>` : ''}${x.change ? `<div class="ln"><span>الفكة</span><span>${fmtCur(x.change.amount, x.change.currency)}</span></div>` : ''}
  ${x.refund ? `<div class="ln"><span>المرتجع للزبون</span><b>${fmtCur(x.refund.amount, x.refund.currency)}</b></div>` : ''}
  <div class="ln"><span>الدفع</span><span>${esc(payName(x.paymentMethod))}</span></div>${x.voided ? '<div class="ln"><b>ملغاة</b></div>' : ''}<hr><div style="text-align:center">${esc(s.receiptFooter || '')}</div></div>`;
}
// Print through the phone's or computer's own print dialog, sized for the shop's paper.
export function printInvoice(x) {
  const paper = st().invoicePaper || '80mm', box = document.getElementById('printArea');
  box.className = 'paper-' + paper.replace(/\W/g, '');
  box.innerHTML = invoiceHtml(x);
  let pg = document.getElementById('printPage');
  if (!pg) { pg = document.createElement('style'); pg.id = 'printPage'; document.head.appendChild(pg); }
  pg.textContent = paper === 'A4' ? '@page{size:A4;margin:14mm}' : `@page{size:${paper} auto;margin:3mm}`;
  const img = box.querySelector('img'), go = () => setTimeout(() => window.print(), 50);
  if (img && !img.complete) { img.onload = go; img.onerror = go; } else go();
}
export function openReceipt(x) {
  openSheet(`<h2>${x.type === 'return' ? 'تم المرتجع' : 'تم البيع'}</h2>${invoiceHtml(x)}
  <div class="acts"><button class="btn" data-act="printReceipt">${I.print}طباعة</button><a class="btn ghost" href="https://wa.me/?text=${encodeURIComponent(receiptText(x))}" target="_blank" rel="noopener">أرسل عالواتساب</a><button class="btn ghost" data-act="copyReceipt">نسخ</button><button class="btn ghost" data-act="close">${x.type === 'return' ? 'تم' : 'بيع جديد'}</button></div>`, 'receipt', { sale: x });
}

Object.assign(ACT, {
  soldConfirm: () => soldConfirm(),
  soldNext: () => openScanner('quick'),
  soldUndo: () => { if (SOLD && SOLD.done && undoQuick(SOLD.done.saleId)) closeSheet(); },
  soldReceipt: () => { if (!SOLD || !SOLD.done) return; const id = SOLD.done.saleId; openReceipt(S.sales[id] ? Object.assign({ id }, S.sales[id]) : SOLD.done.sale); },
  printReceipt: () => { if (SHEET && SHEET.sale) printInvoice(SHEET.sale); },
  shortAsDiscount: () => {   // the customer paid less: record the difference as a discount
    const t = totals(), p = payState(t.total); if (!p.short) return;
    U.discountType = 'amount'; U.discount = String(r2(t.discount - p.diff)); render();
  },
  addCart: t => { addToCart(t.dataset.id, t.dataset.b); if (SHEET && SHEET.kind !== 'scan') closeSheet(); if (U.route !== 'sell') location.hash = '#sell'; else render(); },
  pick: t => openPicker(t.dataset.id),
  pickCell: t => { addToCart(t.dataset.id, t.dataset.b); closeSheet(); U.sellQuery = ''; render(); },
  cartQty: t => { const l = U.cart[+t.dataset.i]; l.qty = Math.max(1, l.qty + +t.dataset.d); render(); },
  rmLine: t => { U.cart.splice(+t.dataset.i, 1); render(); },
  clearCart: async () => { if (await ask('تفريغ السلة؟', 'تفريغ', true)) { U.cart = []; render(); } },
  discType: () => { U.discountType = U.discountType === 'percent' ? 'amount' : 'percent'; render(); },
  pay: t => { U.payment = t.dataset.k; render(); },
  checkout: () => checkout(),
  copyReceipt: async () => { try { await navigator.clipboard.writeText(receiptText(SHEET.sale)); toast('انتسخت'); } catch (e) { toast('ما قدرنا ننسخ'); } }
});
H.input.push(t => {
  if (t.id === 'soldAmt') { soldSync('amt'); return; }
  if (t.id === 'soldDisc') { soldSync('disc'); return; }
  if (t.id === 'qSell') { U.sellQuery = t.value; $('#sellRes').innerHTML = results(); }
  else if (t.id === 'cDisc') { U.discount = t.value; refreshPay(); }
  else if (t.classList.contains('pr') && U.cart[+t.dataset.i]) { U.cart[+t.dataset.i].price = num(t.value); refreshPay(); }
  else if (t.classList.contains('paid')) { U.paid[t.dataset.c] = t.value; const pr = $('#payRes'); if (pr) pr.innerHTML = payRes(); }
  else if (t.id === 'cNote') U.saleNote = t.value;
});
H.change.push(t => { if (t.id === 'cSeller') U.seller = t.value; });
H.key.push((e, t) => {
  if (e.key === 'Enter' && t.id === 'qSell') {
    e.preventDefault(); const f = findBarcode(t.value);
    if (f) { addToCart(f.id, f.barcode); U.sellQuery = ''; render(); const i = $('#qSell'); if (i) i.focus(); }
  }
});
