// scanner.js — reading barcodes three ways:
//   1. live phone camera
//   2. a photo of the barcode (when the live camera is not allowed)
//   3. a USB / Bluetooth barcode scanner, which types the digits and presses Enter
// Reading uses the phone's built-in BarcodeDetector where it has one (Android Chrome),
// otherwise zxing-cpp compiled to WebAssembly (vendor/barcode-detector), which works on iPhone too.

import { $, I, U, need, digits, cleanCode, esc, findBarcode, can } from './core.js?v=20261225132336';
import { ACT, H, openSheet, closeSheet, SHEET, toast, editing } from './ui.js?v=20261225132336';
import { addToCart, openSold } from './views/sell.js?v=20261225132336';
import { openProduct, openProductForm } from './views/items.js?v=20261225132336';
import { countScan } from './views/count.js?v=20261225132336';

const FORMATS = ['qr_code', 'code_128', 'data_matrix', 'ean_13', 'ean_8', 'upc_a', 'upc_e', 'code_39'];
const SC = { mode: 'look', cb: null, stream: null, timer: 0, last: '', lastT: 0, audio: null, token: 0 };

/* ---------- the reading engine ---------- */
let nativeP = null, wasmP = null;
function nativeDetector() {
  return nativeP || (nativeP = (async () => {
    if (!('BarcodeDetector' in window)) return null;
    try { const ok = await window.BarcodeDetector.getSupportedFormats(); if (!ok.includes('code_128') || !ok.includes('qr_code')) return null; return new window.BarcodeDetector({ formats: FORMATS.filter(f => ok.includes(f)) }); }
    catch (e) { return null; }
  })());
}
function wasmDetector() {
  return wasmP || (wasmP = (async () => {
    await need('reader');
    const api = window.BarcodeDetectionAPI, wasm = new URL('vendor/barcode-detector/zxing_reader.wasm', location.href).href;
    await api.prepareZXingModule({ overrides: { locateFile: (path, prefix) => (path.endsWith('.wasm') ? wasm : prefix + path) }, fireImmediately: true });
    return new api.BarcodeDetector({ formats: FORMATS });
  })().catch(e => { wasmP = null; throw e; }));
}
async function detect(source, both) {
  const n = await nativeDetector();
  if (n) { try { const r = await n.detect(source); if (r.length) return r[0].rawValue; } catch (e) { /* try the other engine */ } if (!both) return null; }
  const w = await wasmDetector(); const r = await w.detect(source);
  return r.length ? r[0].rawValue : null;
}

function beep(ok) {
  try {
    if (navigator.vibrate) navigator.vibrate(ok ? 50 : [40, 60, 40]);
    const a = SC.audio; if (!a) return;
    const o = a.createOscillator(), g = a.createGain();
    o.frequency.value = ok ? 1320 : 300; g.gain.value = 0.08;
    o.connect(g); g.connect(a.destination); o.start(); o.stop(a.currentTime + (ok ? 0.09 : 0.25));
  } catch (e) { /* no sound */ }
}
function scanLog(t, bad, undoId) {
  const l = $('#slog'); if (!l) return; const d = document.createElement('div'); if (bad) d.className = 'bad';
  const s = document.createElement('span'); s.textContent = t; d.appendChild(s);
  if (undoId) { const b = document.createElement('button'); b.className = 'btn ghost'; b.textContent = 'تراجع'; b.dataset.act = 'undoScan'; b.dataset.id = undoId; d.appendChild(b); }
  l.prepend(d);
}
const hint = t => { const h = $('#scanHint'); if (h) h.textContent = t; };

/* ---------- the scanner sheet ---------- */
const TITLES = { look: 'امسح باركود القطعة', quick: 'امسح القطعة اللي انباعت', sell: 'امسح القطع لتنضاف للفاتورة', count: 'جرد: امسح كل قطعة مرة', field: 'امسح الباركود الموجود على القطعة' };
// mode: look (show the piece) | sell (add to cart, keep scanning) | count (stocktake) | field (return the code to cb)
export async function openScanner(mode, cb) {
  SC.mode = mode; SC.cb = cb || null; SC.last = ''; const token = ++SC.token;
  try { SC.audio = SC.audio || new (window.AudioContext || window.webkitAudioContext)(); if (SC.audio.resume) SC.audio.resume(); } catch (e) { /* ignore */ }
  openSheet(`<div class="scanwrap"><h2>${TITLES[mode]}</h2>
    <div id="reader"><video id="camVideo" playsinline muted></video><div class="aim"></div></div>
    <p class="muted" id="scanHint">جارِ فتح الكاميرا…</p>
    <div class="row wrap"><button class="btn ghost" data-act="photoScan">${I.cam}صوّر الباركود</button></div>
    <div class="addrow"><input id="manualCode" class="mono" inputmode="numeric" placeholder="أو اكتب رقم الباركود" autocomplete="off"><button class="btn" data-act="manualGo">تم</button></div>
    ${mode === 'sell' || mode === 'count' ? '<div class="slog" id="slog"></div>' : ''}</div>`, 'scan', { onClose: stopCam, token });
  wasmDetector().catch(() => {});   // start loading the reader while the camera opens
  try {
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) throw new Error('no camera');
    const stream = await navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 }, height: { ideal: 720 } } });
    if (!SHEET || SHEET.token !== token) { stream.getTracks().forEach(t => t.stop()); return; }
    SC.stream = stream; const v = $('#camVideo'); v.srcObject = stream; await v.play();
    hint('وجّه الكاميرا على الباركود وخليه بنص المربع.');
    const loop = async () => {
      if (!SC.stream || !SHEET || SHEET.token !== token) return;
      try { if (v.readyState >= 2) { const code = await detect(v, false); if (code) onCode(code); } } catch (e) { /* next frame */ }
      SC.timer = setTimeout(loop, 150);
    };
    loop();
  } catch (e) {
    const r = $('#reader'); if (r) r.hidden = true;
    hint('الكاميرا المباشرة مو متاحة هون. اضغط "صوّر الباركود" وصوّره، أو اكتب الرقم.');
  }
}
export function stopCam() {
  clearTimeout(SC.timer);
  if (SC.stream) { SC.stream.getTracks().forEach(t => t.stop()); SC.stream = null; }
}
function onCode(raw) {
  const code = cleanCode(raw), now = Date.now();
  if (code === SC.last && now - SC.lastT < 1800) return;   // the same label is still in front of the camera
  SC.last = code; SC.lastT = now; handleCode(code, SC.mode);
}
export function handleCode(code, mode) {
  if (!code) return;
  if (mode === 'field') { const cb = SC.cb; closeSheet(); beep(true); if (cb) cb(code); return; }
  const f = findBarcode(code);
  if (mode === 'sell') {
    if (!f) { beep(false); scanLog('الباركود ' + code + ' مو مسجل', true); if (!SHEET || SHEET.kind !== 'scan') toast('الباركود ' + code + ' مو مسجل'); return; }
    addToCart(f.id, f.barcode, true); beep(true); scanLog(`انضافت: ${f.p.name} · ${f.v.size} · ${f.v.color}`); return;
  }
  if (mode === 'quick' && f) { closeSheet(); beep(true); openSold(f.id, f.barcode, true); return; }
  if (mode === 'count') {
    if (!f) { beep(false); scanLog('الباركود ' + code + ' مو مسجل', true); return; }
    const n = countScan(f.barcode); if (n === null) { toast('ابدأ الجرد أولاً'); return; }
    beep(true); scanLog(`${f.p.name} · ${f.v.size} · ${f.v.color} — عدّيت ${n}`); return;
  }
  closeSheet(); beep(!!f);
  if (f) openProduct(f.id, f.barcode);
  else openSheet(`<h2>الباركود مو مسجل</h2><p class="mono" style="font-size:20px">${esc(code)}</p>
    <p class="muted">هالرقم مو مربوط بأي قطعة بالسستم. فيك تسجل قطعة جديدة وتربطها فيه.</p>
    ${can('editProducts') ? `<div class="acts"><button class="btn" data-act="newProdCode" data-code="${esc(code)}">${I.plus}سجّل قطعة بهالباركود</button></div>` : ''}`, 'unknown');
}

/* ---------- photos ---------- */
async function loadImage(file) {
  if (window.createImageBitmap) { try { return await createImageBitmap(file); } catch (e) { /* fall back */ } }
  const url = URL.createObjectURL(file);
  try { return await new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = no; i.src = url; }); }
  finally { setTimeout(() => URL.revokeObjectURL(url), 1000); }
}
export async function scanPhoto(file) {
  if (!file) return;
  hint('عم نقرأ الصورة…');
  try {
    const img = await loadImage(file);
    const w = img.width || img.naturalWidth, h = img.height || img.naturalHeight, s = Math.min(1, 2000 / Math.max(w, h));
    const c = document.createElement('canvas'); c.width = Math.round(w * s); c.height = Math.round(h * s);
    c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
    const code = await detect(c, true);
    if (!code) throw new Error('none');
    SC.last = ''; onCode(code);
    hint('تم. فيك تصوّر قطعة تانية.');
  } catch (e) {
    beep(false);
    hint('ما قدرنا نقرأ الباركود. قرّب الكاميرا لحتى يعبّي الباركود الصورة، وخليه واضح، وجرّب مرة تانية.');
  }
}

/* ---------- USB / Bluetooth scanners: they type fast and end with Enter ---------- */
let kb = '', kbT = 0;
document.addEventListener('keydown', e => {
  if (!U.ready || editing('body')) return;
  if (SHEET && SHEET.kind !== 'scan') return;
  const now = Date.now(); if (now - kbT > 90) kb = ''; kbT = now;
  if (e.key === 'Enter') {
    if (kb.length >= 4) { e.preventDefault(); handleCode(cleanCode(kb), SHEET && SHEET.kind === 'scan' ? SC.mode : U.route === 'sell' ? 'sell' : U.route === 'count' ? 'count' : 'look'); }
    kb = ''; return;
  }
  if (e.key.length === 1) kb += digits(e.key);
});

Object.assign(ACT, {
  scan: t => openScanner(t.dataset.mode || 'look'),
  photoScan: () => $('#photoIn').click(),
  manualGo: () => { const i = $('#manualCode'); const v = i.value; i.value = ''; SC.last = ''; onCode(v); },
  newProdCode: t => openProductForm(null, t.dataset.code)
});
H.change.push(t => { if (t.id === 'photoIn') { const f = t.files[0]; t.value = ''; scanPhoto(f); } });
H.key.push((e, t) => { if (e.key === 'Enter' && t.id === 'manualCode') { e.preventDefault(); ACT.manualGo(); } });
