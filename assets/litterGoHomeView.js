// litterGoHomeView.js — a litter's Go-home (UI Redesign plan Phase 4, batch B; the prototype's
// littersec "gohome" and ghCard), loaded when opened: the ready date, changed in place, then a
// checklist card per sold pup still home, soonest pickup first. The items are
// data/prepPups.readiness (what Kels's "Pups are going home" checks: shots, deworming,
// drop-off date, payments, contract, registration, and the optional ones she ticked there);
// a missing one opens where it's done. Her own editable checklist comes with Setup (Phase 7).
// In Pro her pickup times for the litter are under the cards (assets/pickupTimesPanel.js).
import { goHomeText } from '../data/goHome.js';
import { litterRepo } from '../data/litterRepo.js';
import { editionFlags } from '../data/editionConfig.js';
import { doneText } from '../data/prepPups.js';
import { daysBetween } from '../data/litterCheckin.js';
import { dogName } from '../data/dogRepo.js';
import { REGISTRATION_TYPE, CONTRACT_STATUS, descriptor } from '../data/vocab.js';
import { esc } from './ui.js';
import { icon } from './icon.js';
import { formKit, wireForm, settleForms } from './forestForm.js';
import { toast } from './forestToast.js';

const enc = encodeURIComponent;
const chev = `<span class="chev">${icon('chevron-right')}</span>`;

export async function mountGoHome(ctx) {
  const { screen, paint } = ctx;
  const f = { ready: '' };
  let open = false, list = [];
  const kit = formKit(f, { selOpen: null });
  const read = async () => {
    list = (await ctx.goingHome()).sort((a, b) => String(a.pickupDate || '9').localeCompare(String(b.pickupDate || '9')));
  };
  const note = (x, r) => {
    const l = ctx.D.litter, name = dogName(r.pup);
    switch (x.key) {
      case 'shots': return x.done ? `Given ${ctx.say(x.detail)}` : `Add a vaccination to ${name}`;
      case 'deworm': return x.done ? `Given ${ctx.say(x.detail)}` : `Add a deworming to ${name}`;
      case 'pickup': return x.done ? ctx.wday(x.detail) : 'Set when they come';
      case 'balance': return x.done ? 'Paid in full' : `$${Number(r.statement?.remaining || 0).toLocaleString('en-US')} due`;
      case 'contract': return x.done ? 'Signed' : x.detail ? descriptor(CONTRACT_STATUS, x.detail)?.label || x.detail : 'None yet';
      case 'registration': return x.done ? descriptor(REGISTRATION_TYPE, x.detail).label : 'Not set on the sale';
      case 'chip': return x.done ? x.detail : 'No microchip number yet';
      case 'litter_reg': return x.done ? l.litter_registration_number : 'Not registered yet';
      case 'pup_reg': return x.done ? x.detail : 'Not registered yet';
      default: return x.done ? 'Set' : 'None for this breed yet';
    }
  };
  const goTo = (x, r) => {
    const dog = enc(r.pup.id), lit = enc(ctx.D.litter.id);
    return { shots: `dog-event.html?dog=${dog}&type=vaccination`, deworm: `dog-event.html?dog=${dog}&type=preventative`, pickup: `dog-event.html?dog=${dog}&type=placement`, balance: `sale.html?id=${enc(r.sale.id)}`, contract: r.contracts[0] ? `contract.html?id=${enc(r.contracts[0].id)}` : `sale.html?id=${enc(r.sale.id)}`, registration: `sale.html?id=${enc(r.sale.id)}`, chip: `dog-edit.html?id=${dog}`, pup_reg: `dog-edit.html?id=${dog}`, litter_reg: `litter-edit.html?id=${lit}`, feeding: `litter-edit.html?id=${lit}` }[x.key];
  };
  const card = (r, i) => `<section class="card"><div class="section-h"><h2><button type="button" class="link" data-href="sale.html?id=${enc(r.sale.id)}">${esc(dogName(r.pup))}</button><span class="hub-line" style="font-family:var(--font-body);font-weight:500">${esc([ctx.D.contactName(r.sale.buyer_contact_id), goHomeText({ sale: r.sale, events: ctx.D.pupEvents.filter((e) => e.subject_id === r.pup.id), today: ctx.D.today, fmt: ctx.wday })].filter(Boolean).join(' · '))}</span></h2><span class="fcount">${esc(doneText(r).replace(' done', ''))}</span></div>
    <div class="rows">${r.items.map((x) => `<button type="button" class="row gh-row${x.done ? ' done' : ''}" ${x.key === 'pickup' && editionFlags.waitlist ? `data-pickup="${i}"` : x.done ? 'disabled' : `data-href="${esc(goTo(x, r))}"`}><span class="row-ic ${x.done ? 'green' : 'gray'}">${icon(x.done ? 'circle-check' : 'circle')}</span><span class="row-main"><span class="row-t">${esc(x.label)}</span><span class="row-s">${esc(note(x, r))}</span></span><span class="row-end">${x.done ? '' : chev}</span></button>`).join('')}</div></section>`;
  let panel = null;
  function draw() {
    const l = ctx.D.litter;
    const weeks = l.whelp_date && l.estimated_ready_date ? Math.round(daysBetween(l.whelp_date, l.estimated_ready_date) / 7) : 0;
    paint(`<section class="card hub-head"><div class="hub-reg">Ready to go home ${l.estimated_ready_date ? esc(ctx.wday(l.estimated_ready_date)) : 'not set'}</div><div class="hub-line">${weeks > 0 ? `${weeks} weeks old · ` : ''}${editionFlags.contracts ? 'contracts fill their ready date from this' : 'sales and reminders follow this'}</div>
        ${open ? `<div class="q-edit sa-edit" style="padding:6px 0 0"><div class="form-stack"><div class="dates">${kit.fIn('ready', 'Ready to go home', { type: 'date' })}</div></div><div class="sa-btns"><button type="button" class="chip" data-ready="off">Cancel</button><button type="button" class="chip go" data-ready="save">Save</button></div></div>`
          : `<button type="button" class="set-link" data-ready="on">${icon('calendar-clock')}Change ready date</button>`}</section>
      ${list.map(card).join('') || '<p class="lede">No puppies from this litter are sold and waiting to go home.</p>'}
      ${list.length ? `<button type="button" class="set-link" data-href="kels.html?task=prep-pups&litter=${enc(l.id)}">${icon('sparkles')}Get them ready with Kels</button>` : ''}`);
    if (panel) screen.appendChild(panel);
  }
  async function pickup(i) {
    const r = list[i];
    if (!r || ctx.readOnly()) return;
    const { setPickupDialog } = await import('./setPickupDialog.js');
    if (await setPickupDialog({ saleId: r.sale.id, name: dogName(r.pup) })) { await ctx.refresh(); await read(); draw(); }
  }
  wireForm(screen, kit, { redraw: draw });
  screen.addEventListener('click', async (e) => {
    const b = e.target.closest('button');
    if (!b || !screen.contains(b)) return;
    if (b.dataset.pickup) { pickup(Number(b.dataset.pickup)).catch((err) => toast(err.message || String(err))); return; }
    if (!b.dataset.ready) return;
    if (b.dataset.ready !== 'save') { settleForms(); open = b.dataset.ready === 'on'; f.ready = ctx.D.litter.estimated_ready_date || ''; draw(); return; }
    if (ctx.readOnly()) return;
    const opens = ctx.D.litter.accept_deposits_date;
    if (kit.missing(() => (!f.ready ? [['ready', 'Add the date']] : opens && f.ready < opens ? [['ready', 'That’s before deposits open']] : []))) return;
    try { await litterRepo.update(ctx.D.litter.id, { estimated_ready_date: f.ready }); await ctx.refresh(); await read(); } catch (err) { toast(err.message || String(err)); return; }
    settleForms();
    open = false;
    draw();
    toast('Saved');
  });
  await read();
  draw();
  if (editionFlags.waitlist) {
    const el = document.createElement('div');
    const { renderPickupTimesPanel } = await import('./pickupTimesPanel.js');
    const show = async () => {
      await renderPickupTimesPanel({ mount: el, litter: ctx.D.litter, onChange: async () => { await ctx.refresh(); await read(); await show(); draw(); } });
      el.querySelectorAll(':scope > .card').forEach((c) => c.classList.add('app-card'));
    };
    await show();
    panel = el;
    draw();
  }
}
