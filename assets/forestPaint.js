// forestPaint.js — how a forest screen redraws itself. `repaint(root, html)` puts `html` in
// place of what `root` (the screen, or a sheet's stack) shows, and never takes away the box
// she's typing in: that input stays in the page, with its cursor, its half-typed date and the
// phone's keyboard, while everything around it is replaced. The screen's own two anchors
// (#app-nav, #page-error) stay too. She stays where she was on the page as well: what she
// tapped (or is typing in) keeps its place on the screen, whatever grew above it, and keeps the
// keyboard's focus. A page that opens a different view calls `toTop(root)` after drawing it.

const ANCHORS = ['app-nav', 'page-error'];

// The selector that finds the same control in the next drawing: its data-* names, or its id.
function selectorOf(el) {
  if (el.id) return `#${CSS.escape(el.id)}`;
  const data = [...el.attributes].filter((a) => a.name.startsWith('data-'));
  return data.length ? el.localName + data.map((a) => `[${a.name}="${CSS.escape(a.value)}"]`).join('') : '';
}
function twinOf(el, root, fresh) {
  const sel = selectorOf(el);
  if (!sel) return null;
  return fresh.querySelectorAll(sel)[[...root.querySelectorAll(sel)].indexOf(el)] || null;
}

// A control that may have been redrawn since: itself, or the one now in its place.
export function liveTwin(el) {
  if (el.isConnected) return el;
  const sel = selectorOf(el);
  return sel ? document.querySelector(sel) : null;
}

// What she tapped last: Safari doesn't give a tapped button the focus.
let tapped = null;
if (typeof document !== 'undefined') document.addEventListener('click', (e) => { tapped = e.target.closest?.('button, a, input, textarea') || null; }, true);

// A choice in a dropdown closes its list, so its place is the dropdown's button; a switch's
// data-fc names the value it would set, so its key alone finds it.
function placeOf(el, root, fresh) {
  const same = twinOf(el, root, fresh);
  if (same) return same;
  const { fsel, fc } = el.dataset || {};
  if (fsel != null) return fresh.querySelector(`[data-fselopen="${CSS.escape(`f:${fsel}`)}"]`);
  return fc != null ? fresh.querySelector(`[data-fc^="${CSS.escape(`${fc.split('|')[0]}|`)}"]`) : null;
}
function scrollerOf(root) {
  for (let x = root; x && x !== document.body; x = x.parentElement) if (/auto|scroll/.test(getComputedStyle(x).overflowY)) return x;
  return document.scrollingElement;
}
export function toTop(root) { scrollerOf(root).scrollTop = 0; }

const pathUp = (el, top) => { const out = []; for (let x = el; x && x !== top; x = x.parentNode) out.push(x); return out; };
function sameAttributes(live, next) {
  for (const { name } of [...live.attributes]) if (!next.hasAttribute(name)) live.removeAttribute(name);
  for (const { name, value } of [...next.attributes]) if (live.getAttribute(name) !== value) live.setAttribute(name, value);
}

// Swaps everything but `held` and the boxes it sits in, which only take on the new drawing's
// attributes. False when the two drawings don't nest it the same way.
function swapAround(root, held, twin, fresh) {
  const live = pathUp(held, root), next = pathUp(twin, fresh);
  if (held.type !== twin.type || live.length !== next.length || live.some((el, i) => el.localName !== next[i].localName)) return false;
  for (let i = live.length - 1; i >= 0; i--) {
    const box = live[i].parentNode;
    for (const n of [...box.childNodes]) if (n !== live[i] && !(box === root && ANCHORS.includes(n.id))) n.remove();
    let after = false;
    for (const n of [...next[i].parentNode.childNodes]) {
      if (n === next[i]) after = true;
      else if (after) box.append(n);
      else live[i].before(n);
    }
    sameAttributes(live[i], next[i]);
  }
  if (held.value !== twin.value) held.value = twin.value;
  return true;
}

export function repaint(root, html) {
  const t = document.createElement('template');
  t.innerHTML = html;
  const fresh = t.content;
  const active = document.activeElement;
  const focused = active && active !== root && root.contains(active) ? active : null;
  const held = focused?.matches('input, textarea') ? focused : null;
  const twin = held && twinOf(held, root, fresh);
  const scroller = scrollerOf(root);
  const y = scroller.scrollTop;
  const from = tapped && root.contains(tapped) ? tapped : focused;
  const was = from?.getBoundingClientRect().top;
  const now = from && (from === held && twin ? held : placeOf(from, root, fresh));
  const next = focused && (focused === from ? now : placeOf(focused, root, fresh));
  tapped = null;
  if (!(twin && swapAround(root, held, twin, fresh))) {
    const caret = held && twin && held.selectionStart != null ? [held.selectionStart, held.selectionEnd] : null;
    [...root.childNodes].forEach((n) => { if (!ANCHORS.includes(n.id)) n.remove(); });
    root.append(fresh);
    const box = held ? twin : next;
    box?.focus({ preventScroll: true });
    if (caret && box) box.setSelectionRange(...caret);
  }
  scroller.scrollTop = y;
  const at = held && now === held && !held.isConnected ? twin : now;
  if (at?.isConnected) scroller.scrollTop += at.getBoundingClientRect().top - was;
}
