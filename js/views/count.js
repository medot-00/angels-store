// views/count.js — stocktake: count what is really on the shelves, compare, then correct the stock.

import { $, I, S, U, ctx, esc, int, today, newId, fdate, st, can, whoAmI, money, variantsOf, unitCost, findBarcode } from '../core.js?v=20261225130904';
import { ROUTES, ACT, H, toast, ask, render, changed } from '../ui.js?v=20261225130904';
import { Data, logOp } from '../data.js?v=20261225130904';

const KEY = 'angels-count';   // the count in progress is kept on this device until it is approved
try { const c = JSON.parse(localStorage.getItem(KEY) || 'null'); if (c) U.count = c; } catch (e) { /* none */ }
function saveDraft() { try { U.count ? localStorage.setItem(KEY, JSON.stringify(U.count)) : localStorage.removeItem(KEY); } catch (e) { /* ignore */ } }

// Called by the scanner. Returns the new count, or null when no stocktake is open.
export function countScan(barcode) {
  if (!U.count) return null;
  U.count.counted[barcode] = (+U.count.counted[barcode] || 0) + 1; saveDraft(); changed();
  return U.count.counted[barcode];
}
function rows() {
  const out = [];
  for (const [id, p] of Object.entries(S.products)) { if (U.count.category && p.category !== U.count.category) continue; for (const v of variantsOf(p)) out.push({ id, p, v }); }
  return out.sort((a, b) => a.p.name.localeCompare(b.p.name, 'ar'));
}
const isSet = c => c !== undefined && c !== null && c !== '';
function summary() {
  const C = U.count, list = rows(); let expected = 0, counted = 0, done = 0, short = 0, over = 0, value = 0;
  for (const { id, p, v } of list) {
    const q = +v.qty || 0; expected += q; const c = C.counted[v.barcode]; if (!isSet(c)) continue;
    done++; counted += +c; const d = +c - q; if (d < 0) { short -= d; value += d * unitCost(id); } else over += d;
  }
  return `<div><span>مسجل بالسستم</span><b>${expected}</b></div><div><span>عدّيت</span><b>${counted}</b><small class="muted">${done} من ${list.length} خانة</small></div>
  <div><span>ناقص</span><b class="${short ? 'neg' : ''}">${short}</b>${can('costs') && value ? `<small class="muted">${money(-value)}</small>` : ''}</div><div><span>زايد</span><b>${over}</b></div>`;
}
ROUTES.count = () => {
  const C = U.count, s = st();
  if (!C) {
    const recent = Object.values(S.stockMoves).filter(m => m.type === 'stocktake').sort((a, b) => b.createdAt - a.createdAt).slice(0, 5);
    return `<section class="band"><h1>الجرد</h1><div class="card" style="margin-top:14px"><p>عدّ القطع الموجودة فعلياً بالمحل، والسستم بيقارنها بالمسجل وبيطلعلك الناقص والزايد. فيك تمسح كل قطعة بالكاميرا أو تكتب العدد بإيدك.</p>
    <div class="grid2"><label>شو بدك تجرد؟<select id="ctCat"><option value="">كل المحل</option>${s.categories.map(c => `<option>${esc(c)}</option>`).join('')}</select></label><button class="btn" data-act="countStart" style="align-self:end">${I.check}ابدأ الجرد</button></div></div>
    ${recent.length ? `<h3>آخر جرد</h3><div class="hist">${recent.map(m => { const d = m.lines.reduce((a, l) => a + l.change, 0); return `<div><span>${esc(fdate(m.date))}<br><small class="muted">${esc(m.by || '')} · ${m.lines.length} تعديل</small></span><b class="mono">${d > 0 ? '+' : ''}${d}</b></div>`; }).join('')}</div>` : ''}</section>`;
  }
  const list = rows();
  return `<section class="band"><div class="sec-h"><h1>الجرد${C.category ? ' — ' + esc(C.category) : ''}</h1><button class="link danger" data-act="countCancel">إلغاء الجرد</button></div>
  <div class="stats" id="cntSum">${summary()}</div>
  <div class="row wrap" style="margin:14px 0"><button class="btn" data-act="scan" data-mode="count">${I.scan}امسح القطع</button><button class="btn pink" data-act="countApply">اعتماد الجرد</button></div>
  <p class="muted small">العمود الأول المسجل بالسستم، والتاني العدد الفعلي. الخانات الفاضية ما بتتغير. الجرد محفوظ على هالجهاز لحد ما تعتمده.</p>
  ${list.length ? `<div>${list.map(({ p, v }) => { const c = C.counted[v.barcode], d = isSet(c) ? +c - (+v.qty || 0) : '';
    return `<div class="cntrow"><span><b>${esc(p.name)}</b><br><small class="muted">${esc(v.size)} · ${esc(v.color)} · <span class="mono">${esc(v.barcode)}</span></small></span><span class="muted" style="text-align:center">${+v.qty || 0}</span>
    <input class="cnt" data-b="${esc(v.barcode)}" inputmode="numeric" value="${isSet(c) ? c : ''}" placeholder="—" aria-label="العدد الفعلي"><span class="df ${d < 0 ? 'neg' : d > 0 ? 'pos' : ''}" id="df_${esc(v.barcode)}">${d === '' ? '' : d > 0 ? '+' + d : d}</span></div>`; }).join('')}</div>` : '<p class="muted">ما في قطع بهالفئة.</p>'}</section>`;
};
async function apply() {
  const C = U.count, lines = [], byProduct = {};
  for (const { id, p, v } of rows()) {
    const c = C.counted[v.barcode]; if (!isSet(c)) continue;
    const change = Math.round(+c) - (+v.qty || 0); if (!change) continue;   // compared with the latest quantity
    lines.push({ productId: id, barcode: v.barcode, name: p.name, size: v.size, color: v.color, change });
    (byProduct[id] = byProduct[id] || []).push([['variants', v.barcode, 'qty'], change]);
  }
  if (!lines.length) { if (await ask('كل اللي عدّيته مطابق للسستم. ننهي الجرد؟', 'إنهاء')) { U.count = null; saveDraft(); render(); } return; }
  if (!(await ask(`رح يتعدّل ${lines.length} خانة بالمخزون حسب العد الفعلي. متأكد؟`, 'اعتماد'))) return;
  const ops = Object.entries(byProduct).map(([id, f]) => ({ op: 'inc', col: 'products', id, f }));
  ops.push({ op: 'set', col: 'stockMoves', id: newId(), data: { date: today(), createdAt: Date.now(), type: 'stocktake', reason: 'جرد', by: ctx.me.name, createdBy: whoAmI(), lines } });
  const minus = lines.filter(l => l.change < 0).reduce((a, l) => a - l.change, 0), plus = lines.filter(l => l.change > 0).reduce((a, l) => a + l.change, 0);
  ops.push(logOp('stocktake', `اعتمد جرد${C.category ? ' ' + C.category : ''}: ناقص ${minus} وزايد ${plus} قطعة`));
  Data.commit(ops); U.count = null; saveDraft(); toast('انعتمد الجرد'); render();
}

Object.assign(ACT, {
  countStart: () => { U.count = { category: $('#ctCat').value, counted: {}, startedAt: Date.now() }; saveDraft(); render(); },
  countCancel: async () => { if (await ask('إلغاء الجرد؟ رح يروح العد اللي عملته.', 'إلغاء الجرد', true)) { U.count = null; saveDraft(); render(); } },
  countApply: () => apply()
});
H.input.push(t => {
  if (!t.classList.contains('cnt') || !U.count) return;
  const b = t.dataset.b; U.count.counted[b] = t.value === '' ? undefined : int(t.value); saveDraft();
  const f = findBarcode(b), c = U.count.counted[b], d = isSet(c) ? c - (+f.v.qty || 0) : '';
  const el = document.getElementById('df_' + b);
  if (el) { el.textContent = d === '' ? '' : d > 0 ? '+' + d : d; el.className = 'df ' + (d < 0 ? 'neg' : d > 0 ? 'pos' : ''); }
  $('#cntSum').innerHTML = summary();
});
