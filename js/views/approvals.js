// views/approvals.js — requests that need the manager's yes.
//   void     : cancel a finished invoice (staff can't touch an invoice once it is done)
//   return   : take pieces back on an original invoice
//   discount : a sale whose discount is above the cap the owner set (settings.discountCapPct)
// A request is approvals/{id}: { kind, saleId, summary, items, discount, total, lines, status, createdBy, requestedByName }.
// The database decides who may ask and who may answer (public.commit_ops), and writes every request and
// decision to the activity log itself. For void and return, the manager who approves carries out the change.

import { $, I, S, U, ctx, esc, r2, today, newId, fshort, ftime, st, can, isOwner, whoAmI, money, num, payName } from '../core.js?v=20261225110714';
import { ACT, openSheet, closeSheet, toast, ask, render, refreshSheet, SHEET } from '../ui.js?v=20261225110714';
import { Data } from '../data.js?v=20261225110714';

const KIND = { void: 'إلغاء فاتورة', return: 'مرتجع', discount: 'خصم أكبر من المسموح' };
export const canDecide = kind => kind === 'void' ? can('void') : kind === 'return' ? can('returns') : can('void');

// Discount cap in percent. The manager (void permission) and the owner have no cap.
export const discountCap = () => (can('void') ? 100 : can('discount') ? Math.min(100, Math.max(0, num(st().discountCapPct ?? 10))) : 0);
export const discountPct = (list, charged) => (list > 0 ? Math.max(0, (list - charged) / list * 100) : 0);

const mine = () => Object.entries(S.approvals).filter(([, a]) => a.createdBy === whoAmI());
export const pendingFor = () => Object.entries(S.approvals).filter(([, a]) => a.status === 'pending' && canDecide(a.kind))
  .sort((a, b) => (a[1].requestedAt || 0) - (b[1].requestedAt || 0));

const cartKey = items => items.map(i => i.barcode + 'x' + i.qty).sort().join(',');
// An approved, unused discount request of mine for exactly this cart at this total (or more).
export function pendingDiscount(items, t) {
  const k = cartKey(items);
  const hit = mine().find(([, a]) => a.kind === 'discount' && a.status === 'approved' && !a.usedBy && a.cartKey === k && t.total >= (+a.total || 0) - 0.01);
  return hit ? hit[0] : null;
}

// The line under the payment box on the sell screen, while a discount request is out.
export function discountRequestBox(t) {
  if (can('void') || !U.cart.length) return '';
  const k = cartKey(U.cart), a = mine().filter(([, x]) => x.kind === 'discount' && x.cartKey === k && !x.usedBy).sort((x, y) => (y[1].requestedAt || 0) - (x[1].requestedAt || 0))[0];
  if (!a) return `<p class="muted small">تقدر تعطي خصم لحد ${discountCap()}%. أكتر من هيك بيروح طلب للمدير.</p>`;
  const x = a[1];
  if (x.status === 'pending') return `<p class="warnc">طلب الخصم عند المدير هلق — بس يوافق بتقدر تكمّل البيع.</p>`;
  if (x.status === 'approved') return `<p class="okc">المدير وافق على الخصم (${money(x.total)}). كمّل البيع.</p>`;
  if (x.status === 'rejected') return `<p class="danger">المدير رفض الخصم. رجّع السعر أو غيّر الخصم.</p>`;
  return '';
}

// Send a request. sale: the invoice (void/return) or the cart as a would-be invoice (discount).
export async function requestApproval(kind, sale, extra) {
  const what = kind === 'void' ? `إلغاء فاتورة ${sale.number} (${money(sale.total)})`
    : kind === 'return' ? `مرتجع ${extra.items.reduce((a, i) => a + i.qty, 0)} قطعة من فاتورة ${sale.number}`
    : `خصم ${r2(discountPct(sale.items.reduce((a, i) => a + i.qty * i.listPrice, 0), sale.total))}% على فاتورة ${money(sale.total)}`;
  if (!(await ask(`هالشي بدو موافقة المدير: ${what}. نبعتله طلب؟`, 'ابعت الطلب'))) return null;
  const id = newId();
  const data = Object.assign({ kind, date: today(), saleId: kind === 'discount' ? '' : sale.id, number: sale.number || '', summary: what,
    requestedByName: ctx.me.name, total: sale.total, discount: sale.discount || 0 }, extra || {});
  if (kind === 'discount') { data.items = sale.items.map(i => ({ productId: i.productId, barcode: i.barcode, name: i.name, size: i.size, color: i.color, qty: i.qty, price: i.price, listPrice: i.listPrice })); data.cartKey = cartKey(sale.items); }
  const ok = await Data.commit([{ op: 'set', col: 'approvals', id, data }]);
  if (ok) toast('انبعت الطلب للمدير'); render();
  return ok ? id : null;
}

/* ---------- the manager's list ---------- */
export function approvalsBanner() {
  const n = pendingFor().length;
  return n ? `<button class="ratebar warn" data-act="approvals"><span>${n} ${n === 1 ? 'طلب' : 'طلبات'} ناطرة موافقتك</span><small>اضغط لتشوفها</small></button>` : '';
}
function listHtml() {
  const list = pendingFor();
  return `<h2>طلبات ناطرة موافقتك</h2>${list.length ? `<div class="hist">${list.map(([id, a]) => `<div><span><b>${esc(KIND[a.kind] || a.kind)}</b> · ${esc(a.requestedByName || a.createdBy)}<br>
    <small class="muted">${esc(a.summary || '')}${a.requestedAt ? ' · ' + esc(fshort(new Date(a.requestedAt).toISOString().slice(0, 10))) + ' ' + esc(ftime(a.requestedAt)) : ''}</small>
    ${a.kind === 'discount' && a.items ? `<br><small class="muted">${a.items.map(i => `${esc(i.name)} ${esc(i.size)}·${esc(i.color)} ×${i.qty}: ${money(i.price)}${i.listPrice > i.price ? ` (سعرها ${money(i.listPrice)})` : ''}`).join('<br>')}${a.discount ? `<br>خصم الفاتورة ${money(a.discount)}` : ''}</small>` : ''}</span>
    <span class="row wrap" style="justify-content:flex-end"><button class="btn" data-act="apYes" data-id="${esc(id)}">موافق</button><button class="btn ghost danger" data-act="apNo" data-id="${esc(id)}">رفض</button></span></div>`).join('')}</div>`
    : '<p class="muted">ما في طلبات هلق.</p>'}`;
}

async function decide(id, yes) {
  const a = S.approvals[id]; if (!a || a.status !== 'pending') return;
  if (!yes) {
    if (!(await ask('رفض الطلب؟', 'رفض', true))) return;
    await Data.commit([{ op: 'merge', col: 'approvals', id, data: { status: 'rejected', decidedByName: ctx.me.name } }]);
    toast('انرفض الطلب'); refreshSheet(); render(); return;
  }
  if (a.kind === 'discount') {
    await Data.commit([{ op: 'merge', col: 'approvals', id, data: { status: 'approved', decidedByName: ctx.me.name } }]);
    toast('وافقت على الخصم'); refreshSheet(); render(); return;
  }
  // void / return: the manager does it now, from the original invoice
  const sales = await import('./sales.js?v=20261225110714');
  closeSheet();
  if (a.kind === 'void') sales.voidSale(a.saleId, id);
  else sales.startReturn(a.saleId, id, a.lines);
}

Object.assign(ACT, {
  approvals: () => openSheet('', 'approvals', { refresh: listHtml }),
  apYes: t => decide(t.dataset.id, true),
  apNo: t => decide(t.dataset.id, false)
});
