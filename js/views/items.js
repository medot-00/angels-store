// views/items.js — the pieces: list, piece card (sizes × colours), add/edit form, receiving stock.

import { $, $$, I, S, U, ctx, esc, num, int, r2, today, newId, uniq, digits, fshort, ftime, dstr, st, can, whoAmI, money, P, variantsOf, totalQty, totalSold, unitCost, ordered, sizesOf, colorsOf, findBarcode, newBarcode, genUsed, inventoryStats, altLine, CODES, CURRENCIES, baseCur, rates, rateReady, conv, cashRound, fmtCur } from '../core.js?v=20261225132336';
import { ROUTES, ACT, H, SHEET, openSheet, closeSheet, refreshSheet, toast, ask, render } from '../ui.js?v=20261225132336';
import { Data, logOp } from '../data.js?v=20261225132336';
import { openLabels } from '../labels.js?v=20261225132336';
import { openScanner } from '../scanner.js?v=20261225132336';
import { openSold, undoQuick } from './sell.js?v=20261225132336';
// Shown next to every price typed in: the day's rate the lira figure uses.
const rateNote = () => rateReady('SYP') ? ` · على سعر اليوم ${fmtCur(rates().SYP, 'SYP')}` : ' · سعر الدولار مو محدد اليوم';

/* ---------- list ---------- */
function filtered() {
  const q = digits(U.q).trim().toLowerCase();
  return Object.entries(S.products).filter(([id, p]) => {
    if (U.cat && p.category !== U.cat) return false;
    const t = totalQty(p);
    if (U.stat === 'low' && !(t > 0 && t <= (+p.minQty || 0))) return false;
    if (U.stat === 'out' && t > 0) return false;
    if (U.stat === 'new' && p.labelsPrinted) return false;
    if (!q) return true;
    const sup = can('costs') && S.productCosts[id] ? S.productCosts[id].supplier || '' : '';
    return (p.name + ' ' + (p.category || '') + ' ' + sup + ' ' + Object.keys(p.variants || {}).join(' ')).toLowerCase().includes(q);
  }).sort((a, b) => (b[1].updatedAt || 0) - (a[1].updatedAt || 0));
}
function cards(list) {
  if (!Object.keys(S.products).length) return `<div class="empty">${I.hanger}<b>ما في قطع مسجلة لسا</b><p>اضغط "قطعة جديدة" وسجّل أول موديل.</p></div>`;
  if (!list.length) return '<p class="muted">ما في نتائج.</p>';
  return list.map(([id, p]) => {
    const q = totalQty(p);
    const sz = sizesOf(p).map(s => { const t = variantsOf(p).filter(v => v.size === s).reduce((a, v) => a + (+v.qty || 0), 0); return `<span class="sz ${t <= 0 ? 'z' : ''}">${esc(s)}<i>${t}</i></span>`; }).join('');
    const b = q <= 0 ? '<span class="badge b-bad">نفدت</span>' : q <= (+p.minQty || 0) ? '<span class="badge b-warn">قربت تخلص</span>' : '';
    return `<button class="card item" data-act="openProd" data-id="${esc(id)}">
      <div class="row between"><b class="nm">${esc(p.name)}</b><span class="price">${money(p.price)}</span></div>
      <div class="meta">${esc(p.category || '')}${p.category ? ' · ' : ''}${colorsOf(p).map(esc).join('، ')}${p.labelsPrinted ? '' : ' · <span class="badge b-warn">بدون ملصق</span>'}</div>
      <div class="row between"><div class="szs">${sz}</div><span class="q">${q} قطعة ${b}</span></div></button>`;
  }).join('');
}
ROUTES.items = () => {
  const s = st(), inv = inventoryStats();
  return `<section class="band"><div class="sec-h"><h1>القطع</h1><div class="row wrap">${can('labels') ? `<button class="btn ghost" data-act="labelsPick">${I.print}طباعة باركود</button>` : ''}${can('editProducts') ? `<button class="btn" data-act="newProd">${I.plus}قطعة جديدة</button>` : ''}</div></div>
  <div class="stats"><div><span>موديلات</span><b>${inv.models}</b></div><div><span>قطع بالمحل</span><b>${inv.pcs}</b></div><div><span>قيمتها بسعر البيع</span><b>${money(inv.sale)}</b></div>${can('costs') ? `<div><span>قيمتها بالتكلفة</span><b>${money(inv.cost)}</b></div>` : ''}</div>
  <div class="filters"><div class="grid2"><input id="qItems" type="search" placeholder="ابحث بالاسم أو رقم الباركود" value="${esc(U.q)}" autocomplete="off">
  <select id="fCat" aria-label="الفئة"><option value="">كل الفئات</option>${s.categories.map(c => `<option ${U.cat === c ? 'selected' : ''}>${esc(c)}</option>`).join('')}</select></div>
  <div class="chips">${[['', 'الكل'], ['low', 'قربت تخلص'], ['out', 'نفدت'], ['new', 'بدون ملصق']].map(([k, l]) => `<button class="chip ${U.stat === k ? 'on' : ''}" data-act="fStat" data-k="${k}">${l}</button>`).join('')}</div></div>
  <div id="itemList" class="cards">${cards(filtered())}</div></section>`;
};

/* ---------- piece card ---------- */
export function matrix(id, p, o = {}) {
  const sz = sizesOf(p), cl = colorsOf(p), vs = variantsOf(p);
  return `<div class="mxw"><table class="mx"><thead><tr><th></th>${sz.map(s => `<th>${esc(s)}</th>`).join('')}</tr></thead><tbody>${cl.map(c => `<tr><th>${esc(c)}</th>${sz.map(s => {
    const v = vs.find(x => x.size === s && x.color === c); if (!v) return '<td class="na">—</td>';
    const q = +v.qty || 0;
    return `<td><button class="cell ${q <= 0 ? 'z' : q <= (+p.minQty || 0) ? 'lo' : ''} ${v.barcode === o.hit ? 'hit' : ''} ${v.barcode === o.sel ? 'sel' : ''}" data-act="${o.act || 'cell'}" data-id="${esc(id)}" data-b="${esc(v.barcode)}" aria-label="${esc(s + ' ' + c + ' متوفر ' + q)}"><b>${q}</b>${o.sold ? `<small>مباع ${v.sold || 0}</small>` : ''}</button></td>`;
  }).join('')}</tr>`).join('')}</tbody></table></div>`;
}
const MOVE_NAMES = { opening: 'رصيد أول', receive: 'استلام', adjust: 'تعديل', stocktake: 'جرد' };
function history(id) {
  const ev = [];
  for (const x of Object.values(S.sales)) for (const it of x.items || []) if (it.productId === id)
    ev.push([x.createdAt, `${x.type === 'return' ? 'مرتجع' : x.voided ? 'فاتورة ملغاة' : 'بيع'} ${it.size} · ${it.color}`, (x.type === 'return' ? '+' : '−') + it.qty]);
  for (const m of Object.values(S.stockMoves)) for (const l of m.lines || []) if (l.productId === id)
    ev.push([m.createdAt, `${MOVE_NAMES[m.type] || m.type} ${l.size} · ${l.color}`, (l.change > 0 ? '+' : '') + l.change]);
  ev.sort((a, b) => b[0] - a[0]);
  if (!ev.length) return '';
  return `<h3>آخر الحركات</h3><div class="hist">${ev.slice(0, 10).map(([t, l, q]) => `<div><span>${esc(l)}<br><small class="muted">${esc(fshort(dstr(new Date(t))))} · ${esc(ftime(t))}</small></span><b class="mono">${esc(q)}</b></div>`).join('')}</div>`;
}
function pieceHtml() {
  const sh = SHEET, id = sh.id, p = P(id); if (!p) return '<p>هالقطعة انحذفت.</p>';
  const hit = sh.hit && p.variants[sh.hit] ? sh.hit : null, sel = sh.sel || hit, v = sel && p.variants[sel];
  const pc = can('costs') ? S.productCosts[id] : null;
  return `<div class="ph"><div><p class="muted" style="margin:0">${esc(p.category || '')}${pc && pc.supplier ? ' · ' + esc(pc.supplier) : ''}</p><h2>${esc(p.name)}</h2></div>
    <div class="pp"><b>${money(p.price)}</b>${altLine(+p.price || 0) ? `<small>${esc(altLine(+p.price || 0))}</small>` : ''}${can('costs') ? `<small>التكلفة ${money(unitCost(id))} · الربح ${money((+p.price || 0) - unitCost(id))}</small>` : ''}</div></div>
  ${sh.flash ? `<div class="flash"><span>${esc(sh.flash)}</span>${sh.undo ? `<button class="btn ghost" data-act="undoQuick" data-id="${esc(sh.undo)}">تراجع</button>` : ''}</div>` : ''}
  ${hit ? `<div class="hitbox">${I.scan}<div><small>القطعة اللي مسحتها</small><b>${esc(p.variants[hit].size)} · ${esc(p.variants[hit].color)}</b></div><b class="hq">${+p.variants[hit].qty || 0}<small>متوفر</small></b></div>` : ''}
  <div class="row between wrap" style="margin-top:14px"><h3 style="margin:0">المتوفر حسب المقاس واللون</h3><span class="muted">متوفر ${totalQty(p)} · مباع ${totalSold(p)}</span></div>
  ${matrix(id, p, { sel, hit, sold: true })}
  <p class="muted small">اضغط على أي خانة لتشوف الباركود تبعها أو تبيعها.</p>
  ${v ? `<div class="selbox"><div><b>${esc(v.size)} · ${esc(v.color)}</b><span class="mono">${esc(sel)}</span><small class="muted">متوفر ${+v.qty || 0} · مباع ${v.sold || 0}</small></div>
    <div class="row wrap"><button class="btn" data-act="quickSold" data-id="${esc(id)}" data-b="${esc(sel)}">${I.check}انباعت</button><button class="btn ghost" data-act="addCart" data-id="${esc(id)}" data-b="${esc(sel)}">${I.bag}أضف للفاتورة</button>${can('labels') ? `<button class="btn ghost" data-act="labelOne" data-id="${esc(id)}" data-b="${esc(sel)}">${I.print}ملصق</button>` : ''}</div></div>` : ''}
  <div class="acts">${can('receive') ? `<button class="btn ghost" data-act="receive" data-id="${esc(id)}">${I.plus}استلام كمية</button>` : ''}${can('labels') ? `<button class="btn ghost" data-act="labelsProd" data-id="${esc(id)}">${I.print}طباعة باركود</button>` : ''}${can('prices') ? `<button class="btn ghost" data-act="priceEdit" data-id="${esc(id)}">${I.coins}تغيير السعر</button>` : ''}${can('editProducts') ? `<button class="btn ghost" data-act="editProd" data-id="${esc(id)}">${I.edit}تعديل</button>` : ''}${can('deleteProducts') ? `<button class="btn ghost danger" data-act="delProd" data-id="${esc(id)}">حذف</button>` : ''}</div>
  ${p.note ? `<p class="muted" style="margin-top:12px">${esc(p.note)}</p>` : ''}
  ${history(id)}`;
}
export function openProduct(id, hit, flash) { openSheet('', 'piece', { id, hit, flash, refresh: pieceHtml }); }

/* ---------- add / edit form ---------- */
let F = null;
export function openProductForm(id, presetBarcode) {
  const src = id ? P(id) : null;
  const p = src ? JSON.parse(JSON.stringify(src)) : { name: '', category: '', price: '', minQty: st().lowStockDefault, note: '', variants: {} };
  const pc = id && can('costs') ? S.productCosts[id] || {} : {};
  p.cost = pc.cost ?? ''; p.shipping = pc.shipping ?? ''; p.supplier = pc.supplier || '';
  F = { id, p, sizes: src ? sizesOf(src) : [], colors: src ? colorsOf(src) : [], qty: {}, qty0: {}, code: {}, typed: {}, preset: presetBarcode || '', presetUsed: false };
  for (const v of variantsOf(p)) { const k = v.size + '|' + v.color; F.qty[k] = +v.qty || 0; F.qty0[k] = +v.qty || 0; F.code[k] = v.barcode; }
  openSheet(formHtml(), 'form'); marginHint();
}
const chipSet = (kind, all, on) => all.map(v => `<button type="button" class="chip ${on.includes(v) ? 'on' : ''}" data-act="tog" data-k="${kind}" data-v="${esc(v)}">${esc(v)}</button>`).join('');
const keysOf = () => { const k = []; for (const c of F.colors) for (const s of F.sizes) k.push(s + '|' + c); return k; };
function formMatrix() {
  if (!F.sizes.length || !F.colors.length) return '<p class="muted">اختار المقاسات والألوان فوق، بتطلعلك خانات الكمية هون.</p>';
  return `<div class="mxw"><table class="mx"><thead><tr><th></th>${F.sizes.map(s => `<th>${esc(s)}</th>`).join('')}</tr></thead><tbody>${F.colors.map(c => `<tr><th>${esc(c)}</th>${F.sizes.map(s => { const k = s + '|' + c; return `<td><input class="mq" data-k="${esc(k)}" inputmode="numeric" value="${esc(F.qty[k] ?? '')}" placeholder="0" aria-label="${esc(s + ' ' + c)}"></td>`; }).join('')}</tr>`).join('')}</tbody></table></div>`;
}
function formCodes() {
  const keys = keysOf(); if (!keys.length) return '<p class="muted">بعد ما تختار المقاسات والألوان.</p>';
  if (F.preset && !F.presetUsed) { F.typed[keys[0]] = F.preset; F.presetUsed = true; }
  return '<p class="muted small">اتركها فاضية والسستم بيولّد باركود لحاله. إذا القطعة عليها باركود من المعمل، امسحه أو اكتبه.</p>' + keys.map(k => {
    const [s, c] = k.split('|');
    return `<div class="bcr"><span>${esc(s)} · ${esc(c)}</span><input class="mb mono" data-k="${esc(k)}" inputmode="numeric" value="${esc(F.typed[k] ?? F.code[k] ?? '')}" placeholder="تلقائي"><button type="button" class="ico" data-act="scanField" data-k="${esc(k)}" aria-label="امسح الباركود">${I.scan}</button></div>`;
  }).join('');
}
function formHtml() {
  const p = F.p, s = st(), mg = can('costs');
  return `<h2>${F.id ? 'تعديل القطعة' : 'قطعة جديدة'}</h2><div class="form">
  <label>اسم القطعة / الموديل<input id="pf_name" value="${esc(p.name)}" placeholder="مثال: فستان سهرة ستان طويل"></label>
  <div class="${mg ? 'grid2' : ''}"><label>الفئة<input id="pf_category" list="dlCats" value="${esc(p.category)}" placeholder="اختار أو اكتب"></label>${mg ? `<label>المصدر / المورّد<input id="pf_supplier" value="${esc(p.supplier)}" placeholder="مثال: معمل غوانزو"></label>` : ''}</div>
  <datalist id="dlCats">${s.categories.map(c => `<option value="${esc(c)}">`).join('')}</datalist>
  <div class="grid3">${can('prices') ? `<label>سعر البيع<div class="curin"><input id="pf_price" inputmode="decimal" value="${esc(p.price)}"><select id="pf_priceCur" style="width:auto" aria-label="عملة السعر">${CODES.map(c => `<option value="${c}" ${c === (F.priceCur || baseCur()) ? 'selected' : ''}>${CURRENCIES[c].symbol}</option>`).join('')}</select></div><small id="pf_priceEq" class="muted"></small></label>`
    : `<label>سعر البيع<input value="${num(p.price) ? esc(money(p.price)) : 'بيحطه المدير'}" readonly><small class="muted">السعر بتحطه الإدارة بس</small></label>`}
  ${mg ? `<label>سعر الشراء للقطعة<input id="pf_cost" inputmode="decimal" value="${esc(p.cost)}"></label><label>شحن وجمارك للقطعة<input id="pf_shipping" inputmode="decimal" value="${esc(p.shipping)}"></label>` : ''}</div>
  ${mg ? `<p id="pf_margin" class="muted small" style="margin:-4px 0 0"></p>
  <details class="help"><summary>احسب الشحن للقطعة من فاتورة الشحنة</summary><div class="grid3"><label>تكلفة الشحن والجمارك كاملة<input id="pf_shipTotal" inputmode="decimal"></label><label>عدد قطع الشحنة<input id="pf_shipPieces" inputmode="numeric"></label><button type="button" class="btn ghost" data-act="shipCalc">احسب</button></div></details>` : ''}
  <label>نبّهني لما يقل المتوفر عن<input id="pf_minQty" inputmode="numeric" value="${esc(p.minQty)}"></label>
  <div><h3>المقاسات</h3><div class="chips" id="pf_sizes">${chipSet('size', uniq([...s.sizes, ...F.sizes]), F.sizes)}</div><div class="addrow" style="margin-top:8px"><input id="pf_newSize" placeholder="مقاس مو موجود؟ اكتبه هون (مثلاً 38)"><button type="button" class="btn ghost" data-act="addSize">إضافة</button></div></div>
  <div><h3>الألوان</h3><div class="chips" id="pf_colors">${chipSet('color', uniq([...s.colors, ...F.colors]), F.colors)}</div><div class="addrow" style="margin-top:8px"><input id="pf_newColor" placeholder="لون مو موجود؟ اكتبه هون"><button type="button" class="btn ghost" data-act="addColor">إضافة</button></div></div>
  <div><h3>الكمية لكل مقاس ولون</h3><div id="pf_matrix">${formMatrix()}</div></div>
  <details class="help" id="pf_codesBox" ${F.preset ? 'open' : ''}><summary>الباركود</summary><div id="pf_codes">${formCodes()}</div></details>
  <label>ملاحظات<textarea id="pf_note" rows="2">${esc(p.note)}</textarea></label>
  <div class="acts sticky"><button class="btn big" data-act="saveProd">حفظ القطعة</button></div></div>`;
}
function readForm() {
  if (!F) return;
  $$('.mq').forEach(i => { F.qty[i.dataset.k] = i.value === '' ? '' : num(i.value); });
  $$('.mb').forEach(i => { F.typed[i.dataset.k] = digits(i.value).trim(); });
  for (const k of ['name', 'category', 'supplier', 'price', 'cost', 'shipping', 'minQty', 'note']) { const el = $('#pf_' + k); if (el) F.p[k] = el.value; }
  const pc = $('#pf_priceCur'); if (pc) F.priceCur = pc.value;
}
function rebuildForm() {
  readForm();
  $('#pf_sizes').innerHTML = chipSet('size', uniq([...st().sizes, ...F.sizes]), F.sizes);
  $('#pf_colors').innerHTML = chipSet('color', uniq([...st().colors, ...F.colors]), F.colors);
  $('#pf_matrix').innerHTML = formMatrix(); $('#pf_codes').innerHTML = formCodes();
}
// The price may be typed in pounds; it is always saved in the base currency (dollars).
const formPrice = () => { if (!$('#pf_price')) return num(F.p.price); const v = num($('#pf_price').value), c = $('#pf_priceCur') ? $('#pf_priceCur').value : baseCur(); return c === baseCur() ? v : r2(conv(v, c, baseCur())); };
function marginHint() {
  const eq = $('#pf_priceEq');
  if (eq && $('#pf_priceCur')) { const c = $('#pf_priceCur').value, v = num($('#pf_price').value); eq.textContent = !v ? '' : c !== baseCur() ? (rateReady(c) ? '= ' + money(formPrice()) + ' (بينحفظ بالدولار)' : 'حط سعر الدولار أول') : (altLine(v) ? '= ' + altLine(v) + rateNote() : ''); }
  const m = $('#pf_margin'); if (!m) return;
  const pr = formPrice(), c = num($('#pf_cost').value) + num($('#pf_shipping').value);
  m.textContent = pr && c ? `تكلفة القطعة ${money(c)} · ربحك ${money(pr - c)} (${Math.round((pr - c) / pr * 100)}% من سعر البيع)` : '';
}
async function saveProduct() {
  readForm(); const s = st(), mg = can('costs');
  const name = F.p.name.trim(); if (!name) { toast('اكتب اسم القطعة'); $('#pf_name').focus(); return; }
  if ((F.priceCur || baseCur()) !== baseCur() && !rateReady(F.priceCur)) { toast('حط سعر الدولار أول، أو اكتب السعر بالدولار'); return; }
  // only management sets the shop price; anyone else keeps the current one (a new piece waits for its price)
  const priceBase = !can('prices') ? (F.id && P(F.id) ? +P(F.id).price || 0 : 0)
    : (F.priceCur || baseCur()) === baseCur() ? num(F.p.price) : r2(conv(num(F.p.price), F.priceCur, baseCur()));
  if (!F.sizes.length || !F.colors.length) { toast('اختار مقاس واحد ولون واحد عالأقل'); return; }
  const cur = F.id ? P(F.id) : null, id = F.id || newId(), keys = keysOf();
  if (cur) {
    const lost = variantsOf(cur).filter(v => !keys.includes(v.size + '|' + v.color) && (+v.qty || 0) > 0);
    if (lost.length && !(await ask(`في ${lost.reduce((a, v) => a + (+v.qty || 0), 0)} قطعة بالمقاسات/الألوان اللي شلتها. رح تنشال من المخزون. متأكد؟`, 'نعم، احفظ', true))) return;
  }
  const seen = new Set(), variants = {}, lines = [];
  for (const k of keys) {
    const [size, color] = k.split('|');
    const barcode = (F.typed[k] || '').replace(/\s+/g, '') || F.code[k] || newBarcode();
    if (seen.has(barcode)) { toast('الباركود ' + barcode + ' مكرر بنفس القطعة'); return; }
    seen.add(barcode);
    const other = findBarcode(barcode); if (other && other.id !== id) { toast('الباركود ' + barcode + ' مستخدم لقطعة تانية: ' + other.p.name); return; }
    const old = cur && (cur.variants[F.code[k]] || cur.variants[barcode]);
    const want = int(F.qty[k]), change = want - (F.qty0[k] || 0);
    // When editing, apply the change to the latest quantity (a sale may have happened meanwhile).
    const qty = cur ? (old ? +old.qty || 0 : 0) + change : want;
    variants[barcode] = { size, color, qty, sold: old ? +old.sold || 0 : 0 };
    if (change) lines.push({ productId: id, barcode, name, size, color, change });
  }
  const data = {
    name, category: F.p.category.trim(), price: priceBase, minQty: int(F.p.minQty), note: (F.p.note || '').trim(), variants,
    // labels show the price, so a new price (or new sizes/colours) means new labels
    labelsPrinted: cur ? (cur.labelsPrinted || false) && +cur.price === priceBase && !Object.keys(variants).some(b => !cur.variants[b]) : false,
    createdAt: cur ? cur.createdAt || Date.now() : Date.now(), updatedAt: Date.now()
  };
  const ops = [{ op: 'set', col: 'products', id, data }];
  // costs go to their own locked record, with a history so old sales keep their real cost
  if (mg) {
    const old = S.productCosts[id] || {}, cost = num(F.p.cost), shipping = num(F.p.shipping), now = Date.now();
    const history = (old.history || []).slice(-49);
    if (!history.length || cost !== +old.cost || shipping !== +old.shipping) history.push({ at: now, cost, shipping });
    ops.push({ op: 'set', col: 'productCosts', id, data: { cost, shipping, supplier: (F.p.supplier || '').trim(), history, updatedAt: now } });
  }
  if (lines.length) ops.push({ op: 'set', col: 'stockMoves', id: newId(), data: { date: today(), createdAt: Date.now(), type: cur ? 'adjust' : 'opening', reason: cur ? 'تعديل يدوي' : 'رصيد أول', by: ctx.me.name, createdBy: whoAmI(), lines } });
  const ns = F.sizes.filter(x => !s.sizes.includes(x)), nc = F.colors.filter(x => !s.colors.includes(x)), ncat = data.category && !s.categories.includes(data.category) ? [data.category] : [];
  if ((ns.length || nc.length || ncat.length) && can('settings')) ops.push({ op: 'merge', col: 'settings', data: { sizes: [...s.sizes, ...ns], colors: [...s.colors, ...nc], categories: [...s.categories, ...ncat] } });
  // activity log
  const total = Object.values(variants).reduce((a, v) => a + v.qty, 0);
  if (!cur) ops.push(logOp('product', `سجّل قطعة جديدة: ${name} (${total} قطعة، ${data.price ? money(data.price) : 'بدون سعر لسا'})`, id));
  else if (+cur.price !== data.price) ops.push(logOp('product', `غيّر سعر ${name} من ${money(cur.price)} لـ ${money(data.price)}`, id));
  else {
    const ch = [];
    if (+cur.price !== data.price) ch.push(`السعر من ${money(cur.price)} لـ ${money(data.price)}`);
    if (cur.name !== name) ch.push(`الاسم من "${cur.name}"`);
    const dq = lines.reduce((a, l) => a + l.change, 0); if (lines.length) ch.push(`الكمية ${dq > 0 ? '+' : ''}${dq}`);
    const removed = Object.keys(cur.variants || {}).filter(b => !variants[b]).length; if (removed) ch.push(`شال ${removed} مقاس/لون`);
    if (ch.length) ops.push(logOp(lines.length && !ch.some(c => c.startsWith('السعر')) ? 'stock' : 'product', `عدّل ${name}: ${ch.join('، ')}`, id));
  }
  Data.commit(ops); F = null; genUsed.clear();
  openProduct(id, null, cur ? 'انحفظت التعديلات' : 'انحفظت القطعة. اطبع ملصقات الباركود والصقها على القطع.');
}

/* ---------- change the shop price ---------- */
let PR = null;   // { id, cur }
function priceHtml() {
  const p = P(PR.id);
  return `<h2>تغيير سعر القطعة</h2><p class="muted">${esc(p.name)} · السعر الحالي ${money(p.price)}${altLine(+p.price || 0) ? ' (' + esc(altLine(+p.price || 0)) + ')' : ''}</p>
  <div class="sublabel">بدك تكتب السعر بـ</div>
  <div class="chips">${CODES.map(c => `<button class="chip ${PR.cur === c ? 'on' : ''}" data-act="priceCur" data-k="${c}" ${rateReady(c) ? '' : 'disabled'}>${CURRENCIES[c].short}</button>`).join('')}</div>
  <label>السعر الجديد<div class="curin"><input id="np_amt" inputmode="decimal" value="${r2(+p.price || 0)}"><span id="np_sym">${CURRENCIES[PR.cur].symbol}</span></div></label>
  <p id="np_eq" class="muted"></p>
  <p class="muted small">السعر بينحفظ بالدولار. إذا كتبته بالليرة، بيتحوّل على سعر اليوم.</p>
  <div class="acts"><button class="btn big" data-act="priceSave">حفظ السعر</button></div>`;
}
function priceEq() {
  const el = $('#np_eq'); if (!el) return; const amt = num($('#np_amt').value);
  el.textContent = !amt ? '' : PR.cur !== baseCur() ? '= ' + money(conv(amt, PR.cur, baseCur())) : (altLine(amt) ? '= ' + altLine(amt) + rateNote() : '');
}

/* ---------- receive stock ---------- */
function receiveHtml() {
  const id = SHEET.id, p = P(id); if (!p) return ''; const sz = sizesOf(p), cl = colorsOf(p), vs = variantsOf(p);
  return `<h2>استلام كمية</h2><p class="muted">${esc(p.name)} — اكتب عدد القطع الجديدة لكل مقاس ولون.</p>
  <div class="mxw"><table class="mx"><thead><tr><th></th>${sz.map(s => `<th>${esc(s)}</th>`).join('')}</tr></thead><tbody>${cl.map(c => `<tr><th>${esc(c)}</th>${sz.map(s => { const v = vs.find(x => x.size === s && x.color === c); return v ? `<td><input class="rq" data-b="${esc(v.barcode)}" inputmode="numeric" placeholder="0" aria-label="${esc(s + ' ' + c)}"></td>` : '<td class="na">—</td>'; }).join('')}</tr>`).join('')}</tbody></table></div>
  ${can('costs') ? `<div class="grid2" style="margin-top:12px"><label>سعر الشراء للقطعة<input id="rc_cost" inputmode="decimal" value="${esc((S.productCosts[id] || {}).cost ?? '')}"></label><label>شحن وجمارك للقطعة<input id="rc_shipping" inputmode="decimal" value="${esc((S.productCosts[id] || {}).shipping ?? '')}"></label></div><p class="muted small">إذا تغيّر السعر، السستم بيحسب متوسط التكلفة بين القديم والجديد.</p>` : ''}
  <p class="muted small">مقاس أو لون جديد؟ استعمل "تعديل" بصفحة القطعة.</p>
  <div class="acts"><button class="btn big" data-act="saveReceive">حفظ الاستلام</button></div>`;
}
async function saveReceive() {
  const id = SHEET.id, p = P(id);
  const lines = $$('.rq').map(i => ({ barcode: i.dataset.b, change: int(i.value) })).filter(l => l.change > 0);
  if (!lines.length) { toast('اكتب كمية لمقاس واحد عالأقل'); return; }
  const add = lines.reduce((a, l) => a + l.change, 0), old = Math.max(0, totalQty(p));
  const patch = { updatedAt: Date.now(), labelsPrinted: false }, costOps = [];
  if (can('costs')) { // weighted average cost
    const pc = S.productCosts[id] || {}, now = Date.now();
    const cost = r2((old * (+pc.cost || 0) + add * num($('#rc_cost').value)) / (old + add)), shipping = r2((old * (+pc.shipping || 0) + add * num($('#rc_shipping').value)) / (old + add));
    const history = (pc.history || []).slice(-49); if (cost !== +pc.cost || shipping !== +pc.shipping) history.push({ at: now, cost, shipping });
    costOps.push({ op: 'set', col: 'productCosts', id, data: { cost, shipping, supplier: pc.supplier || '', history, updatedAt: now } });
  }
  Data.commit([...costOps, logOp('stock', `استلم ${add} قطعة من ${p.name}`, id),
    { op: 'inc', col: 'products', id, f: lines.map(l => [['variants', l.barcode, 'qty'], l.change]) },
    { op: 'merge', col: 'products', id, data: patch },
    { op: 'set', col: 'stockMoves', id: newId(), data: { date: today(), createdAt: Date.now(), type: 'receive', reason: 'استلام بضاعة', by: ctx.me.name, createdBy: whoAmI(),
      lines: lines.map(l => ({ productId: id, barcode: l.barcode, name: p.name, size: p.variants[l.barcode].size, color: p.variants[l.barcode].color, change: l.change })) } }
  ]);
  if (await ask(`انضافت ${add} قطعة. بدك تطبع ملصقات باركود إلها؟`, 'اطبع الملصقات')) openLabels(lines.map(l => ({ id, barcode: l.barcode, copies: l.change })));
  else openProduct(id, null, `انضافت ${add} قطعة`);
}

/* ---------- actions & events ---------- */
Object.assign(ACT, {
  newProd: () => openProductForm(null),
  openProd: t => openProduct(t.dataset.id),
  editProd: t => openProductForm(t.dataset.id),
  delProd: async t => {
    const p = P(t.dataset.id);
    if (await ask(`رح تنحذف "${p.name}" مع كل مقاساتها (${totalQty(p)} قطعة). سجل المبيعات القديم بيضل.`, 'حذف', true)) {
      Data.commit([{ op: 'del', col: 'products', id: t.dataset.id }, ...(can('costs') ? [{ op: 'del', col: 'productCosts', id: t.dataset.id }] : []),
        logOp('product', `حذف القطعة ${p.name} (${totalQty(p)} قطعة)`, t.dataset.id)]); closeSheet(); toast('انحذفت');
    }
  },
  cell: t => { SHEET.sel = t.dataset.b; SHEET.flash = ''; SHEET.undo = ''; refreshSheet(); },
  quickSold: t => openSold(t.dataset.id, t.dataset.b, false),
  priceEdit: t => { PR = { id: t.dataset.id, cur: baseCur() }; openSheet(priceHtml(), 'price'); priceEq(); },
  priceCur: t => {
    PR.cur = t.dataset.k; const p = P(PR.id); $$('[data-act=priceCur]').forEach(b => b.classList.toggle('on', b === t));
    $('#np_amt').value = PR.cur === baseCur() ? r2(+p.price || 0) : cashRound(conv(+p.price || 0, baseCur(), PR.cur), PR.cur);
    $('#np_sym').textContent = CURRENCIES[PR.cur].symbol; priceEq();
  },
  priceSave: () => {
    const p = P(PR.id), amt = num($('#np_amt').value); if (!(amt > 0)) { toast('اكتب السعر'); return; }
    if (!rateReady(PR.cur)) { toast('حط سعر الدولار أول'); return; }
    const price = PR.cur === baseCur() ? r2(amt) : r2(conv(amt, PR.cur, baseCur()));
    if (price === +p.price) { closeSheet(); return; }
    Data.commit([{ op: 'merge', col: 'products', id: PR.id, data: { price, labelsPrinted: false, updatedAt: Date.now() } },
      logOp('product', `غيّر سعر ${p.name} من ${money(p.price)} لـ ${money(price)}${PR.cur !== baseCur() ? ' (' + fmtCur(amt, PR.cur) + ')' : ''}`, PR.id)]);
    openProduct(PR.id, null, `صار السعر ${money(price)}. اطبع ملصقات جديدة لأنو السعر مكتوب عليها.`);
  },
  undoQuick: t => { if (undoQuick(t.dataset.id) && SHEET) { SHEET.flash = ''; SHEET.undo = ''; refreshSheet(); } },
  receive: t => { openSheet('', 'receive', { id: t.dataset.id }); $('#sheetBody').innerHTML = receiveHtml(); },
  saveReceive: () => saveReceive(),
  tog: t => {
    readForm(); const k = t.dataset.k === 'size' ? 'sizes' : 'colors', v = t.dataset.v, a = F[k], i = a.indexOf(v);
    if (i >= 0) a.splice(i, 1); else a.push(v);
    F[k] = ordered(a, t.dataset.k === 'size' ? st().sizes : st().colors); rebuildForm();
  },
  addSize: () => { const v = $('#pf_newSize').value.trim(); if (!v) return; readForm(); if (!F.sizes.includes(v)) F.sizes.push(v); $('#pf_newSize').value = ''; rebuildForm(); },
  addColor: () => { const v = $('#pf_newColor').value.trim(); if (!v) return; readForm(); if (!F.colors.includes(v)) F.colors.push(v); $('#pf_newColor').value = ''; rebuildForm(); },
  shipCalc: () => {
    const total = num($('#pf_shipTotal').value), n = num($('#pf_shipPieces').value);
    if (!total || !n) { toast('اكتب التكلفة وعدد القطع'); return; }
    $('#pf_shipping').value = r2(total / n); marginHint(); toast('شحن القطعة ' + money(total / n));
  },
  scanField: t => {
    readForm(); const k = t.dataset.k, form = F;
    openScanner('field', code => { F = form; openSheet(formHtml(), 'form'); F.typed[k] = code; rebuildForm(); marginHint(); $('#pf_codesBox').open = true; });
  },
  saveProd: () => saveProduct(),
  fStat: t => { U.stat = t.dataset.k; render(); }
});
H.input.push(t => {
  if (t.id === 'np_amt') { priceEq(); return; }
  if (t.id === 'qItems') { U.q = t.value; $('#itemList').innerHTML = cards(filtered()); }
  else if (t.id === 'pf_price' || t.id === 'pf_cost' || t.id === 'pf_shipping') marginHint();
});
H.change.push(t => { if (t.id === 'fCat') { U.cat = t.value; render(); } else if (t.id === 'pf_priceCur') marginHint(); });
H.key.push((e, t) => {
  if (e.key !== 'Enter') return;
  if (t.id === 'pf_newSize') { e.preventDefault(); ACT.addSize(); }
  else if (t.id === 'pf_newColor') { e.preventDefault(); ACT.addColor(); }
});
