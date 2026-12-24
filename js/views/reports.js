// views/reports.js — profit & loss for any period, best sellers, slow movers, breakdowns, stock value.

import { $, U, esc, today, addDays, dstr, fshort, ftime, csv, S, can, money, saleStats, inventoryStats, totalQty, unitCost, bars, payName,
  CODES, CURRENCIES, baseCur, fmtCur, r2, altLine, costAt } from '../core.js?v=20261224202612';
import { cashBox } from './sales.js?v=20261224202612';
import { ROUTES, AFTER, ACT, H, render, saveFile } from '../ui.js?v=20261224202612';
import { Data } from '../data.js?v=20261224202612';

const PERIODS = [['today', 'اليوم'], ['yesterday', 'أمس'], ['week', 'هالأسبوع'], ['month', 'هالشهر'], ['lastMonth', 'الشهر الماضي'], ['year', 'هالسنة'], ['custom', 'فترة مخصصة']];
export function periodRange(p) {
  const t = today(), d = new Date();
  switch (p) {
    case 'today': return [t, t];
    case 'yesterday': { const y = addDays(t, -1); return [y, y]; }
    case 'week': return [addDays(t, -((d.getDay() + 1) % 7)), t];          // week starts on Saturday
    case 'lastMonth': return [dstr(new Date(d.getFullYear(), d.getMonth() - 1, 1)), dstr(new Date(d.getFullYear(), d.getMonth(), 0))];
    case 'year': return [t.slice(0, 4) + '-01-01', t];
    case 'custom': return [U.from || t.slice(0, 8) + '01', U.to || t];
    default: return [t.slice(0, 8) + '01', t];
  }
}
ROUTES.reports = () => {
  const [a, b] = periodRange(U.period);
  return `<section class="band"><h1>التقارير</h1><div class="period" style="margin-top:12px">${PERIODS.map(([k, l]) => `<button class="chip ${U.period === k ? 'on' : ''}" data-act="period" data-k="${k}">${l}</button>`).join('')}</div>
  ${U.period === 'custom' ? `<div class="grid2" style="margin-top:10px"><label>من<input type="date" id="rpFrom" value="${a}"></label><label>إلى<input type="date" id="rpTo" value="${b}"></label></div>` : ''}
  <p class="muted" style="margin-top:8px">${esc(fshort(a))}${a !== b ? ' — ' + esc(fshort(b)) : ''}</p><div id="rep"><p class="muted">جارِ الحساب…</p></div></section>`;
};
let token = null, last = null;
AFTER.reports = async () => {
  const [a, b] = periodRange(U.period), tk = a + b; token = tk;
  const [sl, ex] = await Promise.all([Data.range('sales', a, b), Data.range('expenses', a, b)]);
  if (token !== tk || U.route !== 'reports') return;
  last = { a, b, sales: sl };
  const R = saleStats(sl);
  const vx = ex.filter(e => e.kind === 'variable').reduce((s, e) => s + e.amount, 0), fx = ex.filter(e => e.kind !== 'variable').reduce((s, e) => s + e.amount, 0);
  const gross = R.profit, contribution = gross - R.variable - vx, net = contribution - fx;
  const perPiece = R.pcs > 0 ? contribution / R.pcs : 0, breakEven = perPiece > 0 ? Math.ceil(fx / perPiece) : null;
  const top = Object.values(R.byItem).sort((x, y) => y.qty - x.qty).slice(0, 8);
  const sold = new Set(Object.keys(R.byItem));
  const slow = Object.entries(S.products).filter(([id, p]) => !sold.has(id) && totalQty(p) > 0).map(([id, p]) => ({ id, p, q: totalQty(p), v: totalQty(p) * (can('costs') ? unitCost(id) : +p.price || 0) })).sort((x, y) => y.v - x.v).slice(0, 8);
  const inv = inventoryStats(), row = (l, v, c) => `<div class="${c || ''}"><span>${l}</span><b class="${v < 0 ? 'neg' : ''}">${money(v)}</b></div>`;
  const exByCur = {}; for (const e of ex) { const c = e.original ? e.original.currency : baseCur(); exByCur[c] = (exByCur[c] || 0) + (e.original ? e.original.amount : e.amount); }
  const netAlt = altLine(net);
  // Without the costs permission there is no profit to show (costs are never sent to that phone): sales only.
  const full = can('costs'), exp = can('expenses');
  const head = full
    ? `<div class="finding"><span>صافي الربح بهالفترة</span><b class="${net < 0 ? 'neg' : ''}">${money(net)}</b>${netAlt ? `<span>يعني ${esc(netAlt)} بسعر اليوم</span>` : ''}<span>من صافي مبيعات ${money(R.net)} · ${R.pcs} قطعة · ${R.count} فاتورة</span></div>`
    : `<div class="finding"><span>صافي المبيعات بهالفترة</span><b>${money(R.net)}</b>${altLine(R.net) ? `<span>يعني ${esc(altLine(R.net))} بسعر اليوم</span>` : ''}<span>${R.pcs} قطعة · ${R.count} فاتورة</span></div>`;
  const pl = full
    ? `<div class="card"><h2>الأرباح والتكاليف</h2><div class="pl">
    ${row('المبيعات', R.gross)}${R.returns ? row('المرتجعات', -R.returns, 'sub') : ''}${row('صافي المبيعات', R.net, 'tot2')}
    ${row('تكلفة القطع المباعة (شراء + شحن)', -R.cogs, 'sub')}${row('الربح الإجمالي', gross, 'tot2')}
    ${row('تكاليف متغيرة تلقائية', -R.variable, 'sub')}${exp ? row('مصاريف متغيرة', -vx, 'sub') : ''}${row('هامش المساهمة', contribution, 'tot2')}
    ${exp ? row('تكاليف ثابتة', -fx, 'sub') + row('صافي الربح', net, 'grand') : ''}</div></div>`
    : `<div class="card"><h2>المبيعات</h2><div class="pl">${row('المبيعات', R.gross)}${R.returns ? row('المرتجعات', -R.returns, 'sub') : ''}${row('الخصومات', -R.discount, 'sub')}${row('صافي المبيعات', R.net, 'grand')}</div></div>`;
  const keys = `<div class="card"><h2>أرقام مهمة</h2><div class="stats" style="margin-top:0">
    <div><span>متوسط الفاتورة</span><b>${R.count ? money(R.net / R.count) : '—'}</b></div>
    ${full ? `<div><span>متوسط ربح القطعة</span><b>${R.pcs > 0 ? money(gross / R.pcs) : '—'}</b></div>
    <div><span>التكلفة المتغيرة للقطعة</span><b>${R.pcs > 0 ? money((R.variable + vx) / R.pcs) : '—'}</b></div>` : `<div><span>قطع مباعة</span><b>${R.pcs}</b></div>`}
    <div><span>الخصومات</span><b>${money(R.discount)}</b></div></div>
    ${full && exp ? `<p style="margin-top:12px">${breakEven !== null ? `لتغطي التكاليف الثابتة بهالفترة لازم تبيع <b>${breakEven}</b> قطعة (كل قطعة بتغطي ${money(perPiece)} بالمتوسط). بعت ${R.pcs}.` : fx ? 'ما في هامش مساهمة موجب لنحسب نقطة التعادل.' : 'سجّل التكاليف الثابتة لتعرف كم قطعة لازم تبيع لتغطيها.'}</p>` : ''}</div>`;
  $('#rep').innerHTML = `${head}<div class="two">${pl}${keys}</div>
  ${cashBox(R, 'النقد المستلم حسب العملة')}
  ${exp && Object.keys(exByCur).length ? `<div class="card" style="margin-top:12px"><h2>المصاريف المدفوعة حسب العملة</h2><div class="cashrows">${CODES.filter(c => exByCur[c]).map(c => `<div><b>${CURRENCIES[c].name}</b><b>${fmtCur(r2(exByCur[c]), c)}</b></div>`).join('')}</div></div>` : ''}
  <div class="two" style="margin-top:14px"><div class="card"><h2>الأكثر مبيعاً</h2>${top.length ? `<div class="scroll"><table class="tbl"><thead><tr><th>القطعة</th><th>قطع</th><th>مبيعات</th>${full ? '<th>ربح</th>' : ''}</tr></thead><tbody>${top.map(x => `<tr><td>${esc(x.name)}</td><td>${x.qty}</td><td>${money(x.revenue)}</td>${full ? `<td>${money(x.profit)}</td>` : ''}</tr>`).join('')}</tbody></table></div>` : '<p class="muted">ما في مبيعات.</p>'}</div>
  <div class="card"><h2>رواكد: ما انباعت بهالفترة</h2>${slow.length ? `<div class="alist">${slow.map(x => `<button class="arow" data-act="openProd" data-id="${esc(x.id)}"><span><b>${esc(x.p.name)}</b><br><small class="muted">${x.q} قطعة بالمحل${full ? ' · قيمتها بالتكلفة' : ' · قيمتها بسعر البيع'}</small></span><b>${money(x.v)}</b></button>`).join('')}</div>` : '<p class="muted">كل القطع المتوفرة انباع منها شي.</p>'}</div></div>
  <div class="two" style="margin-top:14px"><div class="card"><h2>المبيعات حسب الفئة</h2>${bars(R.byCat, money)}</div><div class="card"><h2>القطع المباعة حسب المقاس</h2>${bars(R.bySize, v => v + ' قطعة', 10)}</div>
  <div class="card"><h2>حسب اللون</h2>${bars(R.byColor, v => v + ' قطعة', 10)}</div><div class="card"><h2>حسب طريقة الدفع والبائع</h2>${bars(R.byPay, money)}<div style="height:14px"></div>${bars(R.bySeller, money)}</div>
  <div class="card"><h2>الخصومات حسب الموظف</h2><p class="muted small">مجموع الخصومات اللي عطاها كل موظف بهالفترة، وعدد الفواتير اللي فيها خصم.</p>${bars(R.discBySeller, v => money(v), 10)}
  ${Object.keys(R.discCountBySeller).length ? `<div class="hist">${Object.entries(R.discCountBySeller).sort((a, b) => b[1] - a[1]).map(([k, n]) => `<div><span>${esc(k)}</span><b>${n} فاتورة</b></div>`).join('')}</div>` : ''}</div></div>
  <div class="card" style="margin-top:14px"><h2>قيمة البضاعة بالمحل الآن</h2><div class="stats" style="margin-top:0"><div><span>قطع</span><b>${inv.pcs}</b></div>${full ? `<div><span>بالتكلفة</span><b>${money(inv.cost)}</b></div>` : ''}<div><span>بسعر البيع</span><b>${money(inv.sale)}</b></div>${full ? `<div><span>ربح متوقع</span><b>${money(inv.sale - inv.cost)}</b></div>` : ''}</div>
  ${can('export') ? '<div class="acts"><button class="btn ghost" data-act="csvSales">تنزيل مبيعات الفترة Excel (CSV)</button><button class="btn ghost" data-act="csvStock">تنزيل المخزون Excel (CSV)</button></div>' : ''}</div>`;
};

Object.assign(ACT, {
  period: t => { U.period = t.dataset.k; render(); },
  csvSales: () => {
    if (!last) return;
    const full = can('costs'), rows = [['التاريخ', 'الوقت', 'الفاتورة', 'النوع', 'البائع', 'الدفع', 'القطعة', 'المقاس', 'اللون', 'الباركود', 'الكمية', 'السعر', ...(full ? ['التكلفة'] : [])]];
    for (const x of last.sales.slice().sort((p, q) => p.createdAt - q.createdAt)) {
      if (x.voided) continue;
      for (const i of x.items) rows.push([x.date, ftime(x.createdAt), x.number, x.type === 'return' ? 'مرتجع' : 'بيع', x.seller, payName(x.paymentMethod), i.name, i.size, i.color, i.barcode, x.type === 'return' ? -i.qty : i.qty, i.price, ...(full ? [i.cost != null ? i.cost : costAt(i.productId, x.createdAt) ?? ''] : [])]);
    }
    saveFile(`sales-${last.a}-${last.b}.csv`, csv(rows), 'text/csv');
  }
});
H.change.push(t => { if (t.id === 'rpFrom' || t.id === 'rpTo') { U.from = $('#rpFrom').value; U.to = $('#rpTo').value; render(); } });
