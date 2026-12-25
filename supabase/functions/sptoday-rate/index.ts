// sptoday-rate: gets today's dollar rate (market, new Syrian pound) from sp-today.com for the "جيب السعر" button.
//
// Security:
// - Only a signed-in person with the "rates" permission (or the owner) can call it; checked with their own token
//   through the database function public.has_perm, the same rule as everywhere else.
// - The sp-today API key lives only in the Supabase secret SPTODAY_API_KEY. It is never sent to the browser and
//   never stored in this repository.
// - It only reads a rate and returns it. Saving the rate is a separate step the manager confirms in the app.
import { createClient } from 'npm:@supabase/supabase-js@2';

const ALLOWED_ORIGIN = 'https://mohammed-babo.github.io';
// sp-today API v1 (their docs): GET /overview, key in the X-API-Key header, USD at data.rates[code=USD].cities.damascus.
const API_URL = Deno.env.get('SPTODAY_API_URL') || 'https://api-v2.sp-today.com/api/v1/overview';
const CITY = 'damascus';
const cors = {
  'Access-Control-Allow-Origin': ALLOWED_ORIGIN,
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Vary': 'Origin'
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } });

// The documented layout first: data.rates[] -> { code: 'USD', cities: { damascus: { buy, sell } } }.
function documentedUsd(body: any): { buy?: number; sell?: number } | null {
  const rates = body?.data?.rates;
  if (!Array.isArray(rates)) return null;
  const usd = rates.find((r: any) => String(r?.code || r?.symbol || '').toUpperCase() === 'USD');
  const c = usd?.cities?.[CITY] || (usd?.cities && Object.values(usd.cities)[0]);
  if (!c) return null;
  return { buy: Number(c.buy) || undefined, sell: Number(c.sell) || undefined };
}
// Otherwise look through the reply for the US dollar entry and its buy / sell numbers, whatever the exact layout.
function findUsd(node: unknown): { buy?: number; sell?: number } | null {
  if (Array.isArray(node)) { for (const x of node) { const r = findUsd(x); if (r) return r; } return null; }
  if (node && typeof node === 'object') {
    const o = node as Record<string, unknown>;
    const names = Object.values(o).filter((v) => typeof v === 'string').map((v) => (v as string).toUpperCase());
    const isUsd = names.includes('USD') || 'USD' in o || 'usd' in o;
    const pick = (k: string[]) => { for (const key of Object.keys(o)) if (k.includes(key.toLowerCase())) { const n = Number(o[key]); if (n > 0) return n; } return undefined; };
    if (isUsd && !('USD' in o) && !('usd' in o)) {
      const sell = pick(['sell', 'ask', 'sale', 'selling']), buy = pick(['buy', 'bid', 'buying']);
      if (sell || buy) return { buy, sell };
    }
    for (const k of ['USD', 'usd']) if (k in o) { const r = findUsd({ code: 'USD', ...(o[k] as object) }); if (r) return r; }
    for (const v of Object.values(o)) { const r = findUsd(v); if (r) return r; }
  }
  return null;
}
const toNew = (n?: number) => (n && n > 1000 ? Math.round(n) / 100 : n);   // a reply still in old pounds

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  if (req.method !== 'POST') return json({ error: 'method' }, 405);

  const auth = req.headers.get('Authorization') || '';
  const sb = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_ANON_KEY')!, {
    global: { headers: { Authorization: auth } }, auth: { persistSession: false }
  });
  const { data: allowed, error: permErr } = await sb.rpc('has_perm', { p: 'rates' });
  if (permErr || allowed !== true) return json({ error: 'denied' }, 403);

  const key = Deno.env.get('SPTODAY_API_KEY');
  if (!key) return json({ error: 'not_configured' }, 503);

  try {
    const ctrl = new AbortController(); const t = setTimeout(() => ctrl.abort(), 10000);
    const r = await fetch(API_URL, { headers: { 'X-API-Key': key, Accept: 'application/json' }, signal: ctrl.signal });
    clearTimeout(t);
    // Log only the status and the shape of the reply (never the key), to fix the parsing if sp-today changes it.
    const text = await r.text();
    console.log('sp-today reply', r.status, text.slice(0, 300).replace(/[A-Za-z0-9_-]{32,}/g, '[long]'));
    if (!r.ok) return json({ error: 'source', status: r.status }, 502);
    let body: unknown; try { body = JSON.parse(text); } catch { return json({ error: 'source' }, 502); }
    const usd = documentedUsd(body) || findUsd(body);
    const sell = toNew(usd?.sell), buy = toNew(usd?.buy);
    if (!sell || sell < 20 || sell > 1000) return json({ error: 'no_rate' }, 502);
    return json({ sell, buy: buy ?? null, source: 'الليرة اليوم', link: 'https://sp-today.com/', at: Date.now() });
  } catch (_e) {
    return json({ error: 'source' }, 502);
  }
});
