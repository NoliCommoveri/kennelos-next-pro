// filterSheet.js — one filter bar and sheet for every list in the forest look (UI Redesign
// plan §3.1 and Phase 8; the prototype's filterBar, openSheet and renderSheet). Phase 3 uses
// it on the dog lists.
//
// The bar: a search box, Filter (or Sort & filter) with how many are set, an optional List /
// Tiles switch, then a chip per filter set (tap to clear) and "N of M shown". The sheet:
// the date range and any list that grows with her records (dams, sires…) as dropdowns,
// short fixed choices as chips, Clear all and Show results.
//
// createFilter({ key, def, view }) → { state, apply(items), barHtml({ shown, total, placeholder }),
// openSheet(items), handle(event) }. `def` is { date: label|null, dd: [group…], sorts: [[key, label,
// compare]…] (optional; the first is the default, and the button then reads Sort & filter),
// get: { group: (item) → value|[values], date: (item) → 'YYYY-MM-DD' }, text: (item) → words,
// today }.
// `onChange` redraws the list.
import { esc } from './ui.js';
import { icon } from './icon.js';
import { getListState, setListState, blankFilter } from '../data/listState.js';
import { rangeOf } from '../data/dogLists.js';

export const RANGES = [['all', 'Any time'], ['7', 'Last 7 days'], ['30', 'Last 30 days'], ['90', 'Last 90 days'], ['year', 'This year'], ['last', 'Last year'], ['custom', 'Custom']];
const NONE = /^(Not entered|None)$/;
const short = (iso) => (iso ? new Date(`${iso}T12:00:00`).toLocaleDateString('en-US', { month: 'short', day: 'numeric' }) : '…');
const uniq = (a) => [...new Set(a)];
const asList = (v) => (Array.isArray(v) ? v : [v]);

export function createFilter({ key, def, onChange, view = false, host = document.getElementById('app') }) {
  const st = getListState(key);
  const save = () => setListState(key, st);
  let sheet = null; // { draft, dd, ddq, items }
  const sheetHost = document.createElement('div');
  sheetHost.id = 'sheet';
  host.appendChild(sheetHost);

  const sortOf = (f = st.f) => def.sorts && (def.sorts.find((x) => x[0] === f.sort) || def.sorts[0]);
  const sortSet = (f = st.f) => Boolean(def.sorts && f.sort && f.sort !== def.sorts[0][0]);
  const activeCount = () => (st.f.range !== 'all' ? 1 : 0) + (sortSet() ? 1 : 0) + Object.values(st.f.sel).reduce((n, v) => n + v.length, 0);

  function apply(items) {
    const q = st.q.trim().toLowerCase();
    const [from, to] = rangeOf(st.f, def.today);
    const srt = sortOf();
    const out = items.filter((it) => {
      if (q && !q.split(/\s+/).every((w) => def.text(it).toLowerCase().includes(w))) return false;
      if (def.date && (from || to)) { const d = def.get.date(it); if (!d || (from && d < from) || (to && d > to)) return false; }
      for (const [g, vals] of Object.entries(st.f.sel)) {
        if (!vals.length || !def.get[g]) continue;
        if (!asList(def.get[g](it)).some((x) => vals.includes(x))) return false;
      }
      return true;
    });
    return srt ? out.sort(srt[2]) : out;
  }
  // Whether the filters themselves ask for archived records (Show › Archived).
  const archivedAsked = () => (st.f.sel.Show || []).length > 0;

  function barHtml({ shown, total, placeholder = 'Search' } = {}) {
    const n = activeCount(), chips = [];
    if (sortSet()) chips.push(`<button type="button" class="fchip" data-unf="sort">${esc(sortOf()[1])}${icon('x')}</button>`);
    if (st.f.range !== 'all') chips.push(`<button type="button" class="fchip" data-unf="date">${esc(st.f.range === 'custom' ? `${short(st.f.from)} – ${short(st.f.to)}` : RANGES.find((r) => r[0] === st.f.range)[1])}${icon('x')}</button>`);
    Object.entries(st.f.sel).forEach(([g, vals]) => vals.forEach((v) => chips.push(`<button type="button" class="fchip" data-unf="${esc(g)}|${esc(v)}">${esc(v)}${icon('x')}</button>`)));
    const sw = view ? `<span class="vswitch" role="group" aria-label="View">${[['list', 'list', 'List'], ['tiles', 'layout-grid', 'Tiles']].map(([v, ic, l]) => `<button type="button" data-view="${v}" aria-pressed="${view.get() === v}" aria-label="${l}" title="${l}">${icon(ic)}</button>`).join('')}</span>` : '';
    return `<div class="fbar">
    <div class="fbar-top"><label>${icon('search')}<input id="q-${esc(key)}" data-q type="search" placeholder="${esc(placeholder)}" value="${esc(st.q)}"></label>
    <button type="button" class="fbtn${n ? ' on' : ''}" data-filter aria-label="${def.sorts ? 'Sort and filter' : 'Filter'}">${icon('sliders-horizontal')}${def.sorts ? 'Sort &amp; filter' : 'Filter'}${n ? `<span class="n">${n}</span>` : ''}</button>${sw}</div>
    ${chips.length || st.q ? `<div class="fchips">${chips.join('')}${shown != null ? `<span class="fcount">${shown} of ${total} shown</span>` : ''}</div>` : ''}
  </div>`;
  }

  // --- the sheet ------------------------------------------------------------------------------
  function ddBox(g, label, value, open, inner) {
    return `<div class="dd${open ? ' open' : ''}"><h3 id="dd-h-${esc(g)}">${esc(label)}</h3>
    <button type="button" class="dd-btn${value.on ? ' on' : ''}" data-dd="${esc(g)}" aria-expanded="${open}" aria-labelledby="dd-h-${esc(g)}">${value.text}${icon(open ? 'chevron-up' : 'chevron-down')}</button>
    ${open ? `<div class="dd-list">${inner}</div>` : ''}</div>`;
  }
  function renderSheet() {
    if (!sheet) { sheetHost.innerHTML = ''; return; }
    const { draft, dd, ddq = '', items } = sheet;
    const count = (g, o) => items.filter((it) => asList(def.get[g](it)).includes(o)).length;
    const groups = Object.keys(def.get).filter((g) => g !== 'date').map((g) => {
      const opts = uniq(items.flatMap((it) => asList(def.get[g](it)))).filter(Boolean).sort((a, b) => (NONE.test(a) ? 1 : NONE.test(b) ? -1 : a.localeCompare(b)));
      const sel = draft.sel[g] || [];
      if (!(def.dd || []).includes(g)) return `<div><h3>${esc(g)}</h3><div class="chips">${opts.map((o) => `<button type="button" class="chip" data-sg="${esc(g)}|${esc(o)}" aria-pressed="${sel.includes(o)}">${esc(o)}</button>`).join('')}</div></div>`;
      const open = dd === g, q = ddq.trim().toLowerCase();
      const shown = open && q ? opts.filter((o) => o.toLowerCase().includes(q)) : opts;
      const any = `Any ${g.toLowerCase()}`;
      const text = !sel.length ? any : sel.length <= 2 ? sel.map(esc).join(', ') : `${esc(sel[0])} and ${sel.length - 1} more`;
      const inner = `${opts.length > 8 ? `<label class="dd-find">${icon('search')}<input id="dd-q" data-ddq type="search" placeholder="Find" value="${esc(ddq)}" autocomplete="off" aria-label="Find in ${esc(g.toLowerCase())}"></label>` : ''}
      <div role="listbox" aria-multiselectable="true" aria-label="${esc(g)}">${shown.map((o) => `<button type="button" class="dd-opt" role="option" data-sg="${esc(g)}|${esc(o)}" aria-selected="${sel.includes(o)}"><span class="dd-box">${icon('check')}</span><span class="dd-t">${esc(o)}</span><span class="n">${count(g, o)}</span></button>`).join('') || '<p class="lede dd-none">None match.</p>'}</div>
      <div class="dd-foot"><button type="button" class="link" data-ddclear="${esc(g)}"${sel.length ? '' : ' disabled'}>${esc(any)}</button><button type="button" class="link" data-dd="${esc(g)}">Done</button></div>`;
      return ddBox(g, g, { text, on: sel.length }, open, inner);
    }).join('');
    const rangeText = draft.range === 'custom' ? `${short(draft.from)} to ${short(draft.to)}` : RANGES.find((r) => r[0] === draft.range)[1];
    const dateBox = def.date ? `${ddBox('date', def.date, { text: esc(rangeText), on: draft.range !== 'all' }, dd === 'date', `<div role="listbox" aria-label="${esc(def.date)}">${RANGES.map(([v, l]) => `<button type="button" class="dd-opt one" role="option" data-sr="${v}" aria-selected="${draft.range === v}"><span class="dd-box">${icon('check')}</span><span class="dd-t">${l}</span></button>`).join('')}</div>`)}
      ${draft.range === 'custom' ? `<div class="dates"><label>From<input type="date" id="sf-from" value="${esc(draft.from)}"></label><label>To<input type="date" id="sf-to" value="${esc(draft.to)}"></label></div>` : ''}` : '';
    const sortBox = def.sorts ? `<div>${ddBox('sort', 'Sort', { text: esc(sortOf(draft)[1]), on: sortSet(draft) }, dd === 'sort', `<div role="listbox" aria-label="Sort">${def.sorts.map(([v, l]) => `<button type="button" class="dd-opt one" role="option" data-ssort="${esc(v)}" aria-selected="${sortOf(draft)[0] === v}"><span class="dd-box">${icon('check')}</span><span class="dd-t">${esc(l)}</span></button>`).join('')}</div>`)}</div>` : '';
    sheetHost.innerHTML = `<div class="sheet-back" data-sclose><div class="sheet" role="dialog" aria-label="Filters">
    <div class="sheet-h"><h2>${def.sorts ? 'Sort and filter' : 'Filter'}</h2><button type="button" class="ghost" data-sclose>${icon('x')}Close</button></div>
    ${sortBox}
    ${dateBox ? `<div>${dateBox}</div>` : ''}
    ${groups}
    <div class="sheet-foot"><button type="button" class="btn-2" data-sreset>Clear all</button><button type="button" class="primary-btn" data-sapply>${icon('check')}Show results</button></div>
  </div></div>`;
    sheetHost.querySelector('#dd-q')?.focus();
  }
  function openSheet(items) { sheet = { draft: JSON.parse(JSON.stringify(st.f)), items }; renderSheet(); }
  function closeSheet() { sheet = null; renderSheet(); }

  sheetHost.addEventListener('click', (e) => {
    if (!sheet) return;
    const t = e.target;
    if (t.matches('.sheet-back') || t.closest('.sheet-h [data-sclose]')) { closeSheet(); return; }
    const b = t.closest('button');
    if (!b) return;
    const d = sheet.draft;
    if (b.dataset.dd) { sheet.dd = sheet.dd === b.dataset.dd ? null : b.dataset.dd; sheet.ddq = ''; }
    else if (b.dataset.ssort) { d.sort = b.dataset.ssort; sheet.dd = null; }
    else if (b.dataset.sr) { d.range = b.dataset.sr; if (d.range !== 'custom') sheet.dd = null; }
    else if (b.dataset.sg) { const [g, v] = b.dataset.sg.split('|'); const cur = d.sel[g] || []; d.sel[g] = cur.includes(v) ? cur.filter((x) => x !== v) : [...cur, v]; }
    else if (b.dataset.ddclear) d.sel[b.dataset.ddclear] = [];
    else if (b.hasAttribute('data-sreset')) sheet.draft = blankFilter();
    else if (b.hasAttribute('data-sapply')) {
      Object.keys(d.sel).forEach((g) => { if (!d.sel[g].length) delete d.sel[g]; });
      st.f = d; save(); closeSheet(); onChange(); return;
    } else return;
    renderSheet();
  });
  sheetHost.addEventListener('input', (e) => {
    if (!sheet) return;
    if (e.target.matches('[data-ddq]')) { sheet.ddq = e.target.value; const pos = e.target.selectionStart; renderSheet(); const i = sheetHost.querySelector('#dd-q'); if (i) i.setSelectionRange(pos, pos); }
    else if (e.target.id === 'sf-from') sheet.draft.from = e.target.value;
    else if (e.target.id === 'sf-to') sheet.draft.to = e.target.value;
  });
  document.addEventListener('keydown', (e) => { if (sheet && e.key === 'Escape') closeSheet(); });

  // The bar's own taps and typing, from the page's listeners. → true when it was the bar's.
  function handle(e) {
    if (e.type === 'input' && e.target.matches?.('[data-q]')) {
      st.q = e.target.value; save();
      const pos = e.target.selectionStart;
      onChange();
      const i = document.getElementById(`q-${key}`);
      if (i) { i.focus(); i.setSelectionRange(pos, pos); }
      return true;
    }
    if (e.type !== 'click') return false;
    const b = e.target.closest('[data-filter], [data-unf], [data-view]');
    if (!b) return false;
    if (b.hasAttribute('data-filter')) openSheet(sheetItems());
    else if (b.dataset.view) { view.set(b.dataset.view); onChange(); }
    else {
      const u = b.dataset.unf;
      if (u === 'date') Object.assign(st.f, { range: 'all', from: '', to: '' });
      else if (u === 'sort') st.f.sort = '';
      else { const [g, v] = u.split('|'); st.f.sel[g] = (st.f.sel[g] || []).filter((x) => x !== v); if (!st.f.sel[g].length) delete st.f.sel[g]; }
      save(); onChange();
    }
    return true;
  }
  let sheetItems = () => [];
  return {
    state: st, save, apply, barHtml, handle, archivedAsked,
    setSheetItems(fn) { sheetItems = fn; }
  };
}
