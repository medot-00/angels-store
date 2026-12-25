// labels.js — barcode labels: preview, then a PDF sized for a label printer or an A4 label sheet.
// Default code: a square QR code (qrcode-generator), which a phone reads from any side or angle.
// Option: a linear Code 128 barcode (JsBarcode), for an old laser scanner. Both hold the same digits,
// so old and new labels of the same piece scan the same. The PDF is built with jsPDF.

import { $, $$, I, S, U, IN_CLAUDE, need, esc, int, today, uniq, st, money, P, variantsOf, totalQty, rates, rateReady, conv, cashRound, fmtCur, baseCur } from './core.js?v=20261225132336';
import { ACT, H, openSheet, toast, saveFile } from './ui.js?v=20261225132336';
import { Data } from './data.js?v=20261225132336';

export const LABEL_SIZES = {
  '40x30': { w: 40, h: 30, title: 'ملصق 40×30 مم (طابعة ملصقات)' },
  '50x30': { w: 50, h: 30, title: 'ملصق 50×30 مم (طابعة ملصقات)' },
  '50x25': { w: 50, h: 25, title: 'ملصق 50×25 مم (طابعة ملصقات)' },
  'a4': { w: 70, h: 37, cols: 3, rows: 8, title: 'ورق ملصقات A4 — ‏24 ملصق 70×37' }
};
export const LABEL_CODES = { qr: 'مربع (QR) — بينقرى من أي جهة', linear: 'خطي — لماسح ليزر قديم' };
let LB = null;   // { list:[{id, barcode, copies}], size, code }
const savedCode = () => { try { const c = localStorage.getItem('angels-label-code'); return LABEL_CODES[c] ? c : 'qr'; } catch (e) { return 'qr'; } };

export function openLabels(list) {
  LB = { list: list.filter(x => P(x.id) && P(x.id).variants[x.barcode]).map(x => ({ id: x.id, barcode: x.barcode, copies: Math.max(0, Math.round(+x.copies || 0)) })),
    size: LABEL_SIZES[st().labelSize] ? st().labelSize : '40x30', code: savedCode() };
  if (!LB.list.length) { toast('ما في قطع للطباعة'); return; }
  openSheet(sheetHtml(), 'labels'); drawPreview();
}
const total = () => LB.list.reduce((a, x) => a + x.copies, 0);
function sheetHtml() {
  return `<h2>طباعة ملصقات الباركود</h2>
  <label>نوع الملصق<select id="lb_size">${Object.entries(LABEL_SIZES).map(([k, v]) => `<option value="${k}" ${k === LB.size ? 'selected' : ''}>${esc(v.title)}</option>`).join('')}</select></label>
  <div class="sublabel">شكل الكود</div>
  <div class="chips">${Object.entries(LABEL_CODES).map(([k, v]) => `<button class="chip ${LB.code === k ? 'on' : ''}" data-act="labelCode" data-k="${k}">${esc(v)}</button>`).join('')}</div>
  <div id="lb_prev" style="margin:14px 0;display:grid;justify-items:center"></div>
  ${rateReady('SYP') ? `<p class="muted small">السعر عالملصق بالليرة على سعر اليوم (الدولار = ${fmtCur(rates().SYP, 'SYP')}). إذا تغيّر السعر، الصندوق بيقبض عالسعر الجديد والملصق بيضل عالقديم.</p>` : '<p class="warnc small">سعر الدولار مو محدد اليوم، فما فينا نحط السعر بالليرة عالملصق. حطه أول.</p>'}
  <h3>عدد الملصقات لكل قطعة</h3>
  <div>${LB.list.map((x, i) => { const p = P(x.id), v = p.variants[x.barcode]; return `<div class="bcr"><span><b>${esc(p.name)}</b><br><small class="muted">${esc(v.size)} · ${esc(v.color)} · <span class="mono">${esc(x.barcode)}</span></small></span><span></span><input class="lc" data-i="${i}" inputmode="numeric" value="${x.copies}" aria-label="عدد الملصقات"></div>`; }).join('')}</div>
  <p class="muted" id="lb_tot">المجموع ${total()} ملصق</p>
  <div class="acts sticky"><button class="btn big" data-act="labelsPdf">${I.print}تنزيل ملف الطباعة PDF</button>${IN_CLAUDE ? '' : '<button class="btn ghost big" data-act="labelsOpen">افتح الملف للطباعة مباشرة</button>'}</div>
  <p class="muted small">افتح الملف من الجوال أو الكمبيوتر واطبعه على طابعة الملصقات. بالطباعة اختار "الحجم الفعلي" (100%).</p>`;
}

let logo = null;   // the shop logo in black, for labels
function logoBlack() {
  if (logo) return logo;
  logo = new Promise(res => {
    const im = new Image();
    im.onload = () => { const c = document.createElement('canvas'); c.width = im.naturalWidth; c.height = im.naturalHeight; const x = c.getContext('2d'); x.drawImage(im, 0, 0); x.globalCompositeOperation = 'source-in'; x.fillStyle = '#000'; x.fillRect(0, 0, c.width, c.height); res(c); };
    im.onerror = () => res(null); im.src = 'assets/logo-white.png';
  });
  return logo;
}
function fitText(x, txt, weight, size, X, Y, maxW, align) {
  const fam = '"IBM Plex Sans Arabic",Tahoma,Arial,sans-serif'; let f = size; x.textAlign = align;
  do { x.font = `${weight} ${f}px ${fam}`; if (x.measureText(txt).width <= maxW) break; f *= 0.92; } while (f > size * 0.55);
  let t = txt; while (x.measureText(t).width > maxW && t.length > 2) t = t.slice(0, -2) + '…';
  x.fillText(t, X, Y);
}
function wrap2(x, txt, maxW) {   // split a name into at most two lines that fit maxW
  const w = String(txt).split(/\s+/).filter(Boolean); let a = '', i = 0;
  for (; i < w.length; i++) { const t = a ? a + ' ' + w[i] : w[i]; if (x.measureText(t).width > maxW && a) break; a = t; }
  return i < w.length ? [a, w.slice(i).join(' ')] : [a];
}
export async function drawLabel(it, L, code) { return (code || 'qr') === 'qr' ? drawQrLabel(it, L) : drawLinearLabel(it, L); }
// Square label: the QR code on the left, name / size · colour / price on the right.
// 16 px per mm; each QR module is a whole number of pixels, with a white margin of 3 modules.
// High error correction (H), so a creased or slightly scratched label still reads.
async function drawQrLabel(it, L) {
  await need('qr'); try { await document.fonts.load('700 20px "IBM Plex Sans Arabic"'); } catch (e) { /* fallback font */ }
  const k = 16, W = Math.round(L.w * k), H2 = Math.round(L.h * k), pd = Math.round(1.4 * k);
  const cv = document.createElement('canvas'); cv.width = W; cv.height = H2; const x = cv.getContext('2d');
  x.fillStyle = '#fff'; x.fillRect(0, 0, W, H2); x.fillStyle = '#000';
  const qr = window.qrcode(0, 'H'); qr.addData(String(it.barcode)); qr.make();
  const n = qr.getModuleCount(), qz = 3, side = Math.min(H2 - 2 * pd, W * 0.5, 26 * k), m = Math.max(2, Math.floor(side / (n + 2 * qz)));
  const qs = m * (n + 2 * qz), qx = Math.round(pd * 0.6), qy = Math.round((H2 - qs) / 2);
  for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) if (qr.isDark(r, c)) x.fillRect(qx + (qz + c) * m, qy + (qz + r) * m, m, m);
  // text column
  const X0 = qx + qs + Math.round(0.4 * k), X1 = W - pd, tw = X1 - X0, cx = (X0 + X1) / 2;
  const fam = '"IBM Plex Sans Arabic",Tahoma,Arial,sans-serif', lg = await logoBlack();
  const lh = H2 * 0.15, ns = H2 * 0.095, rs = H2 * 0.088, ps = H2 * 0.13, ds = H2 * 0.068;
  x.direction = 'rtl'; x.textBaseline = 'alphabetic'; x.font = `700 ${ns}px ${fam}`;
  const name = wrap2(x, it.name, tw);
  const hgt = lh + H2 * 0.03 + name.length * ns * 1.15 + rs * 1.3 + ps * 1.25 + ds * 1.2;
  let y = Math.max(pd * 0.6, (H2 - hgt) / 2);
  if (lg) { const lw = Math.min(tw, lh * lg.width / lg.height), h2 = lw * lg.height / lg.width; x.drawImage(lg, cx - lw / 2, y + (lh - h2) / 2, lw, h2); }
  else fitText(x, st().storeName, 700, lh * 0.8, cx, y + lh * 0.8, tw, 'center');
  y += lh + H2 * 0.03;
  for (const line of name) { fitText(x, line, 700, ns, cx, y + ns, tw, 'center'); y += ns * 1.15; }
  fitText(x, `${it.size} · ${it.color}`, 500, rs, cx, y + rs, tw, 'center'); y += rs * 1.3;
  x.direction = 'rtl'; fitText(x, it.priceText, 700, ps, cx, y + ps, tw, 'center'); y += ps * 1.25;
  x.font = `600 ${ds}px ui-monospace,Menlo,Consolas,monospace`; x.textAlign = 'center'; x.fillText(it.barcode, cx, y + ds);
  return cv;
}
// Linear label (Code 128), 16 px per mm (twice a 203-dpi label printer, so bars land on whole printer dots).
// The barcode keeps a white margin of at least 10 bar-widths on each side, as Code 128 requires.
async function drawLinearLabel(it, L) {
  await need('barcode'); try { await document.fonts.load('700 20px "IBM Plex Sans Arabic"'); } catch (e) { /* fallback font */ }
  const k = 16, W = Math.round(L.w * k), H2 = Math.round(L.h * k), pd = Math.round(1.8 * k);
  const cv = document.createElement('canvas'); cv.width = W; cv.height = H2; const x = cv.getContext('2d');
  x.fillStyle = '#fff'; x.fillRect(0, 0, W, H2); x.fillStyle = '#000'; x.direction = 'rtl'; x.textBaseline = 'alphabetic';
  let y = pd * 0.7; const lh = H2 * 0.16, lg = await logoBlack();
  if (lg) { const lw = lh * lg.width / lg.height; x.drawImage(lg, (W - lw) / 2, y, lw, lh); } else fitText(x, st().storeName, 700, lh * 0.8, W / 2, y + lh * 0.8, W - 2 * pd, 'center');
  y += lh + H2 * 0.015;
  const ns = H2 * 0.095; fitText(x, it.name, 700, ns, W / 2, y + ns, W - 2 * pd, 'center'); y += ns * 1.3;
  const rs = H2 * 0.1; fitText(x, `${it.size} · ${it.color}`, 500, rs, W - pd, y + rs, (W - 2 * pd) * 0.52, 'right');
  x.direction = 'rtl'; fitText(x, it.priceText, 700, H2 * 0.115, pd, y + rs, (W - 2 * pd) * 0.46, 'left'); y += rs * 1.4;
  const bc = document.createElement('canvas');
  window.JsBarcode(bc, it.barcode, { format: 'CODE128', width: 1, height: 10, margin: 0, displayValue: false });
  const sc = Math.max(2, Math.min(8, Math.floor(W / (bc.width + 22)))), bw = bc.width * sc, dh = H2 * 0.075, bh = Math.max(H2 * 0.18, H2 - pd * 0.6 - dh * 1.25 - y);
  x.imageSmoothingEnabled = false;
  x.drawImage(bc, 0, 0, bc.width, bc.height, Math.round((W - bw) / 2), Math.round(y), bw, Math.round(bh));
  x.font = `600 ${dh}px ui-monospace,Menlo,Consolas,monospace`; x.textAlign = 'center'; x.fillText(it.barcode, W / 2, H2 - pd * 0.55);
  return cv;
}
// The label shows the price in Syrian pounds (selling is in pounds only), at the rate set today.
// The till always charges at the rate of the moment, so an older label can differ from the till.
const sypPrice = price => !rateReady('SYP') ? '' : fmtCur(cashRound(conv(price, baseCur(), 'SYP', rates()), 'SYP'), 'SYP');
const labelData = x => { const p = P(x.id), v = p.variants[x.barcode]; return { name: p.name, size: v.size, color: v.color, priceText: sypPrice(p.price), barcode: x.barcode }; };
async function drawPreview() {
  const box = $('#lb_prev'); if (!box || !LB) return;
  const it = LB.list.find(x => x.copies > 0) || LB.list[0]; box.innerHTML = '<p class="muted">جارِ تجهيز المعاينة…</p>';
  try {
    const L = LABEL_SIZES[LB.size], cv = await drawLabel(labelData(it), L, LB.code);
    cv.style.cssText = `width:${Math.min(300, L.w * 6)}px;height:auto;border-radius:8px;box-shadow:0 2px 12px rgba(0,0,0,.18);background:#fff`;
    box.innerHTML = ''; box.appendChild(cv);
  } catch (e) { box.innerHTML = '<p class="muted">ما قدرنا نحمّل مكتبة الباركود. تأكد من الإنترنت.</p>'; }
}
export async function makePdf() {
  await need('pdf');
  const L = LABEL_SIZES[LB.size], { jsPDF } = window.jspdf, items = [];
  for (const x of LB.list) for (let i = 0; i < x.copies; i++) items.push(x);
  if (!items.length) { toast('اختار عدد الملصقات'); return null; }
  if (!rateReady('SYP')) { toast('حط سعر الدولار أول، لحتى يطلع السعر بالليرة عالملصق'); return null; }
  const cache = {}, img = async x => cache[x.barcode] || (cache[x.barcode] = (await drawLabel(labelData(x), L, LB.code)).toDataURL('image/png'));
  let doc;
  if (L.cols) {
    doc = new jsPDF({ unit: 'mm', format: 'a4', orientation: 'portrait' });
    const per = L.cols * L.rows, oy = (297 - L.rows * L.h) / 2, ox = (210 - L.cols * L.w) / 2;
    for (let i = 0; i < items.length; i++) {
      if (i && i % per === 0) doc.addPage('a4', 'portrait');
      const j = i % per, c = j % L.cols, r = Math.floor(j / L.cols);
      doc.addImage(await img(items[i]), 'PNG', ox + (L.cols - 1 - c) * L.w, oy + r * L.h, L.w, L.h, 'L' + items[i].barcode, 'FAST');
    }
  } else {
    const o = L.w > L.h ? 'landscape' : 'portrait';
    doc = new jsPDF({ unit: 'mm', format: [L.w, L.h], orientation: o });
    for (let i = 0; i < items.length; i++) { if (i) doc.addPage([L.w, L.h], o); doc.addImage(await img(items[i]), 'PNG', 0, 0, L.w, L.h, 'L' + items[i].barcode, 'FAST'); }
  }
  return doc;
}
// Each printed piece remembers the dollar rate its lira label was printed at, so the home page can
// warn when the rate has moved far enough that the labels no longer match the till.
function markPrinted() {
  const ids = uniq(LB.list.filter(x => x.copies > 0).map(x => x.id)).filter(id => P(id));
  const mark = { rate: rates().SYP, at: Date.now() };
  if (ids.length) Data.commit(ids.map(id => ({ op: 'merge', col: 'products', id, data: { labelsPrinted: mark } })));
}
export const STALE_PCT = 5;   // reprint when the rate moved more than this since the labels were printed
export function staleLabels() {
  const now = rates().SYP; if (!(now > 0)) return [];
  return Object.entries(S.products).filter(([, p]) => {
    const r = p.labelsPrinted && +p.labelsPrinted.rate;
    return r > 0 && totalQty(p) > 0 && Math.abs(now - r) / r * 100 > STALE_PCT;
  });
}

Object.assign(ACT, {
  labelCode: t => {
    LB.code = t.dataset.k; try { localStorage.setItem('angels-label-code', LB.code); } catch (e) { /* private mode */ }
    $$('[data-act=labelCode]').forEach(b => b.classList.toggle('on', b === t)); drawPreview();
  },
  labelOne: t => { const p = P(t.dataset.id); openLabels([{ id: t.dataset.id, barcode: t.dataset.b, copies: Math.max(1, +p.variants[t.dataset.b].qty || 0) }]); },
  labelsProd: t => openLabels(variantsOf(P(t.dataset.id)).map(v => ({ id: t.dataset.id, barcode: v.barcode, copies: Math.max(0, +v.qty || 0) }))),
  labelsPick: () => {
    const list = Object.entries(S.products).sort((a, b) => (a[1].labelsPrinted ? 1 : 0) - (b[1].labelsPrinted ? 1 : 0) || (b[1].updatedAt || 0) - (a[1].updatedAt || 0));
    if (!list.length) { toast('سجّل قطع أولاً'); return; }
    openSheet(`<h2>طباعة باركود</h2><p class="muted">اختار القطع. المختارة تلقائياً هي اللي ما انطبعلها ملصق لسا.</p>
      <div class="hist">${list.map(([id, p]) => `<div><label class="row" style="color:var(--ink);font-size:16px"><input type="checkbox" class="lp" value="${esc(id)}" ${!p.labelsPrinted && totalQty(p) > 0 ? 'checked' : ''} style="width:22px;min-height:22px"> ${esc(p.name)}</label><small class="muted">${totalQty(p)} قطعة${p.labelsPrinted ? '' : ' · بدون ملصق'}</small></div>`).join('')}</div>
      <div class="acts sticky"><button class="btn big" data-act="labelsNext">التالي</button></div>`, 'labelsPick');
  },
  labelsStale: () => {
    const list = staleLabels(); if (!list.length) { toast('كل الملصقات على سعر قريب من سعر اليوم'); return; }
    openLabels(list.flatMap(([id, p]) => variantsOf(p).filter(v => v.qty > 0).map(v => ({ id, barcode: v.barcode, copies: +v.qty || 0 }))));
  },
  labelsNext: () => {
    const ids = $$('.lp:checked').map(i => i.value); if (!ids.length) { toast('اختار قطعة وحدة عالأقل'); return; }
    openLabels(ids.flatMap(id => variantsOf(P(id)).map(v => ({ id, barcode: v.barcode, copies: Math.max(0, +v.qty || 0) }))));
  },
  labelsPdf: async t => {
    t.disabled = true; const o = t.innerHTML; t.textContent = 'عم نجهّز الملف…';
    try { const doc = await makePdf(); if (doc && await saveFile(`labels-${today()}.pdf`, doc.output('blob'), 'application/pdf')) markPrinted(); }
    catch (e) { console.error(e); toast('ما قدرنا نجهّز الملف — تأكد من الإنترنت'); }
    t.disabled = false; t.innerHTML = o;
  },
  labelsOpen: async t => {
    const w = window.open('', '_blank'); t.disabled = true;
    try { const doc = await makePdf(); if (!doc) { if (w) w.close(); } else { const url = URL.createObjectURL(doc.output('blob')); if (w) w.location.href = url; else location.href = url; markPrinted(); } }
    catch (e) { if (w) w.close(); toast('ما قدرنا نجهّز الملف'); }
    t.disabled = false;
  }
});
H.input.push(t => { if (t.classList.contains('lc') && LB) { LB.list[+t.dataset.i].copies = int(t.value); $('#lb_tot').textContent = 'المجموع ' + total() + ' ملصق'; } });
H.change.push(t => { if (t.id === 'lb_size' && LB) { LB.size = t.value; drawPreview(); } });
