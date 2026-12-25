// views/staff.js — employees and what each one may see and do (owner only).
// Each employee is members/{login}: { email, username, name, perms:{...}, active, createdAt, contactEmail? }.
// {login} is "username@staff.angels.invalid" (see STAFF_DOMAIN in core.js); the owner makes it with public.create_staff_login.
// The same switches are enforced by the database (supabase/migrations: RLS and public.commit_ops).

import { $, $$, I, S, ctx, esc, uniq, isOwner, PERMS, PRESETS, presetOf, fshort, dstr, loginEmail, loginName, USERNAME_RE, STAFF_DOMAIN } from '../core.js?v=20261225114025';
import { ACT, openSheet, closeSheet, toast, ask, render, route } from '../ui.js?v=20261225114025';
import { Data, logOp } from '../data.js?v=20261225114025';

const members = () => Object.entries(S.members).sort((a, b) => (a[1].name || a[0]).localeCompare(b[1].name || b[0], 'ar'));
const presetName = perms => { const k = presetOf(perms); return k === 'custom' ? 'صلاحيات مخصصة' : PRESETS[k].name; };

// The card on the settings screen.
export function staffCard() {
  if (!isOwner() || ctx.realMe) return '';
  const list = members();
  return `<div class="card"><h2>الموظفين والصلاحيات</h2>
  <p class="muted small">${ctx.mode === 'cloud' ? 'لكل موظف اسم مستخدم وكلمة سر بتعملهن انت، وبتحدد شو بيشوف وشو بيعمل. لا تعطي حساب واحد لأكتر من شخص.' : 'هلق فيك تجرّب شو رح يشوف كل واحد بزر "شوف متله".'}</p>
  <div class="hist">${list.length ? list.map(([e, m]) => `<div><span><b>${esc(m.name || e)}</b>${m.active ? '' : ' <span class="badge b-bad">موقوف</span>'}<br><small class="muted mono">${esc(loginName(e))}</small><br><small class="muted">${esc(presetName(m.perms))}</small></span>
    <span class="row wrap" style="justify-content:flex-end"><button class="btn ghost" data-act="viewAs" data-e="${esc(e)}">شوف متله</button><button class="btn ghost" data-act="editMember" data-e="${esc(e)}">${I.edit}الصلاحيات</button></span></div>`).join('')
    : '<p class="muted">ما في موظفين مضافين لسا.</p>'}</div>
  <div class="acts"><button class="btn" data-act="newMember">${I.plus}إضافة موظف</button></div></div>`;
}

let M = null, saving = false;   // saving: ignores a second tap on Save while the first is still running   // the member being edited: { email, isNew, name, perms, active }
function memberHtml() {
  const preset = presetOf(M.perms);
  const group = (g, title) => `<h3>${title}</h3><div class="permgrid">${PERMS.filter(p => p[1] === g).map(([k, , label]) =>
    `<label class="perm"><input type="checkbox" class="pm" data-k="${k}" ${M.perms[k] ? 'checked' : ''}>${esc(label)}</label>`).join('')}</div>`;
  return `<h2>${M.isNew ? 'إضافة موظف' : esc(M.name || M.email)}</h2><div class="form">
  ${M.isNew ? `<label>اسم المستخدم (أحرف إنكليزية صغيرة وأرقام، مثلاً sara)<input id="mb_email" type="text" class="mono" dir="ltr" autocapitalize="none" spellcheck="false" autocomplete="off" maxlength="20"></label>
  ${ctx.mode === 'cloud' ? `<div class="grid2"><label>كلمة السر (8 أو أكتر)<input id="mb_pass" type="password" autocomplete="new-password" minlength="8" maxlength="72"></label><label>أعدها<input id="mb_pass2" type="password" autocomplete="new-password" minlength="8" maxlength="72"></label></div>` : ''}`
    : `<p class="muted">اسم المستخدم: <b class="mono">${esc(loginName(M.email))}</b></p>`}
  <label>الاسم (بيطلع عالفواتير)<input id="mb_name" value="${esc(M.name)}"></label>
  <div><div class="sublabel">جاهزة</div><div class="chips" id="mb_presets">${Object.entries(PRESETS).map(([k, v]) => `<button type="button" class="chip ${preset === k ? 'on' : ''}" data-act="memberPreset" data-k="${k}">${v.name}</button>`).join('')}${preset === 'custom' ? '<span class="chip on">مخصص</span>' : ''}</div></div>
  <p class="muted small">كل موظف بيقدر يبيع ويمسح الباركود ويشوف المتوفر. الباقي حسب اللي بتختاره:</p>
  ${group('see', 'شو بيشوف')}${group('do', 'شو بيقدر يعمل')}
  ${M.isNew ? '' : `<label class="perm"><input type="checkbox" id="mb_active" ${M.active ? 'checked' : ''}>الحساب شغّال (شيل الصح لتوقفه فوراً)</label>`}
  ${!M.isNew && ctx.mode === 'cloud' && M.email.endsWith('@' + STAFF_DOMAIN) ? `<details><summary>تغيير كلمة السر</summary><div class="grid2"><label>كلمة سر جديدة<input id="mb_np" type="password" autocomplete="new-password" minlength="8" maxlength="72"></label><label>أعدها<input id="mb_np2" type="password" autocomplete="new-password" minlength="8" maxlength="72"></label></div><button class="btn ghost" data-act="memberPassword">غيّر كلمة السر</button></details>` : ''}
  <div class="acts sticky"><button class="btn big" data-act="saveMember">حفظ</button></div>
  ${M.isNew ? '' : `<div class="acts"><button class="btn ghost danger" data-act="deleteMember">حذف الموظف</button></div>`}</div>`;
}
function readPerms() { $$('.pm').forEach(i => { M.perms[i.dataset.k] = i.checked; }); }
function openMember(email) {
  const m = email ? S.members[email] : null;
  M = m ? { email, isNew: false, name: m.name || '', perms: Object.assign({}, m.perms || {}), active: m.active !== false }
    : { email: '', isNew: true, name: '', perms: Object.assign({}, PRESETS.seller.perms), active: true };
  openSheet(memberHtml(), 'member');
}

Object.assign(ACT, {
  newMember: () => openMember(null),
  editMember: t => openMember(t.dataset.e),
  memberPreset: t => {
    const keep = ['mb_email', 'mb_pass', 'mb_pass2'].map(id => [id, $('#' + id) ? $('#' + id).value : '']);
    M.perms = Object.assign({}, PRESETS[t.dataset.k].perms); M.name = $('#mb_name').value;
    $('#sheetBody').innerHTML = memberHtml(); keep.forEach(([id, v]) => { if ($('#' + id)) $('#' + id).value = v; });
  },
  saveMember: async () => {
    if (saving) return;
    saving = true;
    try { await saveMemberNow(); } finally { saving = false; }
  },
});
async function saveMemberNow() {
    readPerms();
    const user = M.isNew ? $('#mb_email').value.trim().toLowerCase() : '', name = $('#mb_name').value.trim();
    if (M.isNew && !USERNAME_RE.test(user)) { toast('اسم المستخدم: 3 لـ 20 حرف، أحرف إنكليزية صغيرة وأرقام بس'); return; }
    const email = M.isNew ? loginEmail(user) : M.email;
    if (M.isNew && S.members[email]) { toast('هالاسم مستعمل'); return; }
    if (M.isNew && ctx.mode === 'cloud') {
      const p = $('#mb_pass').value;
      if (p.length < 8) { toast('كلمة السر لازم تكون 8 أحرف أو أكتر'); return; }
      if (p !== $('#mb_pass2').value) { toast('كلمتين السر مو متل بعض'); return; }
      const { error } = await ctx.sb.rpc('create_staff_login', { username: user, password: p });
      if (error) { toast(/username_taken|duplicate key/.test(error.message) ? 'هالاسم مستعمل، اختار غيره' : 'ما انعمل الحساب: ' + error.message); return; }
    }
    const active = M.isNew ? true : $('#mb_active').checked, old = S.members[email];
    const data = { email, username: loginName(email), name: name || loginName(email), perms: M.perms, active,
      contactEmail: old ? old.contactEmail || '' : '', createdAt: old ? old.createdAt || Date.now() : Date.now(), updatedAt: Date.now() };
    Data.commit([{ op: 'set', col: 'members', id: email, data },
      logOp('member', `${M.isNew ? 'ضاف الموظف' : 'عدّل صلاحيات'} ${data.name}: ${presetName(M.perms)}${active ? '' : ' (موقوف)'}`, email)]);
    closeSheet(); toast('انحفظ'); render();
}
Object.assign(ACT, {
  deleteMember: async () => {
    if (!(await ask(`حذف ${M.name || M.email}؟ ما رح يقدر يفوت عالسستم. فواتيره القديمة بتضل.`, 'حذف', true))) return;
    const ok = await Data.commit([{ op: 'del', col: 'members', id: M.email }, logOp('member', `حذف الموظف ${M.name || M.email}`, M.email)]);
    if (ok && ctx.mode === 'cloud' && M.email.endsWith('@' + STAFF_DOMAIN)) await ctx.sb.rpc('remove_staff_login', { username: loginName(M.email) });
    closeSheet(); render();
  },
  memberPassword: async () => {
    const p = $('#mb_np').value;
    if (p.length < 8) { toast('كلمة السر لازم تكون 8 أحرف أو أكتر'); return; }
    if (p !== $('#mb_np2').value) { toast('كلمتين السر مو متل بعض'); return; }
    const { error } = await ctx.sb.rpc('set_staff_password', { username: loginName(M.email), password: p });
    if (error) { toast('ما تغيّرت: ' + error.message); return; }
    Data.commit([logOp('member', `غيّر كلمة سر ${M.name || loginName(M.email)}`, M.email)]);
    $('#mb_np').value = $('#mb_np2').value = ''; toast('تغيّرت كلمة السر، وانطلع من أجهزته');
  },
  // Preview the app exactly as this employee would see it (on this device only).
  viewAs: t => {
    const e = t.dataset.e, m = S.members[e]; if (!m) return;
    ctx.realMe = ctx.me; ctx.me = { email: e, name: m.name || e, role: 'member', perms: Object.assign({}, m.perms || {}) };
    location.hash = '#home'; route(); window.scrollTo(0, 0);
  },
  viewAsEnd: () => { if (!ctx.realMe) return; ctx.me = ctx.realMe; ctx.realMe = null; location.hash = '#settings'; route(); }
});
