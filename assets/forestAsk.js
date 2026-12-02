// forestAsk.js — the forest look's question box (the prototype's askBox): a title, a line or
// two, and two buttons. `ask({ title, text, ok, no })` resolves true for the first, false
// for the second, a tap outside or Escape. Every text is escaped.
import { esc } from './ui.js';

export function ask({ title, text = [], ok = 'OK', no = 'Cancel' }) {
  const host = document.getElementById('app') || document.body;
  const box = document.createElement('div');
  box.innerHTML = `<div class="ask-back" data-askno><div class="ask" role="alertdialog" aria-modal="true" aria-labelledby="ask-t"><h2 id="ask-t">${esc(title)}</h2>${(Array.isArray(text) ? text : [text]).filter(Boolean).map((t) => `<p>${esc(t)}</p>`).join('')}<div class="actions-2">${no ? `<button type="button" class="btn-2" data-askno>${esc(no)}</button>` : ''}<button type="button" class="primary-btn" data-askok>${esc(ok)}</button></div></div></div>`;
  host.appendChild(box);
  const back = box.firstElementChild;
  back.querySelector('[data-askok]').focus();
  return new Promise((resolve) => {
    const done = (v) => { document.removeEventListener('keydown', key); box.remove(); resolve(v); };
    const key = (e) => { if (e.key === 'Escape') done(false); };
    document.addEventListener('keydown', key);
    back.addEventListener('click', (e) => {
      if (e.target.closest('[data-askok]')) done(true);
      else if (e.target === back || e.target.closest('button[data-askno]')) done(false);
    });
  });
}
