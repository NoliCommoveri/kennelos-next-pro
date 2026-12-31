// litterCareView.js — a litter's Puppy care (UI Redesign plan Phase 4, batch C; the
// prototype's careScreen and S.litcare; rules in data/litterCare.js), loaded when opened.
// litter.html?s=care: a tile per kind of care for the pups at home, then what's been done for
// the litter. &k=<kind>: that kind's form, typed once and saved as one entry per pup: weights
// in pounds and ounces with AM or PM (a pup not gaining is named), shots with when they're
// next due and a reminder, a vet visit with its cost per pup, microchip numbers, and so on.
import { eventRepo } from '../data/eventRepo.js';
import { expenseRepo } from '../data/expenseRepo.js';
import { dogRepo, dogName } from '../data/dogRepo.js';
import { lastWeights, eventOz } from '../data/litterCheckin.js';
import { weighedLine } from '../data/homeStages.js';
import { CARE_TILES, careWrites, careProblems, careLog, notGaining, fmtOz } from '../data/litterCare.js';
import { lookOf } from '../data/eventKinds.js';
import { VACCINE_CHOICES, VACCINE_NEXT_DUE, SCREENING_TESTS, SCREENING_RESULTS } from '../data/vocab.js';
import { esc, param } from './ui.js';
import { icon } from './icon.js';
import { formKit, wireForm, settleForms } from './forestForm.js';
import { row, rows, empty, pill } from './forestRows.js';
import { menu } from './forestMenu.js';
import { toast, toastNext } from './forestToast.js';
import { redrawAppbar, shellBack } from '../nav.js';

const enc = encodeURIComponent;
const DEWORMERS = ['Pyrantel', 'Fenbendazole (Panacur)', 'Ponazuril', 'Revolution'];
const sexPill = (d) => (d.sex === 'male' ? pill(['Male', 'blue']) : d.sex === 'female' ? pill(['Female', 'violet']) : '');

export async function mountCare(ctx) {
  const kind = param('k');
  if (kind && kind !== 'more' && CARE_TILES[kind]) await mountForm(ctx, kind); else drawTiles(ctx);
}

function drawTiles(ctx) {
  const { home, pups, pupEvents, litter: l, today } = ctx.D;
  const weights = lastWeights(pupEvents);
  const weighed = weighedLine(home.map((d) => weights.get(d.id)?.date || ''), today, ctx.say);
  const sub = (k, t) => (k === 'weigh' ? weighed || 'Not weighed yet' : k === 'chip' ? `${home.filter((d) => d.microchip_id).length} of ${home.length} chipped` : t.sub);
  const log = careLog(pupEvents).slice(0, 30);
  const who = (g) => { const ids = [...new Set(g.events.map((e) => e.subject_id))]; return ids.length >= pups.length ? `All ${ids.length}` : ids.map((id) => ctx.D.nameOf(id)).join(', '); };
  const more = (g) => {
    if (g.type !== 'weight_check') return '';
    const oz = g.events.map(eventOz).filter((x) => x != null);
    return oz.length ? `${fmtOz(Math.min(...oz))} – ${fmtOz(Math.max(...oz))}` : '';
  };
  if (!home.length && !log.length) { ctx.paint(empty('stethoscope', 'No puppies at home.')); return; }
  ctx.paint(`<p class="lede">${home.length ? `For the ${home.length} pup${home.length > 1 ? 's' : ''} at home. Typed once, saved on each pup.` : 'No puppies at home.'}</p>
    ${home.length ? `<div class="sec-grid">${Object.entries(CARE_TILES).map(([k, t]) => `<button type="button" class="sec-tile" data-href="${esc(k === 'more' ? `dog-event.html?litter=${enc(l.id)}` : `${ctx.href('care')}&k=${k}`)}">${icon(t.icon)}<b>${esc(t.title)}</b><span>${esc(sub(k, t))}</span></button>`).join('')}</div>` : ''}
    ${log.length ? `<div class="group-label">Done for the litter</div>${rows(log.map((g, i) => { const [ic, tone] = lookOf(g.type); return row({ icon: ic, tone, title: g.title, sub: [ctx.say(g.date), g.events[0].details?.time_of_day || '', who(g), more(g)].filter(Boolean).join(' · '), attr: `data-log="${i}"` }); }))}` : ''}`);
  ctx.screen.addEventListener('click', async (e) => {
    const b = e.target.closest('[data-log]');
    const g = b && log[Number(b.dataset.log)];
    if (!g) return;
    const go = await menu({ title: g.title, lede: 'One entry per pup. Open one to change it.', rows: g.events.map((x) => ({ value: `dog-event.html?dog=${enc(x.subject_id)}&id=${enc(x.id)}`, icon: 'paw-print', title: ctx.D.nameOf(x.subject_id), sub: x.event_type === 'weight_check' ? fmtOz(eventOz(x)) : '' })) });
    if (go) location.href = go;
  });
}

async function mountForm(ctx, kind) {
  const { screen, paint } = ctx;
  const { home, contacts, today } = ctx.D;
  const t = CARE_TILES[kind];
  Object.assign(screen.dataset, { shellTitle: t.title });
  redrawAppbar();
  if (!home.length) { paint(empty(t.icon, 'No puppies at home.')); return; }
  const last = lastWeights(ctx.D.pupEvents);
  const f = { d: today, pups: home.map((d) => d.id), ampm: new Date().getHours() < 12 ? 'AM' : 'PM', reason: 'Puppy exam', vax: [], next: '3w', remind: 'yes', tests: [], product: '', vet: '' };
  const ui = { selOpen: null };
  const kit = formKit(f, ui);
  const vets = contacts.filter((c) => !c.is_archived && (c.contact_type || []).includes('vet'));
  if (vets.length === 1 && kind === 'vet') f.vet = vets[0].id;
  const vetField = () => (vets.length ? kit.fSel('vet', 'Vet', [['', 'Not set'], ...vets.map((c) => [c.id, c.name])]) : kit.fIn('newVet', 'Vet', { hint: 'Added to People' }));
  const who = () => `<section class="card app-card">${kit.fChips('pups', 'Puppies', home.map((d) => [d.id, dogName(d)]), { multi: true })}</section>`;
  const num = (k, name, unit) => `<label><input data-fv="${esc(k)}" type="number" inputmode="decimal" min="0" step="any" value="${esc(f[k] ?? '')}" aria-label="${esc(name)} ${unit === 'lb' ? 'pounds' : 'ounces'}"${kit.bad(`w_${k.slice(3)}`)}><span>${unit}</span></label>`;
  const chosen = () => home.filter((d) => f.pups.includes(d.id));
  function fields() {
    if (kind === 'weigh') return `<p class="lede">Leave a pup’s boxes empty to skip it.</p>${kit.note('weigh')}<section class="card"><div class="rows">${home.map((d) => `<div class="row weigh-row lboz" style="cursor:default"><span class="row-main"><span class="row-t">${esc(dogName(d))}${sexPill(d)}</span><span class="row-s">${last.get(d.id) ? `Last ${esc(fmtOz(last.get(d.id).oz))}` : 'Not weighed yet'}</span>${kit.note(`w_${d.id}`)}</span><span class="row-end">${num(`wl_${d.id}`, dogName(d), 'lb')}${num(`wo_${d.id}`, dogName(d), 'oz')}</span></div>`).join('')}</div></section>`;
    if (kind === 'chip') return `<p class="lede">Scan or type each number. Leave one empty to skip.</p>${kit.note('chip')}<section class="card"><div class="rows">${home.map((d) => `<label class="row weigh-row" style="cursor:default"><span class="row-main"><span class="row-t">${esc(dogName(d))}${sexPill(d)}</span><span class="row-s">${d.microchip_id ? `Now ${esc(d.microchip_id)}` : 'No microchip yet'}</span>${kit.note(`c_${d.id}`)}</span><span class="row-end"><input data-fv="c_${esc(d.id)}" type="text" inputmode="numeric" value="${esc(f[`c_${d.id}`] ?? '')}" placeholder="985…" aria-label="${esc(dogName(d))} microchip"${kit.bad(`c_${d.id}`)} style="width:170px"></span></label>`).join('')}</div></section>`;
    if (kind === 'vet') return `${who()}${kit.formCard('', `${vetField()}${kit.fIn('reason', 'Reason')}${kit.fText('findings', 'What they found')}<div class="dates">${kit.fIn('cost', 'Cost per pup ($)', { type: 'number' })}</div>`)}`;
    if (kind === 'shots') return `${who()}${kit.formCard('', `${kit.fChips('vax', 'Vaccines', VACCINE_CHOICES, { multi: true })}${kit.fIn('vaxOther', 'Another vaccine')}${kit.fChips('next', 'Next due', [...VACCINE_NEXT_DUE.map((x) => [x.value, x.label]), ['', 'Not again']])}${f.next ? kit.fSwitch('remind', 'Remind me when they’re due', 'yes', 'no') : ''}${kit.fIn('lot', 'Lot #')}`)}`;
    if (kind === 'deworm') return `${who()}${kit.formCard('', `<div class="f-group">${kit.fIn('product', 'Product')}<div class="chips wrap">${DEWORMERS.map((x) => `<button type="button" class="chip" data-fc="product|${esc(x)}|toggle" aria-pressed="${f.product === x}">${esc(x)}</button>`).join('')}</div></div>${kit.fIn('dose', 'Dose', { ph: '1 mL per 10 lb' })}`)}`;
    if (kind === 'screen') return `${who()}${kit.formCard('', `${kit.fChips('tests', 'Test', SCREENING_TESTS, { multi: true })}${kit.fIn('testOther', 'Another test')}<div class="f-group">${kit.fIn('result', f.each === 'yes' ? 'Result for the rest' : 'Result')}<div class="chips wrap">${SCREENING_RESULTS.map((x) => `<button type="button" class="chip" data-fc="result|${esc(x)}|toggle" aria-pressed="${f.result === x}">${esc(x)}</button>`).join('')}</div></div>${kit.fSwitch('each', 'Different for each pup', 'yes', 'no')}${f.each === 'yes' ? chosen().map((d) => kit.fIn(`r_${d.id}`, dogName(d))).join('') : ''}${vets.length ? vetField() : ''}`)}`;
    return `${who()}${kit.formCard('', `${kit.fIn('drug', 'Drug')}<div class="dates">${kit.fIn('dose', 'Dose')}${kit.fIn('often', 'How often', { ph: 'Twice a day' })}</div><div class="dates">${kit.fIn('end', 'Until', { type: 'date', hint: 'Blank while it’s still going' })}</div>`)}`;
  }
  const draw = () => paint(`${kit.formCard('', `<div class="dates">${kit.fIn('d', kind === 'meds' ? 'Started' : 'Date', { type: 'date' })}</div>${kind === 'weigh' ? `<div class="f-group"><div class="group-label">Time of day</div>${kit.fSeg('ampm', [['AM', 'AM'], ['PM', 'PM']], 'Time of day')}</div>` : ''}`)}${fields()}${kit.saveBar()}`);
  let busy = false;
  async function save() {
    if (busy || ctx.readOnly()) return;
    if (kit.missing(() => careProblems(kind, f, { pups: home }))) return;
    const w = careWrites(kind, f, { pups: home, last });
    if (w.problem) { toast(w.problem); return; }
    busy = true;
    let n = 0;
    try {
      const vetName = String(f.newVet || '').trim();
      if (kind === 'vet' && vetName) {
        const { contactRepo } = await import('../data/contactRepo.js');
        const c = await contactRepo.create({ name: vetName, contact_type: ['vet'] });
        for (const e of w.events) e.related_contact_id = c.id;
      }
      for (const e of w.events) {
        const ev = await eventRepo.create(e);
        if (w.cost) await expenseRepo.createForEvent(ev, { amount: w.cost, category: 'veterinary' });
        n++;
      }
      for (const { id, ...changes } of w.chips || []) { await dogRepo.update(id, changes); n++; }
    } catch (e) { toast(n ? `${n} saved, then: ${e.message || e}` : e.message || String(e)); busy = false; return; }
    const down = w.weights ? notGaining(w.weights) : [];
    const pups = new Set([...w.events.map((e) => e.subject_id), ...(w.chips || []).map((c) => c.id)]).size;
    settleForms();
    toastNext(down.length ? `Saved. Not gaining: ${down.map(dogName).join(', ')}` : `Saved on ${pups} pup${pups > 1 ? 's' : ''}`);
    shellBack(ctx.href('care'));
  }
  wireForm(screen, kit, { redraw: draw });
  screen.addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    if (b.hasAttribute('data-save')) save();
    else if (b.hasAttribute('data-cancel')) shellBack(ctx.href('care'));
  });
  draw();
}
