// forestSheet.js — a short form in a sheet, in the forest look (the prototype's openMenu with a
// form in it): a title, cards of formKit pieces and one button. `formSheet({ title, state, body,
// ok, run })` resolves with what `run(state)` returned, or null for Close, a tap outside or
// Escape (which ask first when she has typed or chosen something). `body(kit)` draws the cards and is called again on every choice; `run` saves, and
// what it throws shows above the button so nothing she typed is lost.
import { esc } from './ui.js';
import { icon } from './icon.js';
import { repaint } from './forestPaint.js';
import { formKit, wireForm, isDirty, forget, askLeave } from './forestForm.js';

export function formSheet({ title, state = {}, body, ok = 'Save', run }) {
  const host = document.getElementById('app') || document.body;
  const box = document.createElement('div');
  const kit = formKit(state, { selOpen: null });
  const before = document.activeElement;
  let error = '', busy = false, asking = false;
  box.innerHTML = `<div class="sheet-back" data-sclose><div class="sheet menu-sheet" role="dialog" aria-modal="true" aria-label="${esc(title)}"><div class="sheet-h"><h2>${esc(title)}</h2><button type="button" class="ghost" data-sclose>${icon('x')}Close</button></div><div class="stack"></div></div></div>`;
  host.appendChild(box);
  const back = box.firstElementChild, stack = back.querySelector('.stack');
  const draw = () => {
    repaint(stack, `${body(kit)}${error ? `<div class="stub-note warn" role="alert">${icon('circle-alert')}<span>${esc(error)}</span></div>` : ''}<button type="button" class="primary-btn" data-sheetok>${icon('check')}${esc(ok)}</button>`);
  };
  draw();
  wireForm(stack, kit, { redraw: draw, onDate: () => {} });
  back.querySelector('.ghost').focus();
  return new Promise((resolve) => {
    const done = (v) => { document.removeEventListener('keydown', key); forget(state); box.remove(); before?.focus?.(); resolve(v); };
    const close = async () => {
      if (asking) return;
      if (isDirty(state)) {
        asking = true;
        const yes = await askLeave();
        asking = false;
        if (!yes) return;
      }
      done(null);
    };
    const key = (e) => { if (e.key === 'Escape' && !busy) close(); };
    document.addEventListener('keydown', key);
    back.addEventListener('click', async (e) => {
      if (busy) return;
      if (e.target.closest('[data-sheetok]')) {
        busy = true;
        try { done((await run(state)) ?? true); } catch (err) { error = err.message || String(err); busy = false; draw(); }
      } else if (e.target === back || e.target.closest('.sheet-h [data-sclose]')) close();
    });
  });
}
