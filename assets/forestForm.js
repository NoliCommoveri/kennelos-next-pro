// forestForm.js — the forest look's form pieces (the prototype's fIn, fText, fSel, fChips,
// fSeg, fSwitch, formCard and saveBar; UI Redesign plan §2), for a converted screen's form.
// A form keeps what she types in one plain object (`state`), so a chip tap that redraws the
// screen never loses it. `formKit(state, ui)` gives the pieces bound to that object;
// `wireForm(root, kit, { redraw, onChange, onDate, onLeave, inline })` listens once on the screen:
//   - an input or textarea with data-fv="<key>" writes state[key] as she types (no redraw);
//   - a date box is read once she's done with it, never while she types in it: each digit
//     already makes a date, and a redraw then would put her back at the month (see below);
//   - onLeave(key) is told she's done with any other box she changed; true redraws the form for
//     what depends on it (a cost shows its category), once she's in the next box;
//   - a chip, seg button or switch with data-fc="<key>|<value>[|multi|toggle]" sets the key,
//     then calls onChange(key) and redraws;
//   - a dropdown (D31: every dropdown is hers, never the phone's own picker) opens in the page
//     on its button and closes on a pick, which sets the key the same way.
// What Save still needs is asked beside its field: `kit.missing(problems)` takes a function that
// lists every [key, text] now unanswered, draws each note in its field (`kit.note`), brings the
// first into view and answers true; a note goes as soon as its answer is there, and no new one
// comes before the next Save.
// Leaving a form she has typed or chosen something in asks first (`touch`, `guardLeave` and
// `settleForms` below). Values: data-fc and dropdown values are strings; a key listed in `kit.bools` reads 'true' /
// 'false' as booleans. Every label and value is escaped.
import { esc } from './ui.js';
import { icon } from './icon.js';
import { liveTwin } from './forestPaint.js';
import { tidyTypedDate } from '../data/dateUtils.js';
import { isReadOnly } from '../data/demoMode.js';

export function formKit(state, ui = {}, { bools = [] } = {}) {
  const boolSet = new Set(bools);
  const val = (k) => state[k];
  const str = (v) => (v == null ? '' : String(v));
  const fv = (k) => esc(str(val(k)));
  const pair = (o) => (Array.isArray(o) ? o : [o, o]);
  // The note beside a field Save is waiting on, and the mark on its box.
  const asked = (k) => {
    if (!ui.errs?.[k]) return '';
    const now = ui.problems().find(([x]) => x === k);
    if (now) return ui.errs[k] = now[1];
    delete ui.errs[k];
    return '';
  };
  const note = (k) => { const t = asked(k); return t ? `<span class="stub-note warn" role="alert" data-need="${esc(k)}">${icon('triangle-alert')}<span>${esc(t)}</span></span>` : ''; };
  const bad = (k) => (asked(k) ? ` aria-invalid="true" data-bad="${esc(k)}"` : '');
  const req = (label) => `<span>${esc(label)} <span class="req" aria-label="required">*</span></span>`;

  const fIn = (k, label, { type = 'text', ph = '', hint = '', required = false, max = '', attrs = '' } = {}) =>
    `<label>${required ? req(label) : esc(label)}<input data-fv="${esc(k)}" type="${type}" value="${fv(k)}"${ph ? ` placeholder="${esc(ph)}"` : ''}${max ? ` max="${esc(max)}"` : ''} autocomplete="off"${type === 'number' ? ' inputmode="decimal" step="any"' : ''}${bad(k)} ${attrs}>${hint ? `<small>${esc(hint)}</small>` : ''}${note(k)}</label>`;
  const fText = (k, label, ph = '') => `<label>${esc(label)}<textarea data-fv="${esc(k)}" rows="2"${ph ? ` placeholder="${esc(ph)}"` : ''}${bad(k)}>${fv(k)}</textarea>${note(k)}</label>`;

  // A dropdown: the choice on a button, the list in the page (groups as small headings).
  function pickBox(key, label, cur, opts, attrOf, { aria = '', hint = '', required = false } = {}) {
    const flat = opts.flatMap((o) => (o && o.group ? o.opts : [o])).map(pair);
    const hit = flat.find(([v]) => str(v) === str(cur)) || flat[0] || ['', ''];
    const open = ui.selOpen === key;
    const field = key.replace(/^f:/, '');
    const opt = ([v, t]) => `<button type="button" class="dd-opt one" role="option" ${attrOf(v)} aria-selected="${str(v) === str(hit[0])}"><span class="dd-box">${icon('check')}</span><span class="dd-t">${esc(t)}</span></button>`;
    const list = opts.map((o) => (o && o.group ? `<div class="fsel-g">${esc(o.group)}</div>${o.opts.map((x) => opt(pair(x))).join('')}` : opt(pair(o)))).join('');
    return `<div class="fsel${open ? ' open' : ''}">${label ? `<span class="fsel-l">${required ? req(label) : esc(label)}</span>` : ''}<button type="button" class="fsel-btn" data-fselopen="${esc(key)}" aria-haspopup="listbox" aria-expanded="${open}"${bad(field)}${aria || !label ? ` aria-label="${esc(aria || 'Choose')}"` : ''}><span>${esc(hit[1])}</span>${icon(open ? 'chevron-up' : 'chevron-down')}</button>${open ? `<div class="dd-list" role="listbox">${list}</div>` : ''}${hint ? `<small>${esc(hint)}</small>` : ''}${note(field)}</div>`;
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
    if (list.length === 2 && !multi && !toggle) return `<div class="f-group">${label ? `<div class="group-label">${esc(label)}</div>` : ''}${fSeg(k, list, label)}${note(k)}</div>`;
    const on = (v) => (multi ? (val(k) || []).map(str).includes(str(v)) : str(val(k)) === str(v));
    return `<div class="f-group">${label ? `<div class="group-label">${esc(label)}</div>` : ''}<div class="chips wrap">${list.map(([v, t]) => `<button type="button" class="chip" data-fc="${esc(k)}|${esc(str(v))}${multi ? '|multi' : toggle ? '|toggle' : ''}" aria-pressed="${on(v)}">${esc(t)}</button>`).join('')}</div>${note(k)}</div>`;
  };
  const formCard = (title, inner, sub = '') => `<section class="card app-card">${title ? `<div class="f-head"><h2>${esc(title)}</h2>${sub ? `<span>${esc(sub)}</span>` : ''}</div>` : ''}<div class="form-stack">${inner}</div></section>`;
  const saveBar = (label = 'Save', attr = 'data-save') => `<div class="actions-2"><button type="button" class="btn-2" data-cancel>Cancel</button><button type="button" class="primary-btn" ${attr}>${icon('check')}${esc(label)}</button></div>`;

  // A value as stored: 'true' / 'false' for a boolean key, else the string.
  const coerce = (k, v) => (boolSet.has(k) ? v === 'true' : v);
  return { state, ui, fIn, fText, fSel, fSeg, fSwitch, fChips, formCard, saveBar, pickBox, coerce, note, bad };
}

// --- leaving with something unsaved ---------------------------------------------------------
// Back, Cancel, a tab, a link or search asks "Leave without saving?" when an answer on the page
// differs from how its form opened; an answer put back, or a form only opened, never asks. The
// browser's own back, reload and close show the browser's own question (iPhones have none).
//   - wireForm notes each answer's first value itself; a page that changes one another way
//     (a list she adds to, "Use this contact") calls touch(state, key) before it does;
//   - guardLeave(read) watches what no kit holds: read() gives it as a string;
//   - settleForms() says nothing is waiting any more: after a save, before the page moves on,
//     and when a card inside a page closes. { keep } names answers still unsaved.
const touched = new Map(); // state -> Map(key -> its value as the form opened)
const guards = [];
const asText = (v) => (v == null || v === '' || (Array.isArray(v) && !v.length) ? '' : typeof v !== 'object' ? String(v) : JSON.stringify(Array.isArray(v) && v.every((x) => typeof x !== 'object') ? [...v].sort() : v));

export function touch(state, k) {
  if (!touched.has(state)) touched.set(state, new Map());
  const first = touched.get(state);
  if (!first.has(k)) first.set(k, asText(state[k]));
}
export const isDirty = (state) => [...(touched.get(state) || [])].some(([k, was]) => asText(state[k]) !== was);
export const forget = (state) => { touched.delete(state); watchUnload(); };
export function guardLeave(read) { guards.push({ read, was: read() }); listen(); }
export const unsaved = () => !isReadOnly() && ([...touched.keys()].some(isDirty) || guards.some((g) => g.read() !== g.was));
export function settleForms({ keep = [] } = {}) {
  for (const first of touched.values()) for (const k of [...first.keys()]) if (!keep.includes(k)) first.delete(k);
  for (const g of guards) g.was = g.read();
  for (const ui of noted) ui.errs = {};
  watchUnload();
}
export const askLeave = async () => (await import('./forestAsk.js')).ask({ title: 'Leave without saving?', ok: 'Leave', no: 'Keep editing' });

const onUnload = (e) => { if (unsaved()) { e.preventDefault(); e.returnValue = ''; } };
function watchUnload() {
  if (typeof window === 'undefined') return;
  if (unsaved()) window.addEventListener('beforeunload', onUnload); else window.removeEventListener('beforeunload', onUnload);
}
// What takes her off the page. A card's own Cancel (wireForm's `inline`) only closes the card.
const LEAVES = '[data-cancel],[data-back],[data-go],[data-href],[data-search],a[href]';
const inlineRoots = new Set();
let asking = false, listening = false;
function leaving(e) {
  const b = e.target.closest?.(LEAVES);
  if (!b || b.closest('.ask-back, .sheet-back')) return;
  if (b.localName === 'a' && (b.target === '_blank' || e.ctrlKey || e.metaKey || e.shiftKey || /^(#|mailto:|tel:|sms:)/.test(b.getAttribute('href')))) return;
  if (b.hasAttribute('data-cancel') && [...inlineRoots].some((r) => r.contains(b))) { settleForms(); return; }
  if (!asking && !unsaved()) return;
  e.preventDefault();
  e.stopImmediatePropagation();
  if (asking) return;
  asking = true;
  askLeave().then((yes) => {
    asking = false;
    if (!yes) return;
    settleForms();
    liveTwin(b)?.click();
  }, () => { asking = false; });
}
function listen() {
  if (listening || typeof document === 'undefined') return;
  listening = true;
  window.addEventListener('click', leaving, true);
  for (const t of ['input', 'click']) document.addEventListener(t, () => setTimeout(watchUnload, 0), true);
}

// --- what Save still needs -----------------------------------------------------------------
// Sets kit.missing; the function it returns updates the notes on the page while she types,
// without a redraw. wireForm does it for its form; a page with its own fields calls it.
const noted = new Set();
export function wireNotes(root, kit, redraw) {
  const { ui } = kit;
  noted.add(ui);
  kit.missing = (problems) => {
    ui.problems = problems;
    ui.errs = {};
    for (const [k, text] of problems()) ui.errs[k] ??= text;
    if (!Object.keys(ui.errs).length) return false;
    redraw();
    root.querySelector('[data-need]')?.scrollIntoView({ block: 'center' });
    return true;
  };
  return () => {
    if (!ui.errs || !Object.keys(ui.errs).length) return;
    const now = new Map([...ui.problems()].reverse());
    for (const k of Object.keys(ui.errs)) {
      const at = (a) => root.querySelectorAll(`[${a}="${CSS.escape(k)}"]`);
      if (now.has(k)) { at('data-need').forEach((n) => { n.lastElementChild.textContent = now.get(k); }); continue; }
      delete ui.errs[k];
      at('data-need').forEach((n) => n.remove());
      at('data-bad').forEach((n) => { n.removeAttribute('aria-invalid'); n.removeAttribute('data-bad'); });
    }
  };
}

// --- boxes she's done with ----------------------------------------------------------------
// A redraw waits until she's in the next box, and while a press is down: leaving a box by
// tapping Save mustn't redraw Save away under her finger, which would lose the tap.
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
// changed. Its form redraws after, with the box she's moved to still in hand (forestPaint.js).
function wireBoxes(root, state, { onDate, onLeave, redraw, recheck }) {
  let typing = false;
  let was = '';
  let waiting = false;
  const redrawNow = () => {
    waiting = false;
    redraw();
  };
  const soon = (byPress = false) => {
    if (!waiting) return;
    // She tapped into another date: its picker may be open, so wait until she leaves it.
    if (byPress && isDate(document.activeElement) && root.contains(document.activeElement)) return;
    redrawNow();
  };
  const redrawLater = () => { if (pressing) released.push(() => soon(true)); else setTimeout(soon, 0); };
  const settle = (el) => {
    if (!el.isConnected) return;
    typing = false;
    const v = tidyTypedDate(el.value);
    if (v !== el.value) el.value = v;
    if (state[el.dataset.fv] !== v && (v || state[el.dataset.fv])) { touch(state, el.dataset.fv); state[el.dataset.fv] = v; recheck(); }
    if (v !== was) {
      was = v;
      if (onDate) { onDate(el.dataset.fv); waiting = true; }
    }
    if (waiting) redrawLater();
  };
  root.addEventListener('focusin', (e) => { if (isDate(e.target)) { was = e.target.value; typing = false; } });
  root.addEventListener('pointerdown', (e) => { if (isDate(e.target)) typing = false; });
  root.addEventListener('keydown', (e) => { if (isDate(e.target) && /^(\d|Backspace|Delete|Arrow(Up|Down))$/.test(e.key)) typing = true; });
  root.addEventListener('change', (e) => {
    if (isDate(e.target)) { if (!typing && !pickerStaysOpen()) settle(e.target); return; }
    const k = e.target.dataset?.fv;
    if (k != null && onLeave?.(k)) { waiting = true; redrawLater(); }
  });
  root.addEventListener('focusout', (e) => { if (isDate(e.target)) settle(e.target); });
}

// Returns the notes' own update, for a box the page itself listens to.
export function wireForm(root, kit, { redraw, onChange = () => {}, onDate = null, onLeave = null, inline = false }) {
  const { state, ui } = kit;
  listen();
  if (inline) inlineRoots.add(root);
  const recheck = wireNotes(root, kit, redraw);
  wireBoxes(root, state, { onDate, onLeave, redraw, recheck });
  root.addEventListener('input', (e) => {
    const k = e.target.dataset?.fv;
    if (k == null) return;
    touch(state, k);
    state[k] = e.target.value;
    onChange(k, { typing: true });
    recheck();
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
    touch(state, k);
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
  return recheck;
}
