// views/activity.js — "who did what, when": voids, returns, discounts, price and stock changes, rates, settings, staff.
// Staff can add lines but never change or delete them (enforced by public.commit_ops in the database).

import { $, I, S, U, esc, today, addDays, fdate, ftime, uniq } from '../core.js?v=20261225131153';
import { ROUTES, AFTER, H, render } from '../ui.js?v=20261225131153';

const ICONS = { void: 'إلغاء', return: 'مرتجع', discount: 'خصم', product: 'قطعة', stock: 'مخزون', stocktake: 'جرد', rate: 'سعر صرف',
  settings: 'إعدادات', member: 'موظفين', export: 'تصدير', expense: 'مصروف' };
let who = '', kind = '';

ROUTES.activity = () => {
  const list = Object.values(S.activity).sort((a, b) => b.createdAt - a.createdAt);
  const people = uniq(list.map(a => a.by).filter(Boolean)), kinds = uniq(list.map(a => a.action));
  const shown = list.filter(a => (!who || a.by === who) && (!kind || a.action === kind)).slice(0, 300);
  let day = '';
  return `<section class="band"><h1>سجل العمليات</h1><p class="muted" style="margin-top:8px">كل إلغاء ومرتجع وخصم وتعديل سعر أو مخزون، مين عمله ووقتيش. الموظف ما بيقدر يمسح منه شي.</p>
  <div class="grid2" style="margin:12px 0"><select id="acWho" aria-label="الموظف"><option value="">كل الموظفين</option>${people.map(p => `<option ${p === who ? 'selected' : ''}>${esc(p)}</option>`).join('')}</select>
  <select id="acKind" aria-label="النوع"><option value="">كل العمليات</option>${kinds.map(k => `<option value="${esc(k)}" ${k === kind ? 'selected' : ''}>${esc(ICONS[k] || k)}</option>`).join('')}</select></div>
  ${shown.length ? shown.map(a => { const head = a.date !== day ? `<h3>${esc(a.date === today() ? 'اليوم' : a.date === addDays(today(), -1) ? 'أمس' : fdate(a.date))}</h3>` : ''; day = a.date;
    return `${head}<div class="act-row"><time>${esc(ftime(a.createdAt))}</time><span><b>${esc(a.by || '')}</b> ${esc(a.text)}</span><small>${esc(ICONS[a.action] || a.action)}</small></div>`; }).join('')
    : `<div class="empty small">${I.list}<p>ما في عمليات مسجلة بهالفترة.</p></div>`}
  <p class="muted small" style="margin-top:12px">بيعرض آخر شهرين. الأقدم بينزل بملف التصدير.</p></section>`;
};
H.change.push(t => { if (t.id === 'acWho') { who = t.value; render(); } else if (t.id === 'acKind') { kind = t.value; render(); } });
