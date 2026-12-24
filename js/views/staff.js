// views/staff.js — employees and what each one may see and do (owner only).
// Each employee is members/{email}: { email, name, perms:{...}, active, createdAt }.
// The same switches are enforced by the database (supabase/migrations: RLS and public.commit_ops).

import { $, $$, I, S, ctx, esc, uniq, isOwner, PERMS, PRESETS, presetOf, fshort, dstr } from '../core.js';
import { ACT, openSheet, closeSheet, toast, ask, render, route } from '../ui.js';
import { Data, logOp } from '../data.js';

const members = () => Object.entries(S.members).sort((a, b) => (a[1].name || a[0]).localeCompare(b[1].name || b[0], 'ar'));
const presetName = perms => { const k = presetOf(perms); return k === 'custom' ? 'صلاحيات مخصصة' : PRESETS[k].name; };

// The card on the settings screen.
export function staffCard() {
  if (!isOwner() || ctx.realMe) return '';
  const list = members();
  return `<div class="card"><h2>الموظفين والصلاحيات</h2>
  <p class="muted small">كل موظف إله حساب، وانت بتحدد شو بيشوف وشو بيقدر يعمل. ${ctx.mode === 'cloud' ? 'ضيف الموظف هون بإيميله، وبعدين خليه يفتح الموقع ويضغط "أول مرة؟ اعمل كلمة سر" بنفس الإيميل. لكل موظف حساب خاص، بدون حسابات مشتركة.' : 'الحماية الحقيقية بتشتغل لما يصير لكل موظف حساب. هلق فيك تجرّب شو رح يشوف كل واحد بزر "شوف متله".'}</p>
  <div class="hist">${list.length ? list.map(([e, m]) => `<div><span><b>${esc(m.name || e)}</b>${m.active ? '' : ' <span class="badge b-bad">موقوف</span>'}<br><small class="muted mono">${esc(e)}</small><br><small class="muted">${esc(presetName(m.perms))}</small></span>
    <span class="row wrap" style="justify-content:flex-end"><button class="btn ghost" data-act="viewAs" data-e="${esc(e)}">شوف متله</button><button class="btn ghost" data-act="editMember" data-e="${esc(e)}">${I.edit}الصلاحيات</button></span></div>`).join('')
    : '<p class="muted">ما في موظفين مضافين لسا.</p>'}</div>
  <div class="acts"><button class="btn" data-act="newMember">${I.plus}إضافة موظف</button></div></div>`;
}

let M = null;   // the member being edited: { email, isNew, name, perms, active }
function memberHtml() {
  const preset = presetOf(M.perms);
  const group = (g, title) => `<h3>${title}</h3><div class="permgrid">${PERMS.filter(p => p[1] === g).map(([k, , label]) =>
    `<label class="perm"><input type="checkbox" class="pm" data-k="${k}" ${M.perms[k] ? 'checked' : ''}>${esc(label)}</label>`).join('')}</div>`;
  return `<h2>${M.isNew ? 'إضافة موظف' : esc(M.name || M.email)}</h2><div class="form">
  ${M.isNew ? `<label>الإيميل (نفس إيميل حسابه)<input id="mb_email" type="email" class="mono" autocomplete="off"></label>` : `<p class="mono muted">${esc(M.email)}</p>`}
  <label>الاسم (بيطلع عالفواتير)<input id="mb_name" value="${esc(M.name)}"></label>
  <div><div class="sublabel">جاهزة</div><div class="chips" id="mb_presets">${Object.entries(PRESETS).map(([k, v]) => `<button type="button" class="chip ${preset === k ? 'on' : ''}" data-act="memberPreset" data-k="${k}">${v.name}</button>`).join('')}${preset === 'custom' ? '<span class="chip on">مخصص</span>' : ''}</div></div>
  <p class="muted small">كل موظف بيقدر يبيع ويمسح الباركود ويشوف المتوفر. الباقي حسب اللي بتختاره:</p>
  ${group('see', 'شو بيشوف')}${group('do', 'شو بيقدر يعمل')}
  ${M.isNew ? '' : `<label class="perm"><input type="checkbox" id="mb_active" ${M.active ? 'checked' : ''}>الحساب شغّال (شيل الصح لتوقفه فوراً)</label>`}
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
  memberPreset: t => { const name = $('#mb_name').value, em = $('#mb_email') ? $('#mb_email').value : ''; M.perms = Object.assign({}, PRESETS[t.dataset.k].perms); M.name = name;
    $('#sheetBody').innerHTML = memberHtml(); if ($('#mb_email')) $('#mb_email').value = em; },
  saveMember: () => {
    readPerms();
    const email = M.isNew ? $('#mb_email').value.trim().toLowerCase() : M.email, name = $('#mb_name').value.trim();
    if (!/^\S+@\S+\.\S+$/.test(email)) { toast('اكتب إيميل صحيح'); return; }
    if (M.isNew && S.members[email]) { toast('هالموظف مضاف من قبل'); return; }
    const active = M.isNew ? true : $('#mb_active').checked, old = S.members[email];
    const data = { email, name: name || email.split('@')[0], perms: M.perms, active, createdAt: old ? old.createdAt || Date.now() : Date.now(), updatedAt: Date.now() };
    Data.commit([{ op: 'set', col: 'members', id: email, data },
      logOp('member', `${M.isNew ? 'ضاف الموظف' : 'عدّل صلاحيات'} ${data.name}: ${presetName(M.perms)}${active ? '' : ' (موقوف)'}`, email)]);
    closeSheet(); toast('انحفظ'); render();
  },
  deleteMember: async () => {
    if (!(await ask(`حذف ${M.name || M.email}؟ ما رح يقدر يفوت عالسستم. فواتيره القديمة بتضل.`, 'حذف', true))) return;
    Data.commit([{ op: 'del', col: 'members', id: M.email }, logOp('member', `حذف الموظف ${M.name || M.email}`, M.email)]);
    closeSheet(); render();
  },
  // Preview the app exactly as this employee would see it (on this device only).
  viewAs: t => {
    const e = t.dataset.e, m = S.members[e]; if (!m) return;
    ctx.realMe = ctx.me; ctx.me = { email: e, name: m.name || e, role: 'member', perms: Object.assign({}, m.perms || {}) };
    location.hash = '#home'; route(); window.scrollTo(0, 0);
  },
  viewAsEnd: () => { if (!ctx.realMe) return; ctx.me = ctx.realMe; ctx.realMe = null; location.hash = '#settings'; route(); }
});
