// forestMenu.js — a sheet of choices in the forest look (the prototype's openMenu): a title,
// an optional line, then a row per choice. `menu({ title, lede, rows })` resolves the tapped
// row's `value`, or null for Close, a tap outside or Escape. A row: { value, icon, tone,
// title, sub, group } (a `group` starts a small heading above that row). Every text is escaped.
import { esc } from './ui.js';
import { icon } from './icon.js';

export function menu({ title, lede = '', rows = [] }) {
  const host = document.getElementById('app') || document.body;
  const box = document.createElement('div');
  const row = (r, i) => `${r.group ? `<div class="group-label">${esc(r.group)}</div>` : ''}<button type="button" class="row" data-pick="${i}"><span class="row-ic ${esc(r.tone || '')}">${icon(r.icon || 'chevron-right')}</span><span class="row-main"><span class="row-t">${esc(r.title)}</span>${r.sub ? `<span class="row-s">${esc(r.sub)}</span>` : ''}</span></button>`;
  box.innerHTML = `<div class="sheet-back" data-sclose><div class="sheet menu-sheet" role="dialog" aria-modal="true" aria-label="${esc(title)}"><div class="sheet-h"><h2>${esc(title)}</h2><button type="button" class="ghost" data-sclose>${icon('x')}Close</button></div>${lede ? `<p class="lede">${esc(lede)}</p>` : ''}<section class="card"><div class="rows">${rows.map(row).join('')}</div></section></div></div>`;
  host.appendChild(box);
  const back = box.firstElementChild;
  back.querySelector('[data-pick]')?.focus();
  return new Promise((resolve) => {
    const done = (v) => { document.removeEventListener('keydown', key); box.remove(); resolve(v); };
    const key = (e) => { if (e.key === 'Escape') done(null); };
    document.addEventListener('keydown', key);
    back.addEventListener('click', (e) => {
      const b = e.target.closest('[data-pick]');
      if (b) done(rows[Number(b.dataset.pick)].value);
      else if (e.target === back || e.target.closest('.sheet-h [data-sclose]')) done(null);
    });
  });
}
