// forestForm.js — the forest look's form pieces (the prototype's fIn, fText, fSel, fChips,
// fSeg, fSwitch, formCard and saveBar; UI Redesign plan §2), for a converted screen's form.
// A form keeps what she types in one plain object (`state`), so a chip tap that redraws the
// screen never loses it. `formKit(state, ui)` gives the pieces bound to that object;
// `wireForm(root, kit, { redraw, onChange, onDate })` listens once on the screen:
//   - an input or textarea with data-fv="<key>" writes state[key] as she types (no redraw);
//   - a date box is read once she's done with it, never while she types in it: each digit
//     already makes a date, and a redraw then would put her back at the month (see below);
//   - a chip, seg button or switch with data-fc="<key>|<value>[|multi|toggle]" sets the key,
//     then calls onChange(key) and redraws;
//   - a dropdown (D31: every dropdown is hers, never the phone's own picker) opens in the page
//     on its button and closes on a pick, which sets the key the same way.
// Values: data-fc and dropdown values are strings; a key listed in `kit.bools` reads 'true' /
// 'false' as booleans. Every label and value is escaped.
import { esc } from './ui.js';
import { icon } from './icon.js';
import { tidyTypedDate } from '../data/dateUtils.js';

export function formKit(state, ui = {}, { bools = [] } = {}) {
  const boolSet = new Set(bools);
  const val = (k) => state[k];
  const str = (v) => (v == null ? '' : String(v));
  const fv = (k) => esc(str(val(k)));
  const pair = (o) => (Array.isArray(o) ? o : [o, o]);
  const req = (label) => `<span>${esc(label)} <span class="req" aria-label="required">*</span></span>`;

  const fIn = (k, label, { type = 'text', ph = '', hint = '', required = false, max = '', attrs = '' } = {}) =>
    `<label>${required ? req(label) : esc(label)}<input data-fv="${esc(k)}" type="${type}" value="${fv(k)}"${ph ? ` placeholder="${esc(ph)}"` : ''}${max ? ` max="${esc(max)}"` : ''} autocomplete="off"${type === 'number' ? ' inputmode="decimal" step="any"' : ''} ${attrs}>${hint ? `<small>${esc(hint)}</small>` : ''}</label>`;
  const fText = (k, label, ph = '') => `<label>${esc(label)}<textarea data-fv="${esc(k)}" rows="2"${ph ? ` placeholder="${esc(ph)}"` : ''}>${fv(k)}</textarea></label>`;

  // A dropdown: the choice on a button, the list in the page (groups as small headings).
  function pickBox(key, label, cur, opts, attrOf, { aria = '', hint = '', required = false } = {}) {
    const flat = opts.flatMap((o) => (o && o.group ? o.opts : [o])).map(pair);
    const hit = flat.find(([v]) => str(v) === str(cur)) || flat[0] || ['', ''];
    const open = ui.selOpen === key;
    const opt = ([v, t]) => `<button type="button" class="dd-opt one" role="option" ${attrOf(v)} aria-selected="${str(v) === str(hit[0])}"><span class="dd-box">${icon('check')}</span><span class="dd-t">${esc(t)}</span></button>`;
    const list = opts.map((o) => (o && o.group ? `<div class="fsel-g">${esc(o.group)}</div>${o.opts.map((x) => opt(pair(x))).join('')}` : opt(pair(o)))).join('');
    return `<div class="fsel${open ? ' open' : ''}">${label ? `<span class="fsel-l">${required ? req(label) : esc(label)}</span>` : ''}<button type="button" class="fsel-btn" data-fselopen="${esc(key)}" aria-haspopup="listbox" aria-expanded="${open}"${aria || !label ? ` aria-label="${esc(aria || 'Choose')}"` : ''}><span>${esc(hit[1])}</span>${icon(open ? 'chevron-up' : 'chevron-down')}</button>${open ? `<div class="dd-list" role="listbox">${list}</div>` : ''}${hint ? `<small>${esc(hint)}</small>` : ''}</div>`;
  }
  const fSel = (k, label, opts, o = {}) => pickBox(`f:${k}`, label, val(k), opts, (v) => `data-fsel="${esc(k)}" data-v="${esc(str(v))}"`, o);

  const fSeg = (k, opts, aria = '') => `<span class="seg" role="group"${aria ? ` aria-label="${esc(aria)}"` : ''}>${opts.map(pair).map(([v, t]) => `<button type="button" data-fc="${esc(k)}|${esc(str(v))}" aria-pressed="${str(val(k)) === str(v)}">${esc(t)}</button>`).join('')}</span>`;
  const fSwitch = (k, label, onV = true, offV = false) => {
    const on = str(val(k)) === str(onV);
    return `<div class="f-switch"><span>${esc(label)}</span><button type="button" class="switch" role="switch" aria-checked="${on}" aria-label="${esc(label)}" data-fc="${esc(k)}|${esc(str(on ? offV : onV))}"></button></div>`;
  };
  // Three or more options, several at once, or one that can be left blank; two named
  // options are a .seg (D19).
  const fChips = (k, label, opts, { multi = false, toggle = false } = {}) => {
    const list = opts.map(pair);
    if (list.length === 2 && !multi && !toggle) return `<div class="f-group">${label ? `<div class="group-label">${esc(label)}</div>` : ''}${fSeg(k, list, label)}</div>`;
    const on = (v) => (multi ? (val(k) || []).map(str).includes(str(v)) : str(val(k)) === str(v));
    return `<div class="f-group">${label ? `<div class="group-label">${esc(label)}</div>` : ''}<div class="chips wrap">${list.map(([v, t]) => `<button type="button" class="chip" data-fc="${esc(k)}|${esc(str(v))}${multi ? '|multi' : toggle ? '|toggle' : ''}" aria-pressed="${on(v)}">${esc(t)}</button>`).join('')}</div></div>`;
  };
  const formCard = (title, inner, sub = '') => `<section class="card app-card">${title ? `<div class="f-head"><h2>${esc(title)}</h2>${sub ? `<span>${esc(sub)}</span>` : ''}</div>` : ''}<div class="form-stack">${inner}</div></section>`;
  const saveBar = (label = 'Save', attr = 'data-save') => `<div class="actions-2"><button type="button" class="btn-2" data-cancel>Cancel</button><button type="button" class="primary-btn" ${attr}>${icon('check')}${esc(label)}</button></div>`;

  // A value as stored: 'true' / 'false' for a boolean key, else the string.
  const coerce = (k, v) => (boolSet.has(k) ? v === 'true' : v);
  return { state, ui, fIn, fText, fSel, fSeg, fSwitch, fChips, formCard, saveBar, pickBox, coerce };
}

// --- date boxes ---------------------------------------------------------------------------
// A redraw waits while a press is down: leaving a date by tapping Save mustn't redraw Save
// away under her finger, which would lose the tap.
let pressing = false;
const released = [];
if (typeof document !== 'undefined') {
  document.addEventListener('pointerdown', () => { pressing = true; }, true);
  for (const t of ['pointerup', 'pointercancel']) {
    document.addEventListener(t, () => { pressing = false; setTimeout(() => released.splice(0).forEach((f) => f()), 0); }, true);
  }
}
const isDate = (el) => el?.matches?.('input[type="date"][data-fv]') || false;
// An iPhone's or iPad's date picker reports every change while it's still open.
const pickerStaysOpen = () => /iP(hone|ad|od)/.test(navigator.userAgent) || (/Mac/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);

// onDate(key): she's finished with that date (picked it, or typed it and moved on) and it
// changed. Its form redraws after, with the box she's moved to still in hand.
function wireDates(root, state, onDate, redraw) {
  let typing = false;
  let was = '';
  let waiting = false;
  const redrawNow = () => {
    waiting = false;
    const k = root.contains(document.activeElement) ? document.activeElement.dataset?.fv : null;
    redraw();
    if (k != null) [...root.querySelectorAll('[data-fv]')].find((el) => el.dataset.fv === k)?.focus();
  };
  const soon = (byPress = false) => {
    if (!waiting) return;
    // She tapped into another date: its picker may be open, so wait until she leaves it.
    if (byPress && isDate(document.activeElement) && root.contains(document.activeElement)) return;
    redrawNow();
  };
  const settle = (el) => {
    if (!el.isConnected) return;
    typing = false;
    const v = tidyTypedDate(el.value);
    if (v !== el.value) el.value = v;
    if (state[el.dataset.fv] !== v && (v || state[el.dataset.fv])) state[el.dataset.fv] = v;
    if (v !== was) {
      was = v;
      if (onDate) { onDate(el.dataset.fv); waiting = true; }
    }
    if (!waiting) return;
    if (pressing) released.push(() => soon(true)); else setTimeout(soon, 0);
  };
  root.addEventListener('focusin', (e) => { if (isDate(e.target)) { was = e.target.value; typing = false; } });
  root.addEventListener('pointerdown', (e) => { if (isDate(e.target)) typing = false; });
  root.addEventListener('keydown', (e) => { if (isDate(e.target) && /^(\d|Backspace|Delete|Arrow(Up|Down))$/.test(e.key)) typing = true; });
  root.addEventListener('change', (e) => { if (isDate(e.target) && !typing && !pickerStaysOpen()) settle(e.target); });
  root.addEventListener('focusout', (e) => { if (isDate(e.target)) settle(e.target); });
}

export function wireForm(root, kit, { redraw, onChange = () => {}, onDate = null }) {
  const { state, ui } = kit;
  wireDates(root, state, onDate, redraw);
  root.addEventListener('input', (e) => {
    const k = e.target.dataset?.fv;
    if (k == null) return;
    state[k] = e.target.value;
    onChange(k, { typing: true });
  });
  root.addEventListener('click', (e) => {
    const b = e.target.closest('[data-fc],[data-fselopen],[data-fsel]');
    if (!b || !root.contains(b)) return;
    if (b.dataset.fselopen != null) {
      ui.selOpen = ui.selOpen === b.dataset.fselopen ? null : b.dataset.fselopen;
      redraw();
      return;
    }
    let k, v, flag;
    if (b.dataset.fsel != null) { k = b.dataset.fsel; v = b.dataset.v; ui.selOpen = null; }
    else [k, v, flag] = b.dataset.fc.split('|');
    if (flag === 'multi') {
      const a = Array.isArray(state[k]) ? [...state[k]] : [];
      const i = a.indexOf(v);
      if (i < 0) a.push(v); else a.splice(i, 1);
      state[k] = a;
    } else if (flag === 'toggle' && String(state[k] ?? '') === v) state[k] = kit.coerce(k, '');
    else state[k] = kit.coerce(k, v);
    onChange(k, {});
    redraw();
  });
}
