// pwtoggle.js — an eye button on every password box, so people can check what they typed.
// Hidden by default; one tap shows the password, another hides it again.
import { ACT } from './ui.js?v=20261225114025';

const EYE = '<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path fill="none" stroke="currentColor" stroke-width="2" d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3" fill="none" stroke="currentColor" stroke-width="2"/></svg>';
const EYE_OFF = '<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path fill="none" stroke="currentColor" stroke-width="2" d="M3 3l18 18M10.6 5.1A10.9 10.9 0 0 1 12 5c6.5 0 10 7 10 7a17 17 0 0 1-3.2 4.2M6.6 6.6C3.7 8.4 2 12 2 12s3.5 7 10 7a10 10 0 0 0 5.4-1.6M9.9 9.9a3 3 0 0 0 4.2 4.2"/></svg>';

function addEye(input) {
  if (input.dataset.eye) return;
  input.dataset.eye = '1';
  const wrap = document.createElement('span');
  wrap.className = 'pw-wrap';
  input.parentNode.insertBefore(wrap, input);
  wrap.appendChild(input);
  const b = document.createElement('button');
  b.type = 'button'; b.className = 'pw-eye'; b.dataset.act = 'togglePass';
  b.setAttribute('aria-label', 'إظهار كلمة السر'); b.setAttribute('aria-pressed', 'false');
  b.innerHTML = EYE;
  wrap.appendChild(b);
}
const scan = root => (root.querySelectorAll ? root.querySelectorAll('input[type=password]:not([data-eye])') : []).forEach(addEye);

ACT.togglePass = t => {
  const input = t.parentNode.querySelector('input');
  const show = input.type === 'password';
  input.type = show ? 'text' : 'password';
  t.setAttribute('aria-pressed', String(show));
  t.setAttribute('aria-label', show ? 'إخفاء كلمة السر' : 'إظهار كلمة السر');
  t.innerHTML = show ? EYE_OFF : EYE;
  input.focus();
};

scan(document);
new MutationObserver(list => list.forEach(m => m.addedNodes.forEach(n => n.nodeType === 1 && (n.matches && n.matches('input[type=password]') ? addEye(n) : scan(n)))))
  .observe(document.body, { childList: true, subtree: true });
