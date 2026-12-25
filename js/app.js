// app.js — starts the app: picks local or cloud (Supabase) storage, signs in, listens for live data, wires events.

import { $, S, U, ctx, CFG, IN_CLAUDE, need, dstr, can, isOwner, whoAmI } from './core.js?v=20261225132132';
import { ROUTES, ACT, H, SHEET, note, route, changed, closeSheet, setTheme, isDark, themeIcon, syncChip } from './ui.js?v=20261225132132';
import { Data, COLLECTIONS, TABLE } from './data.js?v=20261225132132';
import { showLogin, showBlocked, showSetPassword } from './views/settings.js?v=20261225132132';
import { autoRate } from './views/rates.js?v=20261225132132';
// Each of these registers its screens and buttons when imported.
import './views/home.js?v=20261225132132';
import './views/items.js?v=20261225132132';
import './views/sell.js?v=20261225132132';
import './views/sales.js?v=20261225132132';
import './views/costs.js?v=20261225132132';
import './views/reports.js?v=20261225132132';
import './views/count.js?v=20261225132132';
import './views/settings.js?v=20261225132132';
import './views/rates.js?v=20261225132132';
import './views/staff.js?v=20261225132132';
import './views/activity.js?v=20261225132132';
import './views/approvals.js?v=20261225132132';
import './labels.js?v=20261225132132';
import './scanner.js?v=20261225132132';
import './export.js?v=20261225132132';
import './pwtoggle.js?v=20261225132132';

let channel = null;

function startLocal() {
  ctx.mode = 'local'; Data.loadLocal();
  ctx.me = { email: '', name: 'المدير', role: 'owner', perms: {} };
  note(IN_CLAUDE ? 'نسخة تجريبية: البيانات بتنحفظ على هالجهاز بس، لحتى تجرّب السستم قبل ما ترفعه.'
    : 'البيانات محفوظة على هذا الجهاز فقط. لتشغيل المزامنة بين الأجهزة اتبع ملف الإعداد (README).');
  U.ready = true; route(); autoRate(false);
}

const EMPTY = () => { for (const k of COLLECTIONS) S[k] = {}; S.rates = {}; S.settings = {}; };

// Signed in: the database says who this is (owner, an active employee, or nobody) and with which switches.
async function startCloud(session) {
  const { data: me, error } = await ctx.sb.rpc('whoami');
  if (error) { note('ما قدرنا نوصل للسيرفر — تأكد من الإنترنت وحدّث الصفحة.'); return; }
  const email = (me && me.email) || (session.user.email || '').toLowerCase();
  if (!me || me.role === 'none') { U.ready = false; ctx.me = { email, name: email, role: 'none', perms: {} }; showBlocked(); return; }
  ctx.me = me.role === 'owner' ? { email, name: 'المدير', role: 'owner', perms: {} }
    : { email, name: me.name || email.split('@')[0], role: 'member', perms: me.perms || {} };
  const d = new Date(); ctx.since = dstr(new Date(d.getFullYear(), d.getMonth() - 1, 1)); // live window: last month + this month
  await listenAll();
}

// First load of everything this account may see, then live changes from the database.
async function loadAll() {
  const since = ctx.since, me = whoAmI();
  const jobs = {
    products: [], stockMoves: [['date', 'gte', since]], rateHistory: [['date', 'gte', since]],
    sales: can('allSales') ? [['date', 'gte', since]] : [['created_by', 'eq', me]]
  };
  if (can('costs')) jobs.productCosts = [];
  if (can('expenses')) jobs.expenses = [['date', 'gte', since]];
  if (can('activity')) jobs.activity = [['date', 'gte', since]];
  if (isOwner()) jobs.members = [];
  jobs.approvals = [['date', 'gte', since]];
  const [cfg, ...res] = await Promise.all([ctx.sb.from('config').select('id,data'), ...Object.entries(jobs).map(([c, f]) => Data.fetch(c, f).then(m => [c, m]))]);
  if (cfg.error) throw cfg.error;
  for (const r of cfg.data || []) S[r.id] = r.data || {};
  for (const [c, m] of res) S[c] = m;
}
ctx.loadAll = loadAll;

async function listenAll() {
  const slow = setTimeout(() => note('الاتصال بطيء — عم نحاول نوصل للسيرفر…'), 10000);
  try { await loadAll(); } catch (e) { clearTimeout(slow); console.error(e); note('ما قدرنا نجيب البيانات — تأكد من الإنترنت وحدّث الصفحة.'); return; }
  clearTimeout(slow); note('');
  const byTable = Object.fromEntries(Object.entries(TABLE).map(([c, t]) => [t, c]));
  if (channel) ctx.sb.removeChannel(channel);
  channel = ctx.sb.channel('store');
  channel.on('postgres_changes', { event: '*', schema: 'public' }, p => {
    const t = p.table, row = p.new && p.new.id ? p.new : null, old = p.old || {};
    if (t === 'config') { if (row) { S[row.id] = row.data || {}; changed(); } return; }
    const c = byTable[t]; if (!c) return;
    if (c === 'members' && row && row.id === whoAmI() && !isOwner()) {   // my own switches changed: start again with the new ones
      location.reload(); return;
    }
    if (p.eventType === 'DELETE') delete S[c][old.id]; else if (row) S[c][row.id] = row.data;
    changed();
  }).subscribe(st => { ctx.live = st === 'SUBSCRIBED'; syncChip(); });
  U.ready = true; route(); autoRate(false);
}

async function boot() {
  themeIcon();
  if (CFG.supabase && CFG.supabase.url && !IN_CLAUDE) {
    try { await need('supabase'); } catch (e) { note('ما قدرنا نحمّل مكتبة السيرفر — تأكد من الإنترنت وحدّث الصفحة.'); return; }
    ctx.sb = window.supabase.createClient(CFG.supabase.url, CFG.supabase.key, { auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true } });
    ctx.mode = 'cloud';
    let current = null;
    ctx.sb.auth.onAuthStateChange((event, session) => {
      if (event === 'PASSWORD_RECOVERY') { U.ready = false; showSetPassword(); return; }
      const uid = session && session.user ? session.user.id : null;
      if (event === 'TOKEN_REFRESHED' || (event === 'SIGNED_IN' && uid === current)) return;   // same person, nothing to redo
      current = uid;
      EMPTY(); ctx.realMe = null;
      if (!session) { U.ready = false; if (channel) { ctx.sb.removeChannel(channel); channel = null; } showLogin(); return; }
      setTimeout(() => startCloud(session), 0);   // let Supabase finish its own work first
    });
  } else startLocal();
}

/* ---------- events ---------- */
Object.assign(ACT, {
  close: () => closeSheet(),
  theme: () => { setTheme(isDark() ? 'light' : 'dark'); if (U.route === 'settings') route(); }
});
document.addEventListener('click', e => {
  const t = e.target.closest('[data-act]'); if (!t || t.disabled) return;
  const f = ACT[t.dataset.act]; if (!f) return;
  if (t.tagName === 'BUTTON') e.preventDefault();
  f(t, e);
});
document.addEventListener('input', e => { for (const h of H.input) h(e.target, e); });
document.addEventListener('change', e => { for (const h of H.change) h(e.target, e); });
document.addEventListener('keydown', e => {
  if (e.key === 'Escape' && SHEET && $('#ask').hidden) { closeSheet(); return; }
  for (const h of H.key) h(e, e.target);
});
// Going to another page (or the phone's back button) closes an open sheet, except the scanner, which keeps scanning.
window.addEventListener('hashchange', () => { if (SHEET && SHEET.kind !== 'scan') closeSheet(); if (U.ready) route(); });
window.addEventListener('online', syncChip); window.addEventListener('offline', syncChip);
const mq = matchMedia('(prefers-color-scheme: dark)'); if (mq.addEventListener) mq.addEventListener('change', themeIcon);

boot();
