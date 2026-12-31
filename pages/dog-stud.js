// dog-stud.js — a male's At stud setting in the forest look (UI Redesign plan Phase 3; the
// prototype's dogsec "stud", the owner's decision 2026-11-25): whether he's offered to outside
// females and, if so, his fee, how he's available (Natural, Chilled, Frozen) and who he's open
// to; then his bookings (live's stud services on him), each opening its record. Saving writes
// `Dog.at_stud` ({ offered, fee, how[], open_to }; data/dogLists.js reads it). Turning it off
// keeps the bookings he has. Add booking (+ New on Bookings) opens a new stud service with
// him filled in (Redesign plan §5.7 item 17). Only her Active breeding males have the setting.
import { dogRepo } from '../data/dogRepo.js';
import { contactRepo } from '../data/contactRepo.js';
import { studServiceRepo } from '../data/studServiceRepo.js';
import { STUD_HOW, STUD_OPEN_TO, STUD_PILL } from '../data/dogLists.js';
import { esc, param } from '../assets/ui.js';
import { repaint } from '../assets/forestPaint.js';
import { icon } from '../assets/icon.js';
import { formKit, guardLeave, settleForms, wireNotes } from '../assets/forestForm.js';
import { toast, toastNext } from '../assets/forestToast.js';
import { redrawAppbar, shellBack } from '../nav.js';

const screen = document.getElementById('screen');
const errorBox = document.getElementById('page-error');
const chev = `<span class="chev">${icon('chevron-right')}</span>`;
const plural = (n, one) => `${n} ${n === 1 ? one : `${one}s`}`;
const fmt = (iso) => (iso ? new Date(`${iso}T12:00:00`).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }) : '');
const LIVE = ['arranged', 'in_progress'];

function showError(msg) {
  errorBox.hidden = false;
  errorBox.innerHTML = `<div class="stub-note warn">${icon('circle-alert')}<span>${esc(msg)}</span></div>`;
}
const paint = (html) => repaint(screen, html);

let dog = null, bookings = [], names = new Map();
let form = null; // { on, fee, how[], who }
const kit = formKit({}, {});

const addBooking = () => `stud-service.html?new=1&dog=${encodeURIComponent(dog.id)}`;

function draw() {
  const nb = bookings.filter((b) => LIVE.includes(b.status)).length;
  const sw = `<div class="f-switch"><span>Offered to outside females</span><button type="button" class="switch" role="switch" aria-checked="${form.on}" aria-label="Offered to outside females" data-on></button></div>`;
  const fields = form.on
    ? `<label>Stud fee<input data-fee type="number" value="${esc(form.fee)}" autocomplete="off" inputmode="decimal" step="any"${kit.bad('fee')}>${kit.note('fee')}</label>
       <div class="f-group"><div class="group-label">How he’s available</div><div class="chips wrap">${STUD_HOW.map((h) => `<button type="button" class="chip" data-how="${h.value}" aria-pressed="${form.how.includes(h.value)}">${esc(h.label)}</button>`).join('')}</div>${kit.note('how')}</div>
       <div class="f-group"><div class="group-label">Open to</div><span class="seg" role="group" aria-label="Open to">${STUD_OPEN_TO.map((o) => `<button type="button" data-who="${o.value}" aria-pressed="${form.who === o.value}">${esc(o.label)}</button>`).join('')}</span></div>`
    : `<p class="f-hint">${nb ? `His ${plural(nb, 'booking')} carry on. ` : ''}Turn on to share him, list him on your profile and take bookings.</p>`;
  const rows = bookings.map((b) => {
    const her = names.get(b.partner_dog_id) || 'Female', who = names.get(b.partner_contact_id) || '';
    const p = STUD_PILL[b.status];
    const when = b.sent_date || '';
    return `<button type="button" class="row" data-href="stud-service.html?id=${encodeURIComponent(b.id)}"><span class="row-ic${b.status === 'arranged' ? ' amber' : b.status === 'failed' ? ' gray' : ''}">${icon(b.status === 'arranged' ? 'truck' : b.status === 'failed' ? 'x' : 'concierge-bell')}</span><span class="row-main"><span class="row-t">${esc(her)}${p ? `<span class="pill ${p[1]}">${esc(p[0])}</span>` : ''}</span><span class="row-s">${esc([who, when && fmt(when)].filter(Boolean).join(' · '))}</span></span><span class="row-end">${chev}</span></button>`;
  }).join('');
  paint(`<section class="card app-card"><div class="form-stack">${sw}${fields}</div></section><div class="actions-2"><button type="button" class="btn-2" data-cancel>Cancel</button><button type="button" class="primary-btn" data-save>${icon('check')}Save</button></div>
    ${rows ? `<div class="label-row"><div class="group-label">Bookings</div><button type="button" class="set-link" data-href="${esc(addBooking())}" aria-label="New booking">${icon('plus')}New</button></div><section class="card"><div class="rows">${rows}</div></section>`
    : `<section class="card"><div class="rows"><button type="button" class="row" data-href="${esc(addBooking())}"><span class="row-ic">${icon('plus')}</span><span class="row-main"><span class="row-t">Add booking</span><span class="row-s">A female coming to him, or his semen going out</span></span><span class="row-end">${chev}</span></button></div></section>`}`);
}

async function save() {
  const name = dog.call_name || dog.registered_name || 'He';
  let at;
  if (form.on) {
    if (kit.missing(() => [...(Number(form.fee) > 0 ? [] : [['fee', 'Add his stud fee']]), ...(form.how.length ? [] : [['how', 'Pick how he’s available']])])) return;
    at = { offered: true, fee: Number(form.fee), how: form.how, open_to: form.who };
  } else at = { ...(dog.at_stud || {}), offered: false };
  try {
    await dogRepo.update(dog.id, { at_stud: at });
  } catch (e) { toast(e.message || String(e)); return; }
  settleForms();
  toastNext(form.on ? `${name} is offered at stud` : `${name} is no longer offered`);
  shellBack(`dog.html?id=${encodeURIComponent(dog.id)}`);
}

screen.addEventListener('click', (e) => {
  const b = e.target.closest('button');
  if (!b || !screen.contains(b)) return;
  if (b.hasAttribute('data-on')) { form.on = !form.on; draw(); }
  else if (b.dataset.how) { const v = b.dataset.how; form.how = form.how.includes(v) ? form.how.filter((x) => x !== v) : [...form.how, v]; draw(); }
  else if (b.dataset.who) { form.who = b.dataset.who; draw(); }
  else if (b.hasAttribute('data-save')) save();
  else if (b.hasAttribute('data-cancel')) shellBack(`dog.html?id=${encodeURIComponent(dog.id)}`);
  else if (b.dataset.href) location.href = b.dataset.href;
});
screen.addEventListener('input', (e) => { if (e.target.matches('[data-fee]')) { form.fee = e.target.value; recheck(); } });
const recheck = wireNotes(screen, kit, draw);

async function main() {
  const id = param('id');
  dog = id ? await dogRepo.getById(id) : null;
  if (!dog) { showError('That dog isn’t in your records.'); return; }
  const [studs, contacts, dogs] = await Promise.all([studServiceRepo.getAll(), contactRepo.getAll({ includeArchived: true }), dogRepo.getAll({ includeArchived: true, includePedigreeOnly: true })]);
  bookings = studs.filter((s) => s.our_dog_id === dog.id).sort((a, b) => String(b.sent_date || b.created_at || '').localeCompare(String(a.sent_date || a.created_at || '')));
  contacts.forEach((c) => names.set(c.id, c.name || ''));
  dogs.forEach((d) => names.set(d.id, d.call_name || d.registered_name || ''));
  const s = dog.at_stud || {};
  form = { on: Boolean(s.offered), fee: s.fee != null ? String(s.fee) : '', how: Array.isArray(s.how) && s.how.length ? [...s.how] : ['natural'], who: s.open_to === 'any' ? 'any' : 'approved' };
  screen.dataset.shellSub = dog.call_name || dog.registered_name || '';
  redrawAppbar();
  draw();
  guardLeave(() => JSON.stringify({ ...form, how: [...form.how].sort() }));
}

main().catch((e) => showError(e.message || String(e)));
