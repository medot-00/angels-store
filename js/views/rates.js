// views/rates.js — the dollar ↔ Syrian pound rate: automatic from the internet, or typed by hand.
//
// config/rates: { SYP, mode: 'auto'|'manual', official, margin, source, updatedAt, by, suggested, suggestedAt }
//   auto   : the official/international rate is fetched once a day (open.er-api.com, backup: api.frankfurter.dev),
//            the shop's "market difference" (margin, %) is added, and the result is only SUGGESTED:
//            someone with the "rates" permission confirms it with one tap before the till uses it.
//   manual : SYP is typed by someone with the "rates" permission.
// The pound here is the new pound (two zeros removed in 2026); a source still in old pounds is divided by 100.
// Every change is also kept in rateHistory. Each sale stores the rate it used, so old invoices never change.

import { S, ctx, esc, num, r2, today, newId, dstr, fshort, ftime, rates, rateReady, conv,
  fmtCur, cashRound, canSetRate, whoAmI } from '../core.js?v=20261225132336';
import { ACT, H, openSheet, closeSheet, toast, ask, changed } from '../ui.js?v=20261225132336';
import { Data, logOp } from '../data.js?v=20261225132336';

const SOURCES = [
  { name: 'Exchange Rate API', link: 'https://www.exchangerate-api.com', url: 'https://open.er-api.com/v6/latest/USD', read: j => j.result === 'success' && j.rates && j.rates.SYP },
  { name: 'Frankfurter', link: 'https://frankfurter.dev', url: 'https://api.frankfurter.dev/v2/rate/USD/SYP', read: j => j.rate }
];
const MARKET_LINK = 'https://sp-today.com/';   // where people in Syria check the street (market) rate
// Online, the rate comes only from sp-today (market rate) or by hand: never the official rate.
const mode = () => S.rates.mode === 'auto' && ctx.mode === 'cloud' ? 'sptoday' : S.rates.mode || (ctx.mode === 'cloud' ? 'sptoday' : 'auto');
export const rateFresh = () => { const t = S.rates.updatedAt; return !!t && dstr(new Date(t)) === today(); };
const sane = v => v > 20 && v < 1000;   // new pounds: roughly 100–200 per dollar

async function fetchOfficial() {
  for (const src of SOURCES) {
    try {
      const ctrl = new AbortController(), t = setTimeout(() => ctrl.abort(), 8000);
      const r = await fetch(src.url, { cache: 'no-store', signal: ctrl.signal }); clearTimeout(t);
      let v = +src.read(await r.json());
      if (v > 1000) v = v / 100;   // a source still quoting old pounds
      if (sane(v)) return { rate: r2(v), source: src.name, link: src.link };
    } catch (e) { /* try the next source */ }
  }
  throw new Error('no source');
}
const withMargin = (official, margin) => Math.round(official * (1 + (num(margin) || 0) / 100));

// Called when the app opens and every few hours. In automatic mode it fetches a fresh suggestion if the last
// one is older than 6 hours. Only a device allowed to set rates saves the suggestion; nobody's till changes
// until that person confirms it.
let busy = false, failed = false;
export async function autoRate(force) {
  if (busy || ctx.mode === 'cloud' || mode() !== 'auto') return;
  if (!canSetRate()) return;
  if (!force && S.rates.suggestedAt && Date.now() - S.rates.suggestedAt < 6 * 3600e3) return;
  busy = true;
  try {
    const o = await fetchOfficial(), margin = num(S.rates.margin), suggested = withMargin(o.rate, margin), now = Date.now();
    Data.commit([{ op: 'merge', col: 'rates', data: { mode: 'auto', official: o.rate, margin, source: o.source, sourceLink: o.link, suggested, suggestedAt: now } }]);
    failed = false;
    if (force) toast('السعر المقترح: الدولار = ' + fmtCur(suggested, 'SYP') + ' — اضغط اعتمد');
  } catch (e) { failed = true; changed(); if (force) toast('ما قدرنا نجيب السعر من الإنترنت. فيك تكتبه بإيدك.'); }
  busy = false;
}
setInterval(() => autoRate(false), 3 * 3600e3);

const updatedText = () => {
  const t = S.rates.updatedAt; if (!t) return '';
  return (rateFresh() ? 'محدّث اليوم ' + ftime(t) : 'آخر تحديث ' + fshort(dstr(new Date(t))));
};
const sourceText = () => mode() === 'sptoday' ? 'من الليرة اليوم' + (S.rates.by ? ' · ' + S.rates.by : '')
  : mode() === 'auto'
  ? `تلقائي${S.rates.official ? ' · الرسمي ' + fmtCur(S.rates.official, 'SYP') : ''}${num(S.rates.margin) ? ' + فرق السوق ' + num(S.rates.margin) + '%' : ''}`
  : 'يدوي' + (S.rates.by ? ' · ' + S.rates.by : '');

// One line for the sell screen.
// The confirmed rate for today, or a suggestion waiting for the manager's tap.
const pendingSuggestion = () => mode() === 'auto' && num(S.rates.suggested) > 0 && (num(S.rates.suggested) !== num(S.rates.SYP) || !rateFresh());
export function confirmRate() {
  const SYP = num(S.rates.suggested); if (!sane(SYP)) return;
  const now = Date.now(), old = num(S.rates.SYP);
  const ops = [{ op: 'merge', col: 'rates', data: { SYP, updatedAt: now, by: ctx.me.name } },
    { op: 'set', col: 'rateHistory', id: newId(), data: { date: today(), createdAt: now, SYP, official: S.rates.official || null, margin: num(S.rates.margin), source: 'auto', by: ctx.me.name, createdBy: whoAmI() } },
    logOp('rate', `اعتمد سعر الدولار ${fmtCur(SYP, 'SYP')}${old ? ' (كان ' + fmtCur(old, 'SYP') + ')' : ''}`)];
  Data.commit(ops); closeSheet(); toast('اعتمدت السعر');
}
export function rateBar() {
  if (canSetRate() && pendingSuggestion()) return `<button class="ratebar warn" data-act="rateConfirm"><span>المقترح اليوم: الدولار = ${esc(fmtCur(S.rates.suggested, 'SYP'))}</span><small>${rateReady('SYP') ? 'المعتمد هلق ' + esc(fmtCur(rates().SYP, 'SYP')) + ' · ' : ''}اضغط لتعتمده</small></button>`;
  if (!rateReady('SYP')) return `<button class="ratebar warn" data-act="rates">سعر الدولار مو محدد — ${canSetRate() ? 'اضغط لتحطه' : 'اطلب من المدير يحطه'}</button>`;
  return `<button class="ratebar ${rateFresh() ? '' : 'warn'}" data-act="rates"><span>الدولار = ${esc(fmtCur(rates().SYP, 'SYP'))}</span><small>${esc(updatedText())} · ${esc(sourceText())}</small></button>`;
}

const converter = () => `<div class="conv"><div class="addrow"><input class="cv-amt" inputmode="decimal" placeholder="اكتب مبلغ" aria-label="المبلغ">
  <select class="cv-cur" aria-label="العملة" style="width:auto"><option value="USD">دولار</option><option value="SYP" selected>ليرة</option></select></div><div class="cv-out"></div></div>`;
function convOut(box) {
  const amt = num(box.querySelector('.cv-amt').value), cur = box.querySelector('.cv-cur').value, out = box.querySelector('.cv-out'), R = rates();
  if (!amt) { out.innerHTML = ''; return; }
  if (!rateReady('SYP', R)) { out.innerHTML = '<p class="muted small">حط سعر الدولار أول.</p>'; return; }
  const other = cur === 'USD' ? 'SYP' : 'USD';
  out.innerHTML = `<div><span>${other === 'USD' ? 'دولار' : 'ليرة'}</span><b>${fmtCur(cashRound(conv(amt, cur, other, R), other), other)}</b></div>`
    + (cur === 'SYP' ? `<div class="muted"><span>بالليرة القديمة</span><span>${fmtCur(amt * 100, 'SYP')}</span></div>`
      : `<div class="muted"><span>بالليرة القديمة</span><span>${fmtCur(cashRound(conv(amt, 'USD', 'SYP', R), 'SYP') * 100, 'SYP')}</span></div>`);
}
const credit = () => (mode() === 'auto' || mode() === 'sptoday') && S.rates.sourceLink ? `<p class="muted small">الأسعار من <a href="${esc(S.rates.sourceLink)}" target="_blank" rel="noopener">${esc(S.rates.source || 'Exchange Rate API')}</a></p>` : '';

export function ratesCard() {
  const R = rates();
  return `<div class="card"><div class="row between"><h2 style="margin:0">سعر الدولار</h2><button class="btn ghost" data-act="rates">${canSetRate() ? 'تعديل' : 'التفاصيل'}</button></div>
  ${rateReady('SYP', R)
    ? `<div class="rates one"><div><span>الدولار الواحد</span><b>${fmtCur(R.SYP, 'SYP')}</b></div></div><p class="small ${rateFresh() ? 'muted' : 'warnc'}">${esc(updatedText())} · ${esc(sourceText())}</p>`
    : canSetRate() && pendingSuggestion() ? `<p>المقترح اليوم: <b>${fmtCur(S.rates.suggested, 'SYP')}</b></p><button class="btn" data-act="rateConfirm">اعتمد هالسعر</button>`
    : `<p class="${failed ? 'warnc' : 'muted'}">${!canSetRate() ? 'سعر الدولار مو محدد اليوم. المدير بيحطه.' : mode() === 'auto' ? (failed ? 'ما قدرنا نجيب السعر من الإنترنت. اضغط تعديل واختار يدوي.' : 'عم نجيب السعر من الإنترنت…') : 'حط سعر الدولار بالليرة لحتى تقدر تبيع وتقبض بالليرة.'}</p>`}
  ${rateReady('SYP', R) && canSetRate() && pendingSuggestion() ? `<p class="small">المقترح اليوم ${fmtCur(S.rates.suggested, 'SYP')} · <button class="link" data-act="rateConfirm">اعتمده</button></p>` : ''}
  ${canSetRate() && ctx.mode === 'cloud' ? '<button class="btn" data-act="rateFetchSp" style="margin:8px 0">جيب السعر من الليرة اليوم</button>' : ''}
  ${converter()}${credit()}</div>`;
}

let draft = null;   // the sheet's state while editing
function sheetHtml() {
  const R = rates(), hist = Object.values(S.rateHistory).sort((a, b) => b.createdAt - a.createdAt).slice(0, 8);
  const preview = draft.mode === 'auto' && S.rates.official ? withMargin(S.rates.official, draft.margin) : null;
  return `<h2>سعر الدولار</h2>
  ${rateReady('SYP', R) ? `<div class="rates one"><div><span>المعتمد هلق</span><b>${fmtCur(R.SYP, 'SYP')}</b></div></div><p class="muted small">${esc(updatedText())} · ${esc(sourceText())}</p>` : ''}
  ${canSetRate() && pendingSuggestion() ? `<div class="card"><p>المقترح من الإنترنت اليوم: <b>${fmtCur(S.rates.suggested, 'SYP')}</b> (الرسمي ${fmtCur(S.rates.official, 'SYP')}${num(S.rates.margin) ? ' + ' + num(S.rates.margin) + '%' : ''})</p><button class="btn" data-act="rateConfirm">اعتمد هالسعر</button></div>` : ''}
  ${canSetRate() ? `<div class="card" style="margin:12px 0"><p>سعر السوق من <a href="${MARKET_LINK}" target="_blank" rel="noopener">الليرة اليوم</a> (سعر المبيع، بالليرة الجديدة).</p>
    <button class="btn big" data-act="rateFetchSp">جيب السعر هلق</button>
    <p class="muted small">السعر بيتغيّر خلال النهار؟ اكبس كل ما بدك. كل فاتورة بتحفظ السعر اللي انباعت فيه.</p></div>
  <details><summary>أو اكتبه بإيدك</summary><div class="form"><label>الدولار = كم ليرة سورية (الجديدة)<input id="rt_SYP" inputmode="decimal" value="${R.SYP || ''}" placeholder="مثلاً 144"></label>
    <button class="btn" data-act="saveRateManual">حفظ السعر</button></div></details>`
  : '<p class="muted small">بس المدير أو اللي عنده صلاحية بيقدر يغيّر السعر.</p>'}
  <h3>محوّل</h3>${converter()}
  ${hist.length ? `<h3>آخر الأسعار</h3><div class="hist">${hist.map(h => `<div><span>${esc(fshort(h.date))} · ${esc(ftime(h.createdAt))}<br><small class="muted">${esc(h.by || '')}${h.official ? ' · الرسمي ' + fmtCur(h.official, 'SYP') : ''}</small></span><b>${esc(fmtCur(h.SYP, 'SYP'))}</b></div>`).join('')}</div>` : ''}
  ${credit()}`;
}
function openRates() { draft = { mode: mode(), margin: S.rates.margin ?? '' }; openSheet(sheetHtml(), 'rates'); }

function saveManual() {
  const SYP = r2(num(document.getElementById('rt_SYP').value));
  if (!sane(SYP)) { toast('اكتب السعر بالليرة الجديدة (عادةً بين 100 و 200 تقريباً)'); return; }
  const now = Date.now(), old = num(S.rates.SYP);
  const ops = [{ op: 'set', col: 'rates', data: { SYP, mode: 'manual', margin: num(S.rates.margin), official: S.rates.official || null, updatedAt: now, by: ctx.me.name } }];
  if (SYP !== old) ops.push({ op: 'set', col: 'rateHistory', id: newId(), data: { date: today(), createdAt: now, SYP, source: 'manual', by: ctx.me.name, createdBy: whoAmI() } },
    logOp('rate', `غيّر سعر الدولار يدوياً لـ ${fmtCur(SYP, 'SYP')}${old ? ' (كان ' + fmtCur(old, 'SYP') + ')' : ''}`));
  Data.commit(ops); closeSheet(); toast('انحفظ السعر');
}
async function fetchSp() {
  if (!ctx.sb) { toast('هالزر بيشتغل بس أونلاين'); return; }
  toast('عم نجيب السعر من الليرة اليوم…');
  let res;
  try { res = await ctx.sb.functions.invoke('sptoday-rate', { body: {} }); } catch (e) { res = { error: e }; }
  const d = res && res.data, err = res && res.error;
  if (err || !d || !sane(num(d.sell))) {
    let code = d && d.error;
    try { if (!code && err && err.context && err.context.json) code = (await err.context.json()).error; } catch (e) { /* ignore */ }
    toast(code === 'not_configured' ? 'لسا ما انحط مفتاح الليرة اليوم بـSupabase.' : code === 'denied' ? 'ما عندك صلاحية تغيّر السعر.' : 'ما قدرنا نجيب السعر هلق. فيك تكتبه بإيدك.');
    return;
  }
  const SYP = r2(num(d.sell)), old = num(S.rates.SYP);
  if (!(await ask(`سعر المبيع بالليرة اليوم هلق: الدولار = ${fmtCur(SYP, 'SYP')}${old ? ' (المعتمد ' + fmtCur(old, 'SYP') + ')' : ''}. اعتمده؟`, 'اعتمد'))) return;
  const now = Date.now();
  const ops = [{ op: 'set', col: 'rates', data: { SYP, mode: 'sptoday', buy: d.buy || null, source: 'الليرة اليوم', sourceLink: 'https://sp-today.com/', updatedAt: now, by: ctx.me.name } }];
  if (SYP !== old) ops.push({ op: 'set', col: 'rateHistory', id: newId(), data: { date: today(), createdAt: now, SYP, source: 'sp-today', by: ctx.me.name, createdBy: whoAmI() } },
    logOp('rate', `اعتمد سعر الدولار من الليرة اليوم ${fmtCur(SYP, 'SYP')}${old ? ' (كان ' + fmtCur(old, 'SYP') + ')' : ''}`));
  Data.commit(ops); closeSheet(); toast('انحفظ السعر');
}
function saveAuto() {
  const margin = r2(num(document.getElementById('rt_margin').value));
  if (margin < -50 || margin > 100) { toast('الفرق لازم يكون نسبة معقولة'); return; }
  const data = { mode: 'auto', margin };
  if (S.rates.official) data.suggested = withMargin(S.rates.official, margin);
  Data.commit([{ op: 'merge', col: 'rates', data }, logOp('rate', `خلّى سعر الدولار مقترح تلقائياً مع فرق سوق ${margin}%`)]); closeSheet(); toast('انحفظ — اعتمد السعر المقترح من شاشة البيع');
  setTimeout(() => autoRate(true), 300);
}

Object.assign(ACT, {
  rates: () => openRates(),
  rateMode: t => { const m = document.getElementById('rt_margin'); if (m) draft.margin = m.value; draft.mode = t.dataset.k; document.getElementById('sheetBody').innerHTML = sheetHtml(); },
  rateFetch: () => autoRate(true),
  rateFetchSp: () => fetchSp(),
  rateConfirm: () => { if (canSetRate()) confirmRate(); else openRates(); },
  saveRateManual: () => saveManual(),
  saveRateAuto: () => saveAuto()
});
H.input.push(t => {
  if (t.classList.contains('cv-amt')) convOut(t.closest('.conv'));
  else if (t.id === 'rt_margin' && S.rates.official) { const p = document.getElementById('rt_prev'); if (p) p.textContent = fmtCur(withMargin(S.rates.official, t.value), 'SYP'); }
});
H.change.push(t => { if (t.classList.contains('cv-cur')) convOut(t.closest('.conv')); });
