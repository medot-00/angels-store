// ui.js — screen plumbing: router, bottom sheet, dialogs, toast, theme, file download.
// Each screen module registers itself in ROUTES / AFTER / ACT / H.

import { $, $$, I, U, ctx, st, can, isOwner, esc, IN_CLAUDE } from './core.js?v=20261225132336';

export const ROUTES = {};   // route name -> () => html
export const AFTER = {};    // route name -> async fn run after the html is on screen
export const ACT = {};      // data-act name -> (element, event) => void
export const H = { input: [], change: [], key: [] }; // extra event handlers
export const MORE_ROUTES = ['sales', 'costs', 'reports', 'count', 'settings', 'activity'];
// screens that need a permission (see PERMS in core.js)
const ROUTE_PERMS = { costs: 'expenses', reports: 'reports', count: 'stocktake', activity: 'activity' };

export function toast(m) {
  const t = $('#toast'); t.textContent = m; t.classList.add('on');
  clearTimeout(t._t); t._t = setTimeout(() => t.classList.remove('on'), 2800);
}
export function note(m) { const n = $('#note'); n.textContent = m || ''; n.hidden = !m; }
export function ask(msg, ok = 'تأكيد', danger) {
  return new Promise(res => {
    const d = $('#ask'); $('#askMsg').textContent = msg;
    const b = $('[data-ok]', d); b.textContent = ok; b.classList.toggle('danger', !!danger);
    d.hidden = false;
    d.onclick = e => {
      const y = e.target.closest('[data-ok]'), n = e.target.closest('[data-no]');
      if (y || n || e.target === d) { d.hidden = true; d.onclick = null; res(!!y); }
    };
  });
}

/* ---------- bottom sheet ---------- */
export let SHEET = null;
export function openSheet(html, kind, extra) {
  const prev = SHEET; SHEET = null;
  if (prev && prev.onClose) prev.onClose();
  $('#sheetBody').innerHTML = html;
  $('#sheet').hidden = false; document.body.classList.add('lock');
  SHEET = Object.assign({ kind }, extra || {});
  $('.sh-card').scrollTop = 0;
  if (SHEET.refresh) $('#sheetBody').innerHTML = SHEET.refresh();
  return SHEET;
}
export function closeSheet() {
  const s = SHEET; SHEET = null;
  if (s && s.onClose) s.onClose();
  $('#sheet').hidden = true; document.body.classList.remove('lock');
}
export function refreshSheet() {
  if (SHEET && SHEET.refresh) { const c = $('.sh-card'), y = c.scrollTop; $('#sheetBody').innerHTML = SHEET.refresh(); c.scrollTop = y; }
}

/* ---------- rendering ---------- */
export const editing = sel => { const a = document.activeElement; return !!(a && a.closest && a.closest(sel) && /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName)); };
let queued = false, pending = false;
// Call after any data change. Never redraws a field the person is typing in.
export function changed() {
  if (queued) return; queued = true;
  requestAnimationFrame(() => {
    queued = false;
    if (editing('#view')) pending = true; else render();
    if (SHEET && SHEET.refresh && !editing('#sheet')) refreshSheet();
  });
}
document.addEventListener('focusout', () => setTimeout(() => { if (pending && !editing('#view')) { pending = false; render(); } }, 60));

export function route() {
  let r = (location.hash || '#home').slice(1);
  if (!ROUTES[r]) r = 'home';
  if (ROUTE_PERMS[r] && !can(ROUTE_PERMS[r])) r = 'home';
  U.route = r; render(); window.scrollTo(0, 0);
}
export function render() {
  if (!U.ready) return;
  pending = false;
  const s = st();
  $('#tagline').textContent = s.tagline || '';
  document.title = (s.storeName || 'Angels') + ' نظام المحل';
  $('#tabbar').hidden = false;
  $('#view').innerHTML = ROUTES[U.route]();
  $$('#tabbar [data-r]').forEach(a => a.classList.toggle('on', a.dataset.r === U.route || (a.dataset.r === 'more' && MORE_ROUTES.includes(U.route))));
  if (AFTER[U.route]) AFTER[U.route]();
  syncChip(); viewAsBar();
}
// While the owner previews what an employee sees.
function viewAsBar() {
  const b = $('#asBanner'); if (!b) return;
  if (!ctx.realMe) { b.hidden = true; return; }
  b.hidden = false;
  b.innerHTML = `<span>عم تشوف السستم متل ما بيشوفه <b>${esc(ctx.me.name)}</b></span><button class="btn pink" data-act="viewAsEnd">رجوع لحسابي</button>`;
}
export function syncChip() {
  const c = $('#sync');
  if (ctx.mode === 'local') c.textContent = IN_CLAUDE ? 'نسخة تجريبية' : 'على هذا الجهاز';
  else c.textContent = navigator.onLine ? 'متزامن' : 'بدون إنترنت';
}

/* ---------- theme (light / dark / follow the phone) ---------- */
export const isDark = () => {
  const t = document.documentElement.getAttribute('data-theme');
  return t ? t === 'dark' : matchMedia('(prefers-color-scheme: dark)').matches;
};
export function setTheme(t) {
  try { t ? localStorage.setItem('angels-theme', t) : localStorage.removeItem('angels-theme'); } catch (e) { /* private mode */ }
  if (t) document.documentElement.setAttribute('data-theme', t); else document.documentElement.removeAttribute('data-theme');
  themeIcon();
}
export function themeIcon() {
  const d = isDark(), b = $('#themeBtn');
  b.innerHTML = d ? I.sun : I.moon;
  b.setAttribute('aria-label', d ? 'الوضع الفاتح' : 'الوضع الداكن');
  $('meta[name=theme-color]').setAttribute('content', d ? '#2a1820' : '#febacb');
}

/* ---------- file download ---------- */
export async function saveFile(name, data, type) {
  const blob = data instanceof Blob ? data : new Blob([data], { type });
  if (IN_CLAUDE) {
    try { const dl = await window.claude.use('downloads'); if (dl) { await dl.save({ filename: name, data: blob }); toast('تم التنزيل'); return true; } }
    catch (e) { if (e && e.code === 'declined') return false; }
    toast('التنزيل مو متاح هون'); return false;
  }
  const url = URL.createObjectURL(blob), a = document.createElement('a');
  a.href = url; a.download = name; document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60000);
  return true;
}
