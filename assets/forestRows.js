// forestRows.js — the prototype's small building blocks for a forest screen's lists (UI
// Redesign plan §3.1; the prototype's row, empty, primary, setLink and the "+ New" header of
// §5.7 item 23), as markup. Every value passed in as text is escaped here; `extra`, `end` and
// `html` parts are markup the caller built (and escaped) itself.
//   row({ icon, tone, title, sub, href, attr, extra, end })  one tappable row (data-href)
//   rows(list)            a card of rows ('' for none)
//   group(label, rowsHtml, { add, addLabel })  a group label (with + New) and its card
//   empty(icon, text, { btn, href })  the empty state, with its one add
//   primary(label, href, ic)  the screen's primary button
//   setLink(label, href, ic)  a quiet link under a card
//   pill([text, tone])
import { esc } from './ui.js';
import { icon } from './icon.js';

const chev = `<span class="chev">${icon('chevron-right')}</span>`;

export const pill = (p) => (p && p[0] ? `<span class="pill ${esc(p[1] || 'gray')}">${esc(p[0])}</span>` : '');

export const row = ({ icon: ic = '', tone = '', title, sub = '', href = '', attr = '', extra = '', end = '' }) =>
  `<button type="button" class="row" ${href ? `data-href="${esc(href)}"` : ''} ${attr}>${ic ? `<span class="row-ic ${esc(tone)}">${icon(ic)}</span>` : ''}<span class="row-main"><span class="row-t">${esc(title)}${extra}</span>${sub ? `<span class="row-s">${esc(sub)}</span>` : ''}</span><span class="row-end">${end}${chev}</span></button>`;

export const rows = (list) => (list.length ? `<section class="card"><div class="rows">${list.join('')}</div></section>` : '');

export function group(label, rowsHtml, { add = '', addLabel = '' } = {}) {
  const head = add
    ? `<div class="label-row"><div class="group-label">${esc(label)}</div><button type="button" class="set-link" data-href="${esc(add)}" aria-label="${esc(addLabel || `New ${label.toLowerCase()}`)}">${icon('plus')}New</button></div>`
    : `<div class="group-label">${esc(label)}</div>`;
  if (!rowsHtml && !add) return '';
  return `${head}${rowsHtml ? `<section class="card"><div class="rows">${rowsHtml}</div></section>` : ''}`;
}

export const empty = (ic, text, { btn = '', href = '' } = {}) =>
  `<section class="card empty">${icon(ic)}<p>${esc(text)}</p>${btn ? `<button type="button" class="primary-btn" data-href="${esc(href)}">${icon('plus')}${esc(btn)}</button>` : ''}</section>`;

export const primary = (label, href, ic = 'plus') => `<button type="button" class="primary-btn" data-href="${esc(href)}">${icon(ic)}${esc(label)}</button>`;

export const setLink = (label, href, ic = 'settings') => `<button type="button" class="set-link" data-href="${esc(href)}">${icon(ic)}${esc(label)}</button>`;

export const fmtDate = (iso, opt = { month: 'short', day: 'numeric', year: 'numeric' }) => (/^\d{4}-\d{2}-\d{2}$/.test(iso || '') ? new Date(`${iso}T12:00:00`).toLocaleDateString('en-US', opt) : '');
export const shortDate = (iso) => fmtDate(iso, { month: 'short', day: 'numeric' });
