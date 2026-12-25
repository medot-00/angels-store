// views/costs.js — variable costs charged automatically on each sale, and logged expenses (variable / fixed).

import { $, $$, I, U, ctx, esc, num, r2, today, newId, dstr, fshort, st, whoAmI, money, saleStats, bars, PAYMENT_METHODS, payName,
  CODES, CURRENCIES, baseCur, rates, rateReady, conv, fmtCur } from '../core.js?v=20261225131005';
import { ROUTES, AFTER, ACT, H, toast, ask, render } from '../ui.js?v=20261225131005';
import { Data, logOp } from '../data.js?v=20261225131005';

// Suggested expense names and whether they are usually variable or fixed.
const EXPENSE_KINDS = { 'إيجار': 'fixed', 'رواتب': 'fixed', 'كهرباء': 'fixed', 'إنترنت واتصالات': 'fixed', 'اشتراكات': 'fixed', 'صيانة': 'fixed', 'ضيافة': 'fixed',
  'أكياس وتغليف': 'variable', 'توصيل طلبات': 'variable', 'إعلانات': 'variable', 'عمولات': 'variable', 'مواصلات': 'variable' };
const RULE_PRESETS = [['أكياس وتغليف', 'perPiece', 'all'], ['عمولة البائع', 'percent', 'all'], ['عمولة الدفع بالبطاقة', 'percent', 'card'], ['تعليقة وكرت شكر', 'perPiece', 'all']];
const ruleText = r => `${r.type === 'percent' ? num(r.value) + '% من الفاتورة' : money(num(r.value)) + (r.type === 'perPiece' ? ' لكل قطعة' : ' لكل فاتورة')}${r.paymentMethod && r.paymentMethod !== 'all' ? ' · ' + payName(r.paymentMethod) + ' فقط' : ''}`;

ROUTES.costs = () => {
  const s = st(), m = U.costMonth || today().slice(0, 7), rules = s.variableCostRules || [];
  return `<section class="band"><h1>التكاليف</h1><div class="two" style="margin-top:14px">
  <div class="card"><h2>تكاليف متغيرة تلقائية مع كل بيعة</h2><p class="muted small">بتنحسب لحالها مع كل فاتورة وبتنخصم من الربح، متل كيس التغليف أو عمولة البائع.</p>
   <div class="rules">${rules.length ? rules.map((r, i) => `<div class="rule"><span><b>${esc(r.name)}</b><br><small class="muted">${esc(ruleText(r))}</small></span><button class="x" data-act="delRule" data-i="${i}" aria-label="حذف">×</button></div>`).join('') : '<p class="muted">ما في تكاليف تلقائية لسا. اختار وحدة من الاقتراحات أو اكتب وحدة.</p>'}</div>
   <div class="chips" style="margin-bottom:10px">${RULE_PRESETS.map((v, i) => `<button class="chip" data-act="rulePreset" data-i="${i}">${esc(v[0])}</button>`).join('')}</div>
   <div class="form"><label>الاسم<input id="vr_name" placeholder="مثال: كيس وتغليف"></label>
    <div class="grid3"><label>طريقة الحساب<select id="vr_type"><option value="perPiece">مبلغ لكل قطعة</option><option value="perInvoice">مبلغ لكل فاتورة</option><option value="percent">نسبة % من الفاتورة</option></select></label>
    <label>القيمة<input id="vr_value" inputmode="decimal" placeholder="0"></label>
    <label>على أي دفع<select id="vr_pay"><option value="all">كل طرق الدفع</option>${PAYMENT_METHODS.map(([k, l]) => `<option value="${k}">${l} فقط</option>`).join('')}</select></label></div>
    <button class="btn" data-act="addRule">${I.plus}إضافة</button></div></div>
  <div class="card"><h2>تسجيل مصروف</h2><div class="form">
   <label>البند<input id="ex_name" list="dlExp" placeholder="مثال: إيجار، توصيل، إعلانات"></label>
   <div class="grid2"><label>المبلغ<input id="ex_amount" inputmode="decimal" placeholder="0"></label><label>العملة<select id="ex_cur">${CODES.map(c => `<option value="${c}" ${c === (st().defaultPayCurrency || baseCur()) ? 'selected' : ''}>${CURRENCIES[c].name}</option>`).join('')}</select></label></div>
   <datalist id="dlExp">${Object.keys(EXPENSE_KINDS).map(k => `<option value="${esc(k)}">`).join('')}</datalist>
   <div class="grid2"><label>التاريخ<input id="ex_date" type="date" value="${today()}"></label><label>النوع<div class="sw" id="ex_kind"><button type="button" class="on" data-act="expKind" data-k="variable">متغيرة</button><button type="button" data-act="expKind" data-k="fixed">ثابتة</button></div></label></div>
   <p class="muted small">المتغيرة بتزيد وبتقل حسب البيع (توصيل، إعلانات، أكياس). الثابتة بتندفع حتى لو ما بعت (إيجار، رواتب، كهرباء).</p>
   <input id="ex_note" placeholder="ملاحظة (اختياري)"><button class="btn" data-act="addExpense">${I.plus}سجّل المصروف</button></div></div>
  </div></section>
  <section class="band"><div class="sec-h"><h2 style="margin:0">مصاريف الشهر</h2><input type="month" id="cmMonth" value="${m}" style="width:auto"></div><div id="expBody"><p class="muted">جارِ التحميل…</p></div></section>`;
};
AFTER.costs = async () => {
  const m = U.costMonth || today().slice(0, 7), [y, mo] = m.split('-').map(Number), a = m + '-01', b = dstr(new Date(y, mo, 0));
  const [ex, sl] = await Promise.all([Data.range('expenses', a, b), Data.range('sales', a, b)]);
  if (U.route !== 'costs') return; const box = $('#expBody'); if (!box) return;
  const R = saleStats(sl), vx = ex.filter(e => e.kind === 'variable').reduce((s, e) => s + e.amount, 0), fx = ex.filter(e => e.kind !== 'variable').reduce((s, e) => s + e.amount, 0);
  const g = {}; ex.forEach(e => { g[e.name] = (g[e.name] || 0) + e.amount; });
  box.innerHTML = `<div class="stats" style="margin-top:0"><div><span>متغيرة تلقائية (من البيع)</span><b>${money(R.variable)}</b></div><div><span>مصاريف متغيرة</span><b>${money(vx)}</b></div><div><span>مصاريف ثابتة</span><b>${money(fx)}</b></div><div><span>التكلفة المتغيرة للقطعة</span><b>${R.pcs > 0 ? money((R.variable + vx) / R.pcs) : '—'}</b></div></div>
  <div class="two" style="margin-top:14px"><div class="card"><h2>حسب البند</h2>${bars(g, money)}</div>
  <div class="card"><h2>السجل</h2>${ex.length ? `<div class="hist">${ex.sort((p, q) => q.date.localeCompare(p.date) || q.createdAt - p.createdAt).map(e => `<div><span>${esc(e.name)} <span class="badge ${e.kind === 'variable' ? 'b-warn' : 'b-ok'}">${e.kind === 'variable' ? 'متغيرة' : 'ثابتة'}</span><br><small class="muted">${esc(fshort(e.date))}${e.note ? ' · ' + esc(e.note) : ''}</small></span><span class="row"><b>${e.original && e.original.currency !== baseCur() ? fmtCur(e.original.amount, e.original.currency) + '<br><small class="muted">' + money(e.amount) + '</small>' : money(e.amount)}</b><button class="x" data-act="delExpense" data-id="${esc(e.id)}" aria-label="حذف">×</button></span></div>`).join('')}</div>` : '<p class="muted">ما في مصاريف مسجلة بهالشهر.</p>'}</div></div>`;
};

Object.assign(ACT, {
  expKind: t => $$('#ex_kind button').forEach(b => b.classList.toggle('on', b === t)),
  addExpense: () => {
    const name = $('#ex_name').value.trim(), amount = num($('#ex_amount').value), cur = $('#ex_cur').value, R = rates();
    if (!name || !amount) { toast('اكتب البند والمبلغ'); return; }
    if (!rateReady(cur, R)) { toast('حط سعر ' + CURRENCIES[cur].name + ' أول'); return; }
    // amount is kept in the base currency for the reports; the original is kept as it was paid
    Data.commit([{ op: 'set', col: 'expenses', id: newId(), data: { date: $('#ex_date').value || today(), createdAt: Date.now(), name,
      amount: r2(conv(amount, cur, baseCur(), R)), original: { currency: cur, amount: r2(amount), rate: R[cur] },
      kind: $('#ex_kind .on').dataset.k, note: $('#ex_note').value.trim(), by: ctx.me.name, createdBy: whoAmI() } }, logOp('expense', `سجّل مصروف ${name}: ${fmtCur(amount, cur)}`)]);
    toast('انسجل المصروف'); render();
  },
  delExpense: async t => { if (await ask('حذف هالمصروف؟', 'حذف', true)) { Data.commit([{ op: 'del', col: 'expenses', id: t.dataset.id }, logOp('expense', 'حذف مصروف')]); render(); } },
  rulePreset: t => { const v = RULE_PRESETS[+t.dataset.i]; $('#vr_name').value = v[0]; $('#vr_type').value = v[1]; $('#vr_pay').value = v[2]; $('#vr_value').focus(); },
  addRule: () => {
    const name = $('#vr_name').value.trim(), value = num($('#vr_value').value);
    if (!name || !value) { toast('اكتب الاسم والقيمة'); return; }
    Data.commit([{ op: 'merge', col: 'settings', data: { variableCostRules: [...(st().variableCostRules || []), { name, type: $('#vr_type').value, value, paymentMethod: $('#vr_pay').value }] } }]);
    toast('انضافت'); render();
  },
  delRule: t => { const r = (st().variableCostRules || []).slice(); r.splice(+t.dataset.i, 1); Data.commit([{ op: 'merge', col: 'settings', data: { variableCostRules: r } }]); render(); }
});
H.input.push(t => { if (t.id === 'ex_name' && EXPENSE_KINDS[t.value]) $$('#ex_kind button').forEach(b => b.classList.toggle('on', b.dataset.k === EXPENSE_KINDS[t.value])); });
H.change.push(t => { if (t.id === 'cmMonth') { U.costMonth = t.value; render(); } });
