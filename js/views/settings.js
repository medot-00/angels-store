// views/settings.js — shop settings, appearance, staff accounts, data; plus the sign-in screens.

import { $, I, S, U, ctx, esc, int, num, uniq, st, can, isOwner, CODES, CURRENCIES, loginEmail, loginName, USERNAME_RE } from '../core.js?v=20261224203109';
import { ROUTES, ACT, H, toast, ask, render, setTheme, closeSheet } from '../ui.js?v=20261224203109';
import { Data, logOp } from '../data.js?v=20261224203109';
import { staffCard } from './staff.js?v=20261224203109';
import { LABEL_SIZES } from '../labels.js?v=20261224203109';

const splitList = v => uniq(String(v || '').split(/[،,\n]/).map(x => x.trim()).filter(Boolean));


ROUTES.settings = () => {
  const s = st(), th = document.documentElement.getAttribute('data-theme') || '', owner = isOwner() && !ctx.realMe, mg = can('settings');
  return `<section class="band"><h1>الإعدادات</h1><div class="two" style="margin-top:14px">
  <div class="card"><h2>المظهر</h2><div class="sw">${[['', 'تلقائي'], ['light', 'فاتح'], ['dark', 'داكن']].map(([k, l]) => `<button class="${th === k ? 'on' : ''}" data-act="setTheme" data-k="${k}">${l}</button>`).join('')}</div>
   <p class="muted small" style="margin-top:10px">"تلقائي" بيمشي مع إعداد الجوال. فيك كمان تبدّل من زر القمر فوق.</p></div>
  ${mg ? `<div class="card"><h2>المحل</h2><div class="form">
   <label>اسم المحل<input id="st_storeName" value="${esc(s.storeName)}"></label>
   <div class="grid2"><label>الهاتف<input id="st_phone" value="${esc(s.phone)}" inputmode="tel"></label><label>العنوان<input id="st_address" value="${esc(s.address)}"></label></div>
   <label>سطر آخر الفاتورة<input id="st_receiptFooter" value="${esc(s.receiptFooter)}"></label>
   <div class="grid2"><label>تنبيه المخزون الافتراضي<input id="st_lowStockDefault" inputmode="numeric" value="${esc(s.lowStockDefault)}"></label>
   <label>نوع الملصق الافتراضي<select id="st_labelSize">${Object.entries(LABEL_SIZES).map(([k, v]) => `<option value="${k}" ${k === s.labelSize ? 'selected' : ''}>${esc(v.title)}</option>`).join('')}</select></label></div>
   <label>المقاسات (افصل بينها بفاصلة)<textarea id="st_sizes" rows="2">${esc(s.sizes.join('، '))}</textarea></label>
   <label>الألوان<textarea id="st_colors" rows="2">${esc(s.colors.join('، '))}</textarea></label>
   <label>الفئات<textarea id="st_categories" rows="2">${esc(s.categories.join('، '))}</textarea></label>
   <label>أسماء البائعين (بتطلع بالفاتورة)<textarea id="st_sellers" rows="2">${esc((s.sellers || []).join('، '))}</textarea></label>
   <button class="btn" data-act="saveSettings">حفظ الإعدادات</button></div></div>
  <div class="card"><h2>العملات</h2><div class="form">
   <label>العملة الأساسية للأسعار والتقارير<select id="st_currency">${CODES.map(c => `<option value="${c}" ${c === s.currency ? 'selected' : ''}>${CURRENCIES[c].name}</option>`).join('')}</select></label>
   <p class="muted small">كل الأسعار والأرباح بتنحفظ بهالعملة. الدولار أفضل لأنو ثابت. لا تغيّرها بعد ما تسجل أسعار. الزبون دايماً بيدفع بالليرة السورية حسب القرار، والفاتورة بالليرة.</p>
   <label>تقريب الليرة لأقرب<select id="st_roundSYP">${[1, 5, 10, 25, 50, 100].map(n => `<option value="${n}" ${n === num(s.roundSYP) ? 'selected' : ''}>${n} ليرة</option>`).join('')}</select></label>
   <label>أكبر خصم بيقدر يعطيه الموظف بدون موافقة (%)<input id="st_discountCapPct" inputmode="decimal" value="${esc(s.discountCapPct ?? 10)}"></label>
   <p class="muted small">أكبر من هالنسبة بيروح طلب للمدير. المدير والمالك ما عندهم سقف.</p>
   <button class="btn ghost" data-act="rates">سعر الصرف اليوم</button>
   <button class="btn" data-act="saveCurrency">حفظ</button></div></div>` : ''}
  ${staffCard()}
  <div class="card"><h2>البيانات</h2><p>${ctx.mode === 'cloud' ? 'البيانات محفوظة أونلاين ومتزامنة بين كل الأجهزة. البيع بدو إنترنت.' : 'البيانات محفوظة على هالجهاز بس. لتشغيل المزامنة بين الأجهزة اتبع ملف الإعداد (README).'}</p>
   ${can('export') ? '<p class="muted small">"تصدير كل البيانات" بيعطيك ملف ZIP فيه جداول مرتبة (القطع، الباركودات، الفواتير، التكاليف…) بتفتح بـ Excel أو بتنقلها لأي برنامج تاني بعدين.</p>' : ''}
   <div class="acts">${can('export') ? `<button class="btn" data-act="exportAll">${I.box}تصدير كل البيانات</button><button class="btn ghost" data-act="backup">نسخة احتياطية</button><button class="btn ghost" data-act="csvStock">جدول المخزون Excel</button>` : ''}${owner ? '<button class="btn ghost" data-act="importStart">استرجاع نسخة</button>' : ''}</div></div>
  ${mg ? `<div class="card"><h2>الفاتورة المطبوعة</h2><div class="form">
   <label>نوع الورق<select id="st_invoicePaper">${[['80mm', 'طابعة إيصالات 80 ملم'], ['58mm', 'طابعة إيصالات 58 ملم'], ['A4', 'ورق A4 عادي']].map(([k, l]) => `<option value="${k}" ${k === s.invoicePaper ? 'selected' : ''}>${l}</option>`).join('')}</select></label>
   <p class="muted small">الفاتورة بتنطبع بالليرة السورية من زر "طباعة" بعد كل بيعة.</p>
   <button class="btn" data-act="savePaper">حفظ</button></div></div>` : ''}
  ${ctx.mode === 'cloud' ? `<div class="card"><h2>الحساب</h2><p class="mono">${esc(loginName(ctx.me.email))}</p><p class="muted">${isOwner() ? 'مالك المحل' : 'موظف'}</p><button class="btn ghost" data-act="logout">${I.out}تسجيل خروج</button></div>` : ''}
  </div></section>`;
};

/* ---------- sign in ---------- */
// Supabase sends its own emails (confirm a new account, reset a password); their links come back to this page.
const back = () => location.origin + location.pathname;
export function showLogin(msg, info) {
  $('#tabbar').hidden = true; $('#sync').textContent = '';
  $('#view').innerHTML = `<section class="login"><div class="card"><h1>تسجيل الدخول</h1><p class="muted">الموظف: اكتب اسم المستخدم وكلمة السر اللي عطاك ياهن المدير.</p>
  <label>اسم المستخدم <small class="muted">(المالك: إيميله)</small><input id="lg_email" type="text" class="mono" autocomplete="username" autocapitalize="none" spellcheck="false" dir="ltr" maxlength="120"></label><label>كلمة السر<input id="lg_pass" type="password" autocomplete="current-password" maxlength="72"></label>
  <p id="lg_err" class="danger">${esc(msg || '')}</p><p id="lg_info" class="okc">${esc(info || '')}</p><button class="btn big" data-act="login">دخول</button>
  <div class="row wrap" style="justify-content:space-between"><button class="link" data-act="signupStart">صاحب المحل أول مرة؟</button><button class="link" data-act="resetPass">نسيت كلمة السر</button></div></div></section>`;
}
function showSignup() {
  const e = ($('#lg_email') || {}).value || '';
  $('#view').innerHTML = `<section class="login"><div class="card"><h1>حساب صاحب المحل</h1><p class="muted">للمالك بس: اكتب إيميلك واختار كلمة سر (8 أحرف أو أكتر). الموظفين ما بيعملوا حساب، المدير بيعملّهن ياه.</p>
  <label>الإيميل<input id="su_email" type="email" class="mono" autocomplete="username" maxlength="120" value="${esc(e)}"></label>
  <label>كلمة السر<input id="su_pass" type="password" autocomplete="new-password" minlength="8" maxlength="72"></label>
  <label>أعد كلمة السر<input id="su_pass2" type="password" autocomplete="new-password" minlength="8" maxlength="72"></label>
  <p id="su_err" class="danger"></p><button class="btn big" data-act="signup">اعمل الحساب</button><button class="link" data-act="loginBack">رجوع لتسجيل الدخول</button></div></section>`;
}
export function showSetPassword() {
  $('#tabbar').hidden = true;
  $('#view').innerHTML = `<section class="login"><div class="card"><h1>كلمة سر جديدة</h1><p class="muted">اختار كلمة سر جديدة (8 أحرف أو أكتر).</p>
  <label>كلمة السر<input id="np_pass" type="password" autocomplete="new-password" minlength="8" maxlength="72"></label>
  <label>أعد كلمة السر<input id="np_pass2" type="password" autocomplete="new-password" minlength="8" maxlength="72"></label>
  <p id="np_err" class="danger"></p><button class="btn big" data-act="setPassword">حفظ</button></div></section>`;
}
export function showBlocked() {
  $('#tabbar').hidden = true;
  $('#view').innerHTML = `<section class="login"><div class="card"><h1>الحساب مو مفعّل</h1><p>حسابك <span class="mono">${esc(loginName(ctx.me.email))}</span> مو مضاف لقائمة موظفين المحل، أو موقوف. اطلب من المدير يفعّله من الإعدادات.</p><button class="btn ghost" data-act="logout">${I.out}تسجيل خروج</button></div></section>`;
}
const authError = x => {
  const m = String((x && (x.code || x.message)) || '');
  if (/invalid_credentials|Invalid login/i.test(m)) return 'اسم المستخدم أو كلمة السر غلط';
  if (/email_not_confirmed|not confirmed/i.test(m)) return 'لسا ما أكدت الإيميل. افتح الإيميل اللي وصلك واضغط الرابط.';
  if (/user_already_exists|already registered/i.test(m)) return 'في حساب بهالإيميل. ادخل، أو اضغط "نسيت كلمة السر".';
  if (/weak_password|Password should/i.test(m)) return 'كلمة السر ضعيفة. استعمل 8 أحرف أو أكتر.';
  if (/rate|too many|over_email_send_rate_limit/i.test(m)) return 'محاولات كتيرة، جرّب بعد شوي';
  if (/fetch|network/i.test(m)) return 'ما في إنترنت';
  return 'صار خطأ: ' + m;
};
const okEmail = e => /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(e);

Object.assign(ACT, {
  setTheme: t => { setTheme(t.dataset.k); render(); },
  saveSettings: () => {
    const g = k => $('#st_' + k).value;
    Data.commit([{ op: 'merge', col: 'settings', data: {
      storeName: g('storeName').trim() || 'Angels', phone: g('phone').trim(), address: g('address').trim(),
      receiptFooter: g('receiptFooter').trim(), lowStockDefault: int(g('lowStockDefault')), labelSize: g('labelSize'),
      sizes: splitList(g('sizes')), colors: splitList(g('colors')), categories: splitList(g('categories')), sellers: splitList(g('sellers')) } }, logOp('settings', 'عدّل إعدادات المحل')]);
    toast('انحفظت الإعدادات');
  },
  savePaper: () => { Data.commit([{ op: 'merge', col: 'settings', data: { invoicePaper: $('#st_invoicePaper').value } }]); toast('انحفظ'); },
  saveCurrency: async () => {
    const cur = $('#st_currency').value, s = st();
    if (cur !== s.currency && Object.keys(S.products).length && !(await ask(`عندك أسعار محفوظة ${CURRENCIES[s.currency].inName}. إذا غيّرت العملة الأساسية، نفس الأرقام رح تنقرأ ${CURRENCIES[cur].inName} وما رح تتحوّل. متأكد؟`, 'غيّر', true))) return;
    const cap = num($('#st_discountCapPct').value); if (cap < 0 || cap > 100) { toast('النسبة لازم تكون بين 0 و 100'); return; }
    const data = { currency: cur, defaultPayCurrency: 'SYP', roundSYP: num($('#st_roundSYP').value) || 1, discountCapPct: cap };
    Data.commit([{ op: 'merge', col: 'settings', data }, logOp('settings', 'عدّل إعدادات العملات')]); toast('انحفظ'); render();
  },
  login: async () => {
    const v = $('#lg_email').value.trim().toLowerCase(), p = $('#lg_pass').value, err = $('#lg_err');
    if (!v || !p) { err.textContent = 'اكتب اسم المستخدم وكلمة السر'; return; }
    if (!v.includes('@') && !USERNAME_RE.test(v)) { err.textContent = 'اسم المستخدم فيه أحرف إنكليزية صغيرة وأرقام بس'; return; }
    const e = loginEmail(v);
    err.textContent = '';
    const { error } = await ctx.sb.auth.signInWithPassword({ email: e, password: p });
    if (error) err.textContent = authError(error);
  },
  signupStart: () => showSignup(),
  loginBack: () => showLogin(),
  signup: async () => {
    const e = $('#su_email').value.trim().toLowerCase(), p = $('#su_pass').value, err = $('#su_err');
    if (!okEmail(e)) { err.textContent = 'اكتب إيميل صحيح'; return; }
    if (p.length < 8) { err.textContent = 'كلمة السر لازم تكون 8 أحرف أو أكتر'; return; }
    if (p !== $('#su_pass2').value) { err.textContent = 'كلمتين السر مو متل بعض'; return; }
    const { data, error } = await ctx.sb.auth.signUp({ email: e, password: p, options: { emailRedirectTo: back() } });
    if (error) { err.textContent = authError(error); return; }
    if (!data.session) showLogin('', 'إذا وصلك إيميل تأكيد على ' + e + '، اضغط الرابط اللي فيه، وبعدين ادخل من هون.');
  },
  resetPass: async () => {
    const e = $('#lg_email').value.trim().toLowerCase(), err = $('#lg_err'), info = $('#lg_info');
    if (e && !e.includes('@')) { err.textContent = ''; info.textContent = 'اطلب من المدير يغيّرلك كلمة السر من صفحة الموظفين.'; return; }
    if (!okEmail(e)) { err.textContent = 'الموظف: اطلب من المدير يغيّرلك كلمة السر. المالك: اكتب إيميلك أول.'; return; }
    const { error } = await ctx.sb.auth.resetPasswordForEmail(e, { redirectTo: back() });
    if (error) { err.textContent = authError(error); return; }
    err.textContent = ''; info.textContent = 'إذا في حساب بهالإيميل، بعتنالك رابط لتغيير كلمة السر.';
  },
  setPassword: async () => {
    const p = $('#np_pass').value, err = $('#np_err');
    if (p.length < 8) { err.textContent = 'كلمة السر لازم تكون 8 أحرف أو أكتر'; return; }
    if (p !== $('#np_pass2').value) { err.textContent = 'كلمتين السر مو متل بعض'; return; }
    const { error } = await ctx.sb.auth.updateUser({ password: p });
    if (error) { err.textContent = authError(error); return; }
    toast('انحفظت كلمة السر'); location.replace(back());
  },
  logout: async () => { if (await ask('تسجيل خروج؟', 'خروج')) { closeSheet(); if (ctx.sb) await ctx.sb.auth.signOut(); } }
});
H.key.push((e, t) => { if (e.key === 'Enter' && t.id === 'lg_pass') { e.preventDefault(); ACT.login(); } });
