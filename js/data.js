// data.js — one place that reads and writes data.
// Two backends with the same interface:
//   local : the browser's storage on this device (only for trying the app; no accounts)
//   cloud : Supabase. Every phone reads only what its account may see (Row Level Security in the database),
//           and every write goes through one database function, public.commit_ops, which checks the
//           person's permissions op by op. Nothing a phone sends can skip those checks.
// Every write goes through Data.commit(ops). An op is one of:
//   {op:'set',   col, id, data}         replace a document
//   {op:'merge', col, id, data}         update some fields
//   {op:'del',   col, id}               delete a document
//   {op:'inc',   col, id, f:[[path,by]]} add to numeric fields, e.g. [['variants','20012345','qty'], -1]
// col is 'settings' or 'rates' (single documents) or a collection name from COLLECTIONS.

import { S, ctx, can, whoAmI, today, newId } from './core.js?v=20261225115141';
import { toast, changed } from './ui.js?v=20261225115141';

export const COLLECTIONS = ['products', 'productCosts', 'sales', 'stockMoves', 'expenses', 'rateHistory', 'members', 'activity', 'approvals'];
const SINGLE = { settings: 'config/settings', rates: 'config/rates' };
// collection name in the app -> table name in the database
export const TABLE = { products: 'products', productCosts: 'product_costs', sales: 'sales', stockMoves: 'stock_moves', expenses: 'expenses',
  rateHistory: 'rate_history', members: 'members', activity: 'activity', approvals: 'approvals' };

// One line in the activity log ("who did what, when"). Add it to the same commit as the change itself.
export const logOp = (action, text, ref) => ({ op: 'set', col: 'activity', id: newId(),
  data: { date: today(), createdAt: Date.now(), createdBy: whoAmI(), by: ctx.me.name, action, text, ref: ref || '' } });
const LS_KEY = 'angels-store-v1';

function deepMerge(a, b) {
  for (const k in b) {
    if (b[k] && typeof b[k] === 'object' && !Array.isArray(b[k]) && a[k] && typeof a[k] === 'object') deepMerge(a[k], b[k]);
    else a[k] = b[k];
  }
  return a;
}
const clone = o => JSON.parse(JSON.stringify(o));

// Apply an op to the copy in memory (used by both backends, so the screen updates at once).
function applyLocal(o) {
  if (SINGLE[o.col]) { S[o.col] = o.op === 'set' ? clone(o.data) : deepMerge(clone(S[o.col] || {}), clone(o.data)); return; }
  const c = S[o.col]; if (!c) return;
  if (o.op === 'set') c[o.id] = clone(o.data);
  else if (o.op === 'merge') c[o.id] = deepMerge(c[o.id] || {}, clone(o.data));
  else if (o.op === 'del') delete c[o.id];
  else if (o.op === 'inc') {
    const d = c[o.id]; if (!d) return;
    for (const [path, by] of o.f) {
      let t = d; for (let i = 0; i < path.length - 1; i++) t = t[path[i]] = t[path[i]] || {};
      const k = path[path.length - 1]; t[k] = (+t[k] || 0) + by;
    }
  }
}

// What the database answers when it refuses something, in words the shop understands.
export function dbError(e) {
  const m = String((e && (e.message || e.details)) || e || '');
  if (/discount above cap/i.test(m)) return 'الخصم أكبر من المسموح. ابعت طلب للمدير.';
  if (/return needs an original invoice/i.test(m)) return 'المرتجع لازم يكون على فاتورة أصلية مو ملغاية.';
  if (/more than was sold/i.test(m)) return 'الكمية أكتر من اللي انباع بهالفاتورة.';
  if (/bad_total|bad_sale|bad_return/i.test(m)) return 'أرقام الفاتورة مو مزبوطة. جرّب كمان مرة.';
  if (/not_member/i.test(m)) return 'حسابك موقوف أو مو مضاف للمحل.';
  if (/denied|42501|row-level/i.test(m)) return 'ما عندك صلاحية لهالعملية';
  if (/Failed to fetch|NetworkError|network/i.test(m)) return 'ما في إنترنت. جرّب كمان مرة.';
  return 'تعذّر الحفظ: ' + m;
}

const rowsToMap = rows => Object.fromEntries((rows || []).map(r => [r.id, r.data]));

export const Data = {
  loadLocal() {
    try {
      const j = JSON.parse(localStorage.getItem(LS_KEY) || 'null');
      if (j) for (const k of [...Object.keys(SINGLE), ...COLLECTIONS]) if (j[k]) S[k] = j[k];
      // older local data kept cost, shipping and supplier on the product itself: move them to productCosts
      for (const [id, p] of Object.entries(S.products)) {
        if ('cost' in p || 'shipping' in p || 'supplier' in p) {
          S.productCosts[id] = Object.assign({ cost: +p.cost || 0, shipping: +p.shipping || 0, supplier: p.supplier || '', history: [{ at: p.createdAt || 0, cost: +p.cost || 0, shipping: +p.shipping || 0 }] }, S.productCosts[id] || {});
          delete p.cost; delete p.shipping; delete p.supplier;
        }
      }
    } catch (e) { /* first run */ }
  },
  saveLocal() {
    clearTimeout(this.t);
    this.t = setTimeout(() => {
      try { localStorage.setItem(LS_KEY, JSON.stringify(S)); } catch (e) { toast('مساحة التخزين على الجهاز ممتلئة'); }
    }, 150);
  },
  // Returns a promise that resolves to true when the database accepted every op.
  commit(ops) {
    for (const o of ops) applyLocal(o);
    if (ctx.mode === 'local') { this.saveLocal(); changed(); return Promise.resolve(true); }
    changed();
    const chunks = [];
    for (let i = 0; i < ops.length; i += 500) chunks.push(ops.slice(i, i + 500));
    return chunks.reduce((p, part) => p.then(ok => ok && ctx.sb.rpc('commit_ops', { ops: part }).then(({ error }) => {
      if (!error) return true;
      console.error(error); toast(dbError(error));
      Data.reload();   // put the screen back to what the database really holds
      return false;
    })), Promise.resolve(true)).catch(e => { toast(dbError(e)); Data.reload(); return false; });
  },
  // Fetch everything this account may see for the live window again.
  async reload() { if (ctx.mode === 'cloud' && ctx.loadAll) await ctx.loadAll(); changed(); },

  // One collection from the database, as { id: data }. filters: [['date','gte','2026-12-01'], ...]
  async fetch(col, filters) {
    let q = ctx.sb.from(TABLE[col]).select('id,data');
    for (const [c, op, v] of filters || []) q = q[op](c, v);
    const all = {}; let from = 0;
    for (;;) {   // page through big tables, 1000 rows at a time
      const { data, error } = await q.range(from, from + 999);
      if (error) throw error;
      Object.assign(all, rowsToMap(data));
      if (!data || data.length < 1000) break;
      from += 1000;
    }
    return all;
  },
  // Documents of a collection with date between from and to (YYYY-MM-DD).
  // Recent ones are already in memory; older ones are fetched from the server.
  async range(col, from, to) {
    const mine = col === 'sales' && !can('allSales');
    const pick = m => Object.entries(m).filter(([, x]) => x.date >= from && x.date <= to && (!mine || x.createdBy === whoAmI())).map(([id, x]) => Object.assign({ id }, x));
    if (ctx.mode === 'local' || from >= ctx.since) return pick(S[col]);
    try { return pick(await this.fetch(col, [['date', 'gte', from], ['date', 'lte', to]])); }
    catch (e) { toast('تعذّر جلب البيانات القديمة'); return []; }
  },
  // Every document of every collection this account may read — for backups and exports.
  async all() {
    const out = { settings: S.settings, rates: S.rates };
    for (const c of COLLECTIONS) {
      if (c === 'members' || c === 'activity' || c === 'approvals') { if (ctx.me.role !== 'owner') continue; }
      if (ctx.mode === 'cloud') {
        try { out[c] = await this.fetch(c); } catch (e) { out[c] = S[c]; }
      } else out[c] = S[c];
    }
    return out;
  }
};
