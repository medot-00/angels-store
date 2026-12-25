// core.js — shared helpers, constants and the in-memory state.
// Field names here match docs/DATA.md exactly.

export const CFG = Object.assign({
  storeName: 'Angels',
  tagline: "Women's Fashion & Dresses",
  currency: '$',
  supabase: null
}, window.STORE_CONFIG || {});

export const IN_CLAUDE = !!(window.claude && typeof window.claude.use === 'function');

/* ---------- third-party libraries ----------
   All open source, kept in /vendor so the app works offline and needs no outside CDN.
   Versions, sources and licences: vendor/README.md */
const LIB = {
  reader: ['vendor/barcode-detector/ponyfill.js'],          // github.com/Sec-ant/barcode-detector (zxing-cpp)
  barcode: ['vendor/jsbarcode/JsBarcode.all.min.js'],        // github.com/lindell/JsBarcode
  qr: ['vendor/qrcode/qrcode.js'],                            // github.com/kazuhikoarase/qrcode-generator
  pdf: ['vendor/jspdf/jspdf.umd.min.js'],                    // github.com/parallax/jsPDF
  zip: ['vendor/jszip/jszip.min.js'],                        // github.com/Stuk/jszip
  supabase: ['vendor/supabase/supabase.js']                  // github.com/supabase/supabase-js
};
const libPromises = {};
const loadScript = src => new Promise((ok, no) => {
  const s = document.createElement('script');
  s.src = src; s.onload = ok; s.onerror = () => no(new Error('Could not load ' + src));
  document.head.appendChild(s);
});
export const need = k => libPromises[k] || (libPromises[k] = (async () => { for (const s of LIB[k]) await loadScript(s); })()
  .catch(e => { delete libPromises[k]; throw e; }));

/* ---------- small helpers ---------- */
export const $ = (s, r = document) => r.querySelector(s);
export const $$ = (s, r = document) => [...r.querySelectorAll(s)];
export const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const digits = s => String(s ?? '').replace(/[٠-٩]/g, d => '٠١٢٣٤٥٦٧٨٩'.indexOf(d)).replace(/[۰-۹]/g, d => '۰۱۲۳۴۵۶۷۸۹'.indexOf(d));
export const num = v => { const n = parseFloat(digits(v).replace('٫', '.').replace(',', '.')); return Number.isFinite(n) ? n : 0; };
export const int = v => Math.max(0, Math.round(num(v)));
export const r2 = n => Math.round((+n || 0) * 100) / 100;
export const pad = n => String(n).padStart(2, '0');
export const dstr = d => d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
export const today = () => dstr(new Date());
export const addDays = (s, k) => { const [y, m, d] = s.split('-').map(Number); return dstr(new Date(y, m - 1, d + k)); };
export const newId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
export const uniq = a => [...new Set(a)];
export const cleanCode = c => digits(c).trim().replace(/\s+/g, '');
const LOC = 'ar-SY-u-nu-latn';
export const toD = s => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
export const fdate = s => toD(s).toLocaleDateString(LOC, { weekday: 'long', day: 'numeric', month: 'long' });
export const fshort = s => toD(s).toLocaleDateString(LOC, { day: 'numeric', month: 'short' });
export const fweekday = s => toD(s).toLocaleDateString(LOC, { weekday: 'short' });
export const ftime = t => new Date(t).toLocaleTimeString(LOC, { hour: 'numeric', minute: '2-digit' });
export const csv = rows => '﻿' + rows.map(r => r.map(v => '"' + String(v ?? '').replace(/"/g, '""') + '"').join(',')).join('\r\n');

/* ---------- icons (inline SVG) ---------- */
export const I = {
  scan: '<svg viewBox="0 0 24 24"><path d="M4 8V5.5A1.5 1.5 0 0 1 5.5 4H8M16 4h2.5A1.5 1.5 0 0 1 20 5.5V8M20 16v2.5a1.5 1.5 0 0 1-1.5 1.5H16M8 20H5.5A1.5 1.5 0 0 1 4 18.5V16M8 8.5v7M11 8.5v7M13.5 8.5v7M16 8.5v7"/></svg>',
  plus: '<svg viewBox="0 0 24 24"><path d="M12 5v14M5 12h14"/></svg>',
  print: '<svg viewBox="0 0 24 24"><path d="M7 9V4h10v5M7 17H5a1 1 0 0 1-1-1v-6a1 1 0 0 1 1-1h14a1 1 0 0 1 1 1v6a1 1 0 0 1-1 1h-2M7 14h10v6H7z"/></svg>',
  bag: '<svg viewBox="0 0 24 24"><path d="M5 8h14l-1.2 11.2a1 1 0 0 1-1 .8H7.2a1 1 0 0 1-1-.8zM9 8V6.5a3 3 0 0 1 6 0V8"/></svg>',
  hanger: '<svg viewBox="0 0 24 24"><path d="M12 7.2a2.1 2.1 0 1 1 2.1-2.1M12 7.2v1.6L3.3 15.6a1.4 1.4 0 0 0 .9 2.5h15.6a1.4 1.4 0 0 0 .9-2.5L12 8.8"/></svg>',
  edit: '<svg viewBox="0 0 24 24"><path d="M4 20h4L19 9l-4-4L4 16zM13.5 6.5l4 4"/></svg>',
  list: '<svg viewBox="0 0 24 24"><path d="M6 3h12v18l-3-2-3 2-3-2-3 2zM9 8h6M9 12h6"/></svg>',
  coins: '<svg viewBox="0 0 24 24"><ellipse cx="9" cy="7" rx="5" ry="2.5"/><path d="M4 7v4c0 1.4 2.2 2.5 5 2.5s5-1.1 5-2.5V7M10 16.4c.9.6 2.3 1.1 4 1.1 2.8 0 5-1.1 5-2.5v-4c0-1.4-2.2-2.5-5-2.5"/></svg>',
  chart: '<svg viewBox="0 0 24 24"><path d="M4 20V4M4 20h16M8 16v-5M12 16V8M16 16v-3"/></svg>',
  check: '<svg viewBox="0 0 24 24"><path d="M9 4h6v3H9zM7 5.5H5.5v15h13v-15H17M8.5 13l2.5 2.5 4.5-5"/></svg>',
  cog: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="3"/><path d="M12 2.8v2.4M12 18.8v2.4M2.8 12h2.4M18.8 12h2.4M5.5 5.5l1.7 1.7M16.8 16.8l1.7 1.7M5.5 18.5l1.7-1.7M16.8 7.2l1.7-1.7"/></svg>',
  moon: '<svg viewBox="0 0 24 24"><path d="M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5z"/></svg>',
  sun: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="4"/><path d="M12 2.5v2M12 19.5v2M2.5 12h2M19.5 12h2M5.3 5.3l1.4 1.4M17.3 17.3l1.4 1.4M5.3 18.7l1.4-1.4M17.3 6.7l1.4-1.4"/></svg>',
  cam: '<svg viewBox="0 0 24 24"><path d="M4 8h3l1.8-2.5h6.4L17 8h3v11H4z"/><circle cx="12" cy="13.2" r="3.4"/></svg>',
  out: '<svg viewBox="0 0 24 24"><path d="M14 4h5v16h-5M10 8l-4 4 4 4M6 12h10"/></svg>',
  box: '<svg viewBox="0 0 24 24"><path d="M4 8l8-4 8 4v8l-8 4-8-4zM4 8l8 4 8-4M12 12v8"/></svg>'
};

export const PAYMENT_METHODS = [['cash', 'نقدي'], ['card', 'بطاقة'], ['transfer', 'تحويل']];

/* ---------- permissions ----------
   The owner (listed in the database table app_owner) can do everything. Every other account is a "member"
   with its own switches below. They are checked on screen AND by the database (Row Level Security and
   public.commit_ops, see supabase/migrations), so hidden data is never even sent to a phone that may not see it. */
export const PERMS = [
  // what they can see
  ['costs', 'see', 'سعر الشراء والشحن والمصدر والأرباح (شوف وإضافة)'],
  ['allSales', 'see', 'فواتير كل الموظفين (بدونها بيشوف فواتيره بس)'],
  ['reports', 'see', 'التقارير'],
  ['expenses', 'see', 'التكاليف والمصاريف'],
  ['activity', 'see', 'سجل العمليات'],
  // what they can do
  ['discount', 'do', 'كتابة بكم انباعت وخصم للزبون (مفاصلة)'],
  ['prices', 'do', 'تحديد وتغيير سعر القطعة بالمحل'],
  ['returns', 'do', 'مرتجعات'],
  ['void', 'do', 'إلغاء فواتير والموافقة على طلبات الموظفين'],
  ['receive', 'do', 'استلام بضاعة'],
  ['editProducts', 'do', 'إضافة وتعديل القطع (الاسم والمقاسات والألوان)'],
  ['deleteProducts', 'do', 'حذف القطع'],
  ['stocktake', 'do', 'الجرد واعتماده'],
  ['labels', 'do', 'طباعة الباركود'],
  ['rates', 'do', 'تحديث سعر الصرف'],
  ['settings', 'do', 'تعديل إعدادات المحل'],
  ['export', 'do', 'تصدير البيانات والنسخ الاحتياطي']
];
const on = keys => Object.fromEntries(PERMS.map(([k]) => [k, keys.includes(k)]));
export const PRESETS = {
  seller: { name: 'بائع', perms: on(['labels', 'discount']) },
  supervisor: { name: 'مسؤول المحل', perms: on(['allSales', 'discount', 'returns', 'receive', 'editProducts', 'stocktake', 'labels', 'rates']) },
  manager: { name: 'مدير', perms: on(PERMS.map(([k]) => k)) }
};
export const presetOf = perms => Object.keys(PRESETS).find(k => PERMS.every(([p]) => !!(perms || {})[p] === PRESETS[k].perms[p])) || 'custom';
export const payName = k => (PAYMENT_METHODS.find(p => p[0] === k) || ['', k || '—'])[1];

/* ---------- currencies ----------
   Prices and all totals are kept in the shop's base currency (settings.currency, USD by default).
   Exchange rates are "how much of each currency buys 1 US dollar"; they change and are updated from the app.
   Every sale keeps the rates it used, so old invoices never change. */
export const CURRENCIES = {
  USD: { symbol: '$', name: 'دولار', short: 'دولار', inName: 'بالدولار', decimals: 2 },
  SYP: { symbol: 'ل.س', name: 'ليرة سورية', short: 'ليرة', inName: 'بالليرة', decimals: 0 },
  // no longer offered; kept only so invoices saved with riyals still display correctly
  SAR: { symbol: 'ر.س', name: 'ريال سعودي', short: 'ريال', inName: 'بالريال', decimals: 2 }
};
export const CODES = ['USD', 'SYP'];   // the currencies the shop works with
// By Syrian law the customer pays in Syrian pounds only. Prices, costs and reports stay in dollars;
// at the till the dollar amount is shown in pounds at the day's confirmed rate, and the invoice is in pounds.
export const PAY_CODES = ['SYP'];
export const PAY_CUR = 'SYP';
const LEGACY = { '$': 'USD', 'usd': 'USD', 'ل.س': 'SYP', 'syp': 'SYP' };
const toCode = c => (CODES.includes(c) ? c : LEGACY[String(c || '').trim().toLowerCase()] || 'USD');

/* ---------- settings & state ---------- */
export const DEFAULTS = {
  storeName: CFG.storeName, tagline: CFG.tagline, currency: toCode(CFG.currency),
  phone: '', address: '', receiptFooter: 'شكراً لزيارتكم',
  sizes: ['XS', 'S', 'M', 'L', 'XL', 'XXL', 'فري سايز'],
  colors: ['أسود', 'أبيض', 'أحمر', 'خمري', 'زهري', 'بيج', 'كحلي', 'أزرق', 'أخضر', 'ذهبي', 'فضي'],
  categories: ['فساتين سهرة', 'فساتين', 'جينز', 'بلايز', 'تنانير', 'أطقم', 'إكسسوارات'],
  sellers: [], lowStockDefault: 2, labelSize: '40x30', variableCostRules: [],
  defaultPayCurrency: 'SYP', roundSYP: 5, invoicePaper: '80mm'
};

// S mirrors the database: one key per collection, documents keyed by id.
export const S = { settings: {}, rates: {}, members: {}, products: {}, productCosts: {}, sales: {}, stockMoves: {}, expenses: {}, rateHistory: {}, activity: {}, approvals: {} };
// U holds screen state that is never saved to the database.
export const U = { ready: false, route: 'home', cart: [], discount: '', discountType: 'amount', payment: 'cash', seller: '', saleNote: '',
  payCur: '', paid: { USD: '', SYP: '', SAR: '' }, changeCur: '',
  q: '', cat: '', stat: '', sellQuery: '', period: 'month', from: '', to: '', salesDay: '', costMonth: '', count: null };
// ctx holds who is signed in and which storage is active. realMe is set while the owner previews an employee's view.
export const ctx = { me: { email: '', name: 'المدير', role: 'owner', perms: {} }, realMe: null, mode: 'local', sb: null, since: '', live: false };

export const st = () => { const s = Object.assign({}, DEFAULTS, S.settings); s.currency = toCode(s.currency); return s; };
export const isOwner = () => ctx.me.role === 'owner';
/* Staff sign in with a username the owner gives them. Behind the scenes it is the login "name@staff.angels.invalid"
   (".invalid" is reserved, so no mail ever goes there). The owner signs in with his real email.
   Later a real email can be added to a member (data.contactEmail) for email checks or two-step sign-in. */
export const STAFF_DOMAIN = 'staff.angels.invalid';
export const USERNAME_RE = /^[a-z0-9][a-z0-9._-]{2,19}$/;
export const loginEmail = v => { v = String(v || '').trim().toLowerCase(); return v.includes('@') ? v : v + '@' + STAFF_DOMAIN; };
export const loginName = e => { e = String(e || ''); return e.endsWith('@' + STAFF_DOMAIN) ? e.slice(0, -STAFF_DOMAIN.length - 1) : e; };
export const can = p => isOwner() || !!(ctx.me.perms || {})[p];
export const whoAmI = () => ctx.me.email || 'owner';   // stored as createdBy on everything a person writes
export const canSetRate = () => can('rates');

/* ---------- money in three currencies ---------- */
export const baseCur = () => st().currency;
// Current rate: Syrian pounds per 1 USD. 0 means "not set yet".
export const rates = () => ({ USD: 1, SYP: num(S.rates.SYP) });
export const rateReady = (cur, R = rates()) => (R[cur] || 0) > 0;
// Convert an amount between currencies using the given rates (per 1 USD).
export const conv = (amount, from, to, R = rates()) => (from === to ? +amount || 0 : (R[from] && R[to] ? (+amount || 0) / R[from] * R[to] : 0));
// Round to what can really be paid in cash (Syrian pounds to the shop's chosen step).
export const cashRound = (amount, cur) => cur === 'SYP' ? Math.round(amount / (num(st().roundSYP) || 1)) * (num(st().roundSYP) || 1) : r2(amount);
export const fmtCur = (amount, cur) => { const c = CURRENCIES[cur] || CURRENCIES.USD; return (+amount || 0).toLocaleString('en-US', { maximumFractionDigits: c.decimals, minimumFractionDigits: 0 }) + ' ' + c.symbol; };
export const money = n => fmtCur(r2(n), baseCur());
// "≈ 14,160 ل.س · 450 ر.س" — the same base amount in the other currencies, for what is set.
export const altLine = (n, R = rates()) => CODES.filter(c => c !== baseCur() && rateReady(c, R)).map(c => fmtCur(cashRound(conv(n, baseCur(), c, R), c), c)).join(' · ');
export const rateText = (R = rates()) => (R.SYP ? fmtCur(R.SYP, 'SYP') : '');
// A dollar amount as the customer pays it: Syrian pounds at the rate given, rounded to the shop's step.
export const toPay = (n, R = rates()) => cashRound(conv(n, baseCur(), PAY_CUR, R), PAY_CUR);
export const payMoney = (n, R = rates()) => rateReady(PAY_CUR, R) ? fmtCur(toPay(n, R), PAY_CUR) : '—';

/* ---------- products ---------- */
export const P = id => S.products[id];
export const variantsOf = p => Object.entries((p && p.variants) || {}).map(([barcode, v]) => Object.assign({ barcode }, v));
export const totalQty = p => variantsOf(p).reduce((a, v) => a + (+v.qty || 0), 0);
export const totalSold = p => variantsOf(p).reduce((a, v) => a + (+v.sold || 0), 0);
// Costs live in productCosts/{id} (locked away from staff who may not see them), with a history,
// so a sale's profit uses the cost that was true on the day it was sold.
export const unitCost = id => { const c = S.productCosts[id]; return c ? (+c.cost || 0) + (+c.shipping || 0) : 0; };
export function costAt(id, t) {
  const c = S.productCosts[id]; if (!c) return null;
  const h = (c.history || []).filter(x => x.at <= t).sort((a, b) => b.at - a.at)[0] || (c.history || []).slice().sort((a, b) => a.at - b.at)[0];
  return h ? (+h.cost || 0) + (+h.shipping || 0) : (+c.cost || 0) + (+c.shipping || 0);
}
const itemCost = (it, x) => (it.cost != null ? +it.cost : (costAt(it.productId, x.createdAt) || 0));
export const ordered = (arr, ref) => arr.slice().sort((a, b) => {
  const i = ref.indexOf(a), j = ref.indexOf(b);
  return (i < 0 ? 999 : i) - (j < 0 ? 999 : j) || String(a).localeCompare(String(b), 'ar');
});
export const sizesOf = p => ordered(uniq(variantsOf(p).map(v => v.size)), st().sizes);
export const colorsOf = p => ordered(uniq(variantsOf(p).map(v => v.color)), st().colors);
export function findBarcode(code) {
  code = cleanCode(code);
  for (const id in S.products) { const p = S.products[id]; if (p.variants && p.variants[code]) return { id, p, barcode: code, v: p.variants[code] }; }
  return null;
}
// In-store barcodes: 8 digits starting with 2 (the range reserved for shop use), printed as Code 128.
export const genUsed = new Set();
export function newBarcode() {
  const used = new Set(genUsed);
  for (const p of Object.values(S.products)) for (const b in (p.variants || {})) used.add(b);
  let b; do { b = '2' + String(Math.floor(Math.random() * 1e7)).padStart(7, '0'); } while (used.has(b));
  genUsed.add(b); return b;
}

/* ---------- numbers ---------- */
export function saleStats(list) {
  const R = { gross: 0, returns: 0, net: 0, cogs: 0, pcs: 0, count: 0, variable: 0, discount: 0,
    byPay: {}, bySeller: {}, bySize: {}, byColor: {}, byCat: {}, byItem: {}, cash: {}, discBySeller: {}, discCountBySeller: {} };
  const cash = (cur, k, v) => { const c = R.cash[cur] = R.cash[cur] || { in: 0, out: 0 }; c[k] += +v || 0; };
  for (const x of list) {
    if (x.voided) continue;
    // f spreads the invoice discount over its lines; worked out from the lines themselves so a return
    // (whose lines keep the shop price) lands on exactly what was refunded.
    const lines = (x.items || []).reduce((a, i) => a + (+i.price || 0) * (+i.qty || 0), 0);
    const sg = x.type === 'return' ? -1 : 1, f = lines > 0 ? x.total / lines : 1;
    if (sg > 0) {
      R.gross += x.total; R.count++; R.variable += x.variableCost || 0;
      // invoice discount + pieces sold under their shop price (bargaining)
      const off = (x.discount || 0) + (x.items || []).reduce((a, i) => a + (i.listPrice > i.price ? (i.listPrice - i.price) * i.qty : 0), 0);
      R.discount += off;
      if (off > 0.005) { const sl0 = x.seller || '—'; R.discBySeller[sl0] = (R.discBySeller[sl0] || 0) + off; R.discCountBySeller[sl0] = (R.discCountBySeller[sl0] || 0) + 1; }
    } else R.returns += x.total;
    const pm = payName(x.paymentMethod); R.byPay[pm] = (R.byPay[pm] || 0) + sg * x.total;
    // money that really changed hands, per currency
    if (sg > 0) {
      const paid = x.paid && Object.keys(x.paid).length ? x.paid : { [x.currency || baseCur()]: x.total };
      for (const c in paid) cash(c, 'in', paid[c]);
      if (x.change && x.change.amount) cash(x.change.currency, 'out', x.change.amount);
    } else if (x.refund && x.refund.amount) cash(x.refund.currency, 'out', x.refund.amount);
    else cash(x.currency || baseCur(), 'out', x.total);
    const sl = x.seller || '—'; R.bySeller[sl] = (R.bySeller[sl] || 0) + sg * x.total;
    for (const it of x.items || []) {
      const q = sg * it.qty, rev = q * it.price * f, cat = it.category || 'بدون فئة';
      const uc = itemCost(it, x);
      R.pcs += q; R.cogs += q * uc;
      R.bySize[it.size] = (R.bySize[it.size] || 0) + q;
      R.byColor[it.color] = (R.byColor[it.color] || 0) + q;
      R.byCat[cat] = (R.byCat[cat] || 0) + rev;
      const k = it.productId; R.byItem[k] = R.byItem[k] || { name: it.name, qty: 0, revenue: 0, profit: 0 };
      R.byItem[k].qty += q; R.byItem[k].revenue += rev; R.byItem[k].profit += rev - q * uc;
    }
  }
  R.net = R.gross - R.returns; R.profit = R.net - R.cogs;
  return R;
}
export const salesIn = (a, b) => Object.values(S.sales).filter(x => x.date >= a && x.date <= b && (can('allSales') || x.createdBy === whoAmI()));
export function inventoryStats() {
  let pcs = 0, cost = 0, sale = 0, models = 0;
  for (const [id, p] of Object.entries(S.products)) { const q = Math.max(0, totalQty(p)); models++; pcs += q; cost += q * unitCost(id); sale += q * (+p.price || 0); }
  return { pcs, cost, sale, models };
}
// Variable costs charged automatically on every sale (bags, commissions, card fees…).
export function calcVariableCost(items, total, paymentMethod) {
  const pcs = items.reduce((a, i) => a + i.qty, 0); let v = 0;
  for (const r of st().variableCostRules || []) {
    if (r.paymentMethod && r.paymentMethod !== 'all' && r.paymentMethod !== paymentMethod) continue;
    const val = num(r.value);
    v += r.type === 'perPiece' ? val * pcs : r.type === 'perInvoice' ? val : total * val / 100;
  }
  return r2(v);
}
export function bars(obj, fmt, max) {
  const arr = Object.entries(obj).filter(([, v]) => v > 0).sort((a, b) => b[1] - a[1]).slice(0, max || 8);
  if (!arr.length) return '<p class="muted">ما في بيانات بهالفترة</p>';
  const m = arr[0][1];
  return '<div class="bars">' + arr.map(([k, v]) => `<div class="bar"><span class="bl">${esc(k)}</span><span class="bt"><i style="width:${Math.max(3, v / m * 100)}%"></i></span><b>${esc(fmt ? fmt(v) : v)}</b></div>`).join('') + '</div>';
}
