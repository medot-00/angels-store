// views/home.js — today at a glance, quick actions, last 7 days, stock alerts; and the "more" menu.

import { I, S, ctx, esc, r2, today, addDays, fdate, fweekday, can, money, saleStats, salesIn, inventoryStats,
  totalQty, sizesOf, variantsOf, CODES, fmtCur } from '../core.js?v=20261225132336';
import { ROUTES } from '../ui.js?v=20261225132336';
import { isOwner } from '../core.js?v=20261225132336';
import { staleLabels, STALE_PCT } from '../labels.js?v=20261225132336';
import { ratesCard } from './rates.js?v=20261225132336';
import { approvalsBanner } from './approvals.js?v=20261225132336';

ROUTES.home = () => {
  const t = today(), R = saleStats(salesIn(t, t)), inv = inventoryStats(), empty = !Object.keys(S.products).length;
  const days = []; let max = 0;
  for (let i = 6; i >= 0; i--) { const d = addDays(t, -i), v = saleStats(salesIn(d, d)).net; max = Math.max(max, v); days.push([d, v]); }
  const low = Object.entries(S.products).map(([id, p]) => [id, p, totalQty(p)]).filter(([, p, q]) => q <= (+p.minQty || 0)).sort((a, b) => a[2] - b[2]).slice(0, 6);
  const drawer = CODES.filter(c => R.cash[c] && R.cash[c].in - R.cash[c].out).map(c => fmtCur(r2(R.cash[c].in - R.cash[c].out), c)).join(' · ');
  const goneSizes = p => sizesOf(p).filter(s => !variantsOf(p).some(v => v.size === s && v.qty > 0));
  return `${approvalsBanner() ? `<section class="band">${approvalsBanner()}</section>` : ''}<section class="hero">
    <div class="row between wrap"><p class="muted" style="margin:0">${esc(fdate(t))}</p><p class="muted" style="margin:0">أهلاً ${esc(ctx.me.name)}</p></div>
    <div class="kpis">
      <div class="kpi main"><span>${can('allSales') ? 'مبيعات اليوم' : 'مبيعاتك اليوم'}</span><b>${money(R.net)}</b><small>${R.count} فاتورة · ${R.pcs} قطعة</small>${drawer ? `<small>بالصندوق: ${esc(drawer)}</small>` : ''}</div>
      ${can('costs') ? `<div class="kpi"><span>ربح اليوم</span><b>${money(R.profit - R.variable)}</b><small>بعد التكلفة والمتغيرة</small></div>` : ''}
      <div class="kpi"><span>بالمحل</span><b>${inv.pcs} قطعة</b><small>${inv.models} موديل</small></div>
    </div>
    <button class="scanbig" data-act="scan" data-mode="quick">${I.scan}<span>انباعت قطعة؟ امسحها</span></button>
    <button class="btn ghost big" data-act="scan" data-mode="look">${I.cam}شوف معلومات قطعة</button>
  </section>
  ${empty && can('editProducts') ? `<section class="band"><div class="empty">${I.hanger}<b>ابدأ بتسجيل أول قطعة</b><p>سجّل الموديل مع مقاساته وألوانه وكمياته، والسستم بيعطي كل قطعة باركود خاص فيها. بعدها اطبع الملصقات والصقها على القطع.</p><button class="btn" data-act="newProd">${I.plus}سجّل قطعة</button></div></section>` : ''}
  <section class="band"><div class="quick">
    <a class="qa" href="#sell">${I.bag}بيع</a>
    ${can('editProducts') ? `<button class="qa" data-act="newProd">${I.plus}قطعة جديدة</button>` : ''}
    ${can('labels') ? `<button class="qa" data-act="labelsPick">${I.print}طباعة باركود</button>` : ''}
    ${can('stocktake') ? `<a class="qa" href="#count">${I.check}الجرد</a>` : ''}
    <a class="qa" href="#sales">${I.list}${can('allSales') ? 'سجل المبيعات' : 'فواتيري'}</a>
    ${can('expenses') ? `<a class="qa" href="#costs">${I.coins}التكاليف</a>` : ''}${can('reports') ? `<a class="qa" href="#reports">${I.chart}التقارير</a>` : ''}
  </div></section>
  <section class="band two">
    ${ratesCard()}
    <div class="card"><h2>مبيعات آخر 7 أيام</h2><div class="week">${days.map(([d, v]) => `<div class="d ${d === t ? 't' : ''}"><span>${v ? esc(r2(v).toLocaleString('en-US', { maximumFractionDigits: 0 })) : ''}</span><div class="cw"><div class="col" style="height:${max ? Math.max(2, v / max * 100) : 2}%"></div></div><span>${esc(fweekday(d))}</span></div>`).join('')}</div></div>
    ${pending()}${staleCard()}
    <div class="card"><h2>تنبيهات المخزون</h2>${low.length ? `<div class="alist">${low.map(([id, p, q]) => { const g = goneSizes(p); return `<button class="arow" data-act="openProd" data-id="${esc(id)}"><span><b>${esc(p.name)}</b>${g.length && q > 0 ? `<br><small class="muted">خلص مقاس ${esc(g.join('، '))}</small>` : ''}</span>${q <= 0 ? '<span class="badge b-bad">نفدت</span>' : `<span class="badge b-warn">باقي ${q}</span>`}</button>`; }).join('')}</div>` : '<p class="muted">كل القطع متوفرة بكميات كافية.</p>'}</div>
  </section>`;
};

// Labels printed at a dollar rate that has since moved more than STALE_PCT: their lira price is out of date.
function staleCard() {
  if (!can('labels')) return '';
  const list = staleLabels(); if (!list.length) return '';
  const pcs = list.reduce((a, [, p]) => a + totalQty(p), 0), old = +list[0][1].labelsPrinted.rate;
  return `<div class="card"><h2>ملصقات عليها سعر قديم</h2><p>${list.length} موديل (${pcs} قطعة) انطبع ملصقها على سعر دولار ${esc(fmtCur(old, 'SYP'))}، وهلق صار ${esc(fmtCur(S.rates.SYP, 'SYP'))} (تغيّر أكتر من ${STALE_PCT}%). الصندوق بيقبض عالسعر الجديد، فالملصق ما عاد مطابق.</p><button class="btn" data-act="labelsStale">اطبع ملصقاتها من جديد</button></div>`;
}

// Pieces an employee registered that still wait for management: a shop price, or a purchase cost.
function pending() {
  const noPrice = can('prices') ? Object.entries(S.products).filter(([, p]) => !(+p.price > 0)) : [];
  const noCost = can('costs') ? Object.entries(S.products).filter(([id]) => !S.productCosts[id] || !(+S.productCosts[id].cost > 0)) : [];
  if (!noPrice.length && !noCost.length) return '';
  const row = ([id, p], what) => `<button class="arow" data-act="editProd" data-id="${esc(id)}"><span><b>${esc(p.name)}</b><br><small class="muted">${what}</small></span><span class="muted small">كمّل</span></button>`;
  const ids = new Set(noPrice.map(([id]) => id)), list = [...noPrice.map(e => [e, noCost.some(([id]) => id === e[0]) ? 'ناقصها سعر البيع وسعر الشراء' : 'ناقصها سعر البيع']), ...noCost.filter(([id]) => !ids.has(id)).map(e => [e, 'ناقصها سعر الشراء'])];
  return `<div class="card"><h2>قطع ناقصها معلومات</h2><p class="muted small">سجّلها موظف، وبدها سعر أو تكلفة من الإدارة.</p><div class="alist">${list.slice(0, 8).map(([e, w]) => row(e, w)).join('')}</div>${list.length > 8 ? `<p class="muted small">و${list.length - 8} غيرها</p>` : ''}</div>`;
}

ROUTES.more = () => {
  const tiles = [['#sales', I.list, can('allSales') ? 'سجل المبيعات' : 'فواتيري', can('allSales') ? 'كل الفواتير، المرتجعات، والإلغاء' : 'الفواتير اللي عملتها']];
  if (can('stocktake')) tiles.push(['#count', I.check, 'الجرد', 'عدّ القطع بالمحل وقارنها بالسستم']);
  if (can('expenses')) tiles.push(['#costs', I.coins, 'التكاليف', 'التكاليف المتغيرة والثابتة والمصاريف']);
  if (can('reports')) tiles.push(['#reports', I.chart, 'التقارير', 'الأرباح، الأكثر مبيعاً، الرواكد']);
  if (can('activity')) tiles.push(['#activity', I.list, 'سجل العمليات', 'مين ألغى، رجّع، خصم، أو غيّر سعر أو مخزون']);
  if (can('labels')) tiles.push(['labels', I.print, 'طباعة باركود', 'ملصقات للقطع الجديدة أو أي قطعة']);
  tiles.push(['#settings', I.cog, 'الإعدادات', isOwner() ? 'المحل، العملات، الموظفين والصلاحيات، البيانات' : 'المظهر والحساب']);
  return `<section class="band"><h1>المزيد</h1><div class="tiles">${tiles.map(([h, i, b, s]) => h === 'labels'
    ? `<button class="tile" data-act="labelsPick">${i}<b>${b}</b><span>${s}</span></button>`
    : `<a class="tile" href="${h}">${i}<b>${b}</b><span>${s}</span></a>`).join('')}</div></section>`;
};
