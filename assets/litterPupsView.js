// litterPupsView.js — a litter's Puppies and Births (UI Redesign plan Phase 4, batch B; the
// prototype's puppiesScreen and lineLittersec "births"; §5.7 item 29), loaded when opened:
//   - Puppies (litter.html?s=puppies): how many were born, then a card per pup with its
//     collar, last weight and birth, its plan and registration one tap each (a sale's own
//     registration is changed on the sale). Tapping the collar changes its color. Pups grown
//     up, archived or lost are listed under the cards.
//   - Births (litter.html?s=births): the next pup's card, then the pups added. The card
//     follows the litter's numbers (data/pupCounts.js): "2nd female", "Pup 2 of 5", that sex
//     picked. Finish later keeps her numbers; Done adding sets them to the pups she has; once
//     all are in, Add another (or &more=1) brings the card back. Pro keeps a record per pup
//     (birth_records) and makes each live pup a dog; Lite, and a litter whose pups were added
//     before records, adds the dog itself (litterPups.birthMode). Add several makes plain
//     "Puppy 1, 2…" to fill in later. "Is that all of them?" marks an Expected litter whelped.
import { dogRepo, dogName } from '../data/dogRepo.js';
import { litterRepo } from '../data/litterRepo.js';
import { eventRepo } from '../data/eventRepo.js';
import { editionFlags } from '../data/editionConfig.js';
import { CapExceededError } from '../data/repoBase.js';
import { baseFromLitter } from '../data/puppyDefaults.js';
import { litterCollars, collarDotHtml, collarLabel, sharedCollars } from '../data/collarColor.js';
import { DISPOSITION, REGISTRATION_TYPE, LITTER_DELIVERY_TYPE, ABNORMALITY_TYPES, DOG_STATUS, COLLAR_COLOR, isOpenSale, descriptor } from '../data/vocab.js';
import { lastWeights, fmtOz, weightDetails } from '../data/litterCheckin.js';
import { isBorn, dueOf, READY_DAYS } from '../data/litterHub.js';
import * as P from '../data/litterPups.js';
import { nextPup, addedLine, onlyLine, countFields, nth } from '../data/pupCounts.js';
import { addDaysToYMD } from '../data/dateUtils.js';
import { esc, param } from './ui.js';
import { icon } from './icon.js';
import { formKit, wireForm, settleForms, unsaved, askLeave } from './forestForm.js';
import { row, rows, pill, empty } from './forestRows.js';
import { menu } from './forestMenu.js';
import { ask } from './forestAsk.js';
import { toast } from './forestToast.js';
import { renderUpgradeNudge } from './upgradeNudge.js';
import { shellBack } from '../nav.js';

const enc = encodeURIComponent;
const REG = REGISTRATION_TYPE.map((r) => [r.value, r.value === 'none' ? 'None' : r.label]);
const sexPill = (s) => (s === 'male' ? pill(['Male', 'blue']) : s === 'female' ? pill(['Female', 'violet']) : pill(['Sex not set', 'gray']));
// Lite's cap shows its nudge; anything else is a line she can read.
function fail(e) {
  if (!(e instanceof CapExceededError)) { toast(e.message || String(e)); return; }
  const box = document.getElementById('page-error');
  box.hidden = false;
  renderUpgradeNudge(box, e);
  box.scrollIntoView({ block: 'nearest' });
}

export async function mountPuppies(ctx) {
  const { screen, paint } = ctx;
  let picking = ''; // the pup whose collar colors are open
  const saleOf = (d) => ctx.D.sales.filter((s) => s.dog_id === d.id && (isOpenSale(s) || s.status === 'delivered')).sort((a, b) => String(b.created_at || '').localeCompare(String(a.created_at || '')))[0] || null;

  function bornCard() {
    const { litter: l, births } = ctx.D;
    const lost = births.filter((b) => !b.born_alive);
    const total = births.length || Number(l.puppies_born_total) || 0;
    const alive = births.length ? births.length - lost.length : l.puppies_born_alive ?? total;
    const more = isBorn(l) ? addedLine(ctx.D.counts) : '';
    const add = l.status !== 'closed' ? `<button type="button" class="set-link" data-href="${esc(ctx.href('births'))}${isBorn(l) && !more ? '&more=1' : ''}">${icon('plus')}${more ? 'Add the next pup' : isBorn(l) ? 'Add a pup you missed' : 'Record another pup'}</button>` : '';
    if (!total && !more) return add ? `<section class="card app-card">${add}</section>` : '';
    return `<section class="card app-card"><div class="f-head"><h2>${esc(more || `${total} born · ${alive} alive`)}</h2><span>${esc(l.delivery_type ? descriptor(LITTER_DELIVERY_TYPE, l.delivery_type).label : '')}</span></div>${lost.length ? `<p class="f-hint">Stillborn: ${esc(lost.map((x) => `#${x.birth_order}${x.abnormalities?.length ? ` (${x.abnormalities.join(', ').toLowerCase()})` : ''}`).join(', '))}</p>` : ''}${add}</section>`;
  }
  function pupCard(d, collars, weights) {
    const s = saleOf(d), disp = d.disposition || 'undecided', collar = collars.get(d.id);
    const named = collar?.set && String(d.call_name || '').toLowerCase().startsWith(collarLabel(collar.collar).toLowerCase());
    const w = weights.get(d.id), birth = ctx.D.births.find((b) => b.dog_id === d.id);
    const buyer = s ? ctx.D.contactName(s.buyer_contact_id) : '';
    const plan = disp === 'placed' && s ? `<span class="pill gray">${esc(['Placed', buyer].filter(Boolean).join(' · '))}</span>`
      : `<div class="chips wrap">${DISPOSITION.filter((x) => x.value !== 'placed' || disp === 'placed').map((x) => `<button type="button" class="chip" data-plan="${esc(d.id)}|${x.value}" aria-pressed="${disp === x.value}">${esc(x.label)}</button>`).join('')}</div>`;
    const reg = d.intended_registration || '';
    const collarBtn = `<button type="button" class="link" data-collar="${esc(d.id)}" aria-expanded="${picking === d.id}" aria-label="${esc(dogName(d))}: ${collar?.set ? `${esc(collarLabel(collar.collar))} collar` : 'no collar color'}. Change">${collarDotHtml(collar)}${collar?.set ? (named ? '' : ` ${esc(collarLabel(collar.collar))} collar`) : ' Set collar'}</button>`;
    const pick = picking === d.id ? `<div class="f-group"><div class="group-label">Collar color</div><div class="chips wrap">${[['', 'None'], ...COLLAR_COLOR.map((c) => [c.value, c.label])].map(([v, t]) => `<button type="button" class="chip" data-setcollar="${esc(d.id)}|${v}" aria-pressed="${(d.collar_color || '') === v}">${v ? collarDotHtml({ collar: v, set: true }) : ''}${esc(t)}</button>`).join('')}</div></div>` : '';
    return `<section class="card app-card pup-plan"><div class="sell-top"><button type="button" class="link sale-who" data-href="dog.html?id=${enc(d.id)}">${esc(dogName(d))}${icon('chevron-right')}</button>${sexPill(d.sex)}${collarBtn}<span class="fcount" style="margin-left:auto">${w ? esc(fmtOz(w.oz)) : ''}</span></div>${birth ? `<p class="f-hint" style="margin:0">${esc(P.birthLine(birth))}</p>` : ''}${pick}
      <div class="f-group"><div class="group-label">Plan</div>${plan}</div>
      <div class="f-group"><div class="group-label">Registration</div><div class="chips wrap">${REG.map(([v, t]) => `<button type="button" class="chip" data-reg="${esc(d.id)}|${v}" aria-pressed="${reg === v}">${esc(t)}</button>`).join('')}</div>${s && s.registration_type && s.registration_type !== reg ? `<p class="f-hint">Sold as ${esc(REG.find(([v]) => v === s.registration_type)?.[1] || s.registration_type)}: <button type="button" class="link" data-href="sale.html?id=${enc(s.id)}">change it on the sale</button></p>` : ''}</div></section>`;
  }
  function draw() {
    const { litter: l, pups, roster } = ctx.D;
    const young = roster.filter((d) => d.status === 'puppy');
    const rest = pups.filter((d) => !young.includes(d));
    if (!pups.length && !ctx.D.births.length) {
      const can = l.status !== 'closed';
      const left = ctx.D.counts.state === 'left';
      paint(`${!left && Number(l.puppies_born_total) ? bornCard() : ''}${empty('paw-print', left ? `${addedLine(ctx.D.counts)}.` : isBorn(l) ? 'No puppies recorded yet.' : 'Puppies show here once they’re born.', can ? { btn: left ? 'Add the pups' : 'Record a pup', href: ctx.href('births') } : {})}`);
      return;
    }
    const collars = litterCollars(young), weights = lastWeights(ctx.D.pupEvents);
    const clash = sharedCollars(young);
    paint(`${bornCard()}${young.length ? '<p class="lede">Each pup’s plan and registration. Add sale starts from them.</p>' : ''}
      ${clash.length ? `<div class="stub-note warn">${icon('triangle-alert')}<span>${esc(clash.map(([c, list]) => `${list.map(dogName).join(' and ')} both wear ${collarLabel(c).toLowerCase()}`).join('. '))}. Tap a collar to change it.</span></div>` : ''}
      ${young.map((d) => pupCard(d, collars, weights)).join('')}
      ${rest.length ? `<div class="group-label">Not puppies here now</div>${rows(rest.map((d) => row({ icon: 'paw-print', tone: 'gray', title: dogName(d), sub: [d.is_archived ? 'Archived' : '', descriptor(DOG_STATUS, d.status)?.label, saleOf(d) ? ctx.D.contactName(saleOf(d).buyer_contact_id) : ''].filter(Boolean).join(' · '), href: `dog.html?id=${enc(d.id)}` })))}` : ''}`);
  }
  let busy = false;
  async function change(id, changes, done = '') {
    if (busy || ctx.readOnly()) return;
    busy = true;
    try { await dogRepo.update(id, changes); await ctx.refresh(); if (done) toast(done); } catch (e) { fail(e); } finally { busy = false; }
    draw();
  }
  screen.addEventListener('click', async (e) => {
    const b = e.target.closest('button');
    if (!b || !screen.contains(b)) return;
    if (b.dataset.collar) { picking = picking === b.dataset.collar ? '' : b.dataset.collar; draw(); return; }
    const [id, v] = (b.dataset.setcollar || b.dataset.plan || b.dataset.reg || '').split('|');
    const d = id && ctx.D.dogsById.get(id);
    if (!d) return;
    if (b.dataset.setcollar) { picking = ''; await change(id, { collar_color: v || null }); }
    else if (b.dataset.reg) await change(id, { intended_registration: d.intended_registration === v ? null : v });
    else {
      await change(id, { disposition: v }, `${dogName(d)}: ${descriptor(DISPOSITION, v).label.toLowerCase()}`);
      if (v === 'keeping' && ctx.D.dogsById.get(id)?.disposition === 'keeping') await (await import('./keeperTests.js')).offerKeeperTests(ctx.D.dogsById.get(id)).catch(fail);
    }
  });
  draw();
}

export async function mountBirths(ctx) {
  const { screen, paint } = ctx;
  const line = editionFlags.lineManagement;
  let colors = line ? await (await import('../data/colorRepo.js')).colorRepo.list('color') : [];
  const birthRepo = line ? (await import('../data/birthRecordRepo.js')).birthRecordRepo : null;
  const ui = { selOpen: null };
  const f = {};
  const kit = formKit(f, ui);
  const dam = () => ctx.D.dogsById.get(ctx.D.litter.dam_id) || null;
  const mode = () => P.birthMode({ lineManagement: line, births: ctx.D.births, pups: ctx.D.pups });
  let more = Boolean(param('more')); // Add another, once they're all in
  let sexPicked = false; // she tapped a sex: her pick stays over what her numbers say
  const said = () => nextPup(ctx.D.counts);
  const nextSex = () => (['female', 'male'].includes(said()) ? said() : '');
  const reset = () => { sexPicked = false; Object.assign(f, { name: '', sex: nextSex(), color: '', newColor: '', colorText: '', collar: P.freeCollars(ctx.D.pups)[0]?.value || '', alive: said() === 'lost' ? 'no' : 'yes', wt: '', time: '', abn: [], registry: f.registry ?? (dam()?.registry || ''), males: '', females: '', several: f.several || '' }); };
  reset();
  // Add several starts with what's left of her numbers.
  const fillLeft = () => {
    const { said: s, added: a, state } = ctx.D.counts, left = (k) => (state === 'left' && s.female != null && s[k] > a[k] ? String(s[k] - a[k]) : '');
    Object.assign(f, { females: left('female'), males: left('male') });
  };
  const pupDays = () => ctx.D.roster.map((d) => d.date_of_birth).filter(Boolean).sort();
  Object.assign(f, { delivery: ctx.D.litter.delivery_type || '', born: pupDays()[0] || (dueOf(ctx.D.litter, ctx.D.pairing) && dueOf(ctx.D.litter, ctx.D.pairing) < ctx.D.today ? dueOf(ctx.D.litter, ctx.D.pairing) : ctx.D.today) });

  function draw() {
    const { litter: l, births, pups, counts: c } = ctx.D;
    const { added: a, state } = c;
    const recs = mode() === 'records';
    const colorName = (id) => colors.find((x) => x.id === id)?.name || '';
    // Pups with a birth record, then any added without one (or all of them, where none are kept).
    const linked = new Set(births.map((x) => x.dog_id).filter(Boolean));
    const lines = [...(recs ? births : []).map((x) => row({ title: `#${x.birth_order} · ${x.dog_id ? ctx.D.nameOf(x.dog_id) : x.born_alive ? 'Not named yet' : 'Stillborn'}`, extra: `${!x.born_alive && x.sex === 'unknown' ? '' : sexPill(x.sex)}${colorName(x.color_id) ? pill([colorName(x.color_id), 'gray']) : ''}${(x.abnormalities || []).map((t) => pill([t, 'amber'])).join('')}`, sub: [x.birth_time, x.birth_weight ? `${x.birth_weight} oz` : ''].filter(Boolean).join(' · '), attr: `data-birth="${esc(x.id)}"` })),
      ...pups.filter((d) => !recs || !linked.has(d.id)).map((d) => row({ title: dogName(d), extra: sexPill(d.sex), href: `dog.html?id=${enc(d.id)}` }))];
    const title = l.status === 'closed' ? `${a.all} born` : state === 'done' ? (a.all > 1 ? `All ${a.all} added` : '1 added') : 'Added so far';
    const list = lines.length ? `<section class="card"><div class="section-h"><h2>${title}${a.lost ? ` · ${a.lost} stillborn` : ''}</h2></div><div class="rows">${lines.join('')}</div></section>` : '';
    if (l.status === 'closed') { paint(`${list}<p class="from">${recs ? 'Counts, colors and abnormalities on this litter come from these records.' : 'This litter is closed.'}</p>`); return; }
    if (state === 'done' && a.all && !more) {
      paint(`${list}<button type="button" class="primary-btn" data-href="${esc(ctx.href('puppies'))}">${icon('arrow-right')}Verify each pup’s plan</button>
        <button type="button" class="set-link" data-more>${icon('plus')}Add another</button>`);
      return;
    }
    if (!dam()?.breed) { paint(`<div class="stub-note warn">${icon('triangle-alert')}<span>${esc(ctx.D.nameOf(l.dam_id) || 'The dam')} has no breed recorded, and her pups take it from her. <button type="button" class="link" data-href="${dam() ? `dog-edit.html?id=${enc(l.dam_id)}` : `litter-edit.html?id=${enc(l.id)}`}">Add it</button></span></div>${list}`); return; }
    const dead = f.alive === 'no';
    const color = line ? `${kit.fSel('color', 'Color', [['', 'Not set'], ...colors.map((x) => [x.id, x.name]), ['__new', '+ Add a color']])}${f.color === '__new' ? kit.fIn('newColor', 'New color name') : ''}` : kit.fIn('colorText', 'Color');
    const collars = dead ? '' : kit.fChips('collar', 'ID collar', [...P.freeCollars(pups).slice(0, 8).map((x) => [x.value, x.label]), ['', 'None']]);
    const next = a.all + 1;
    // Her numbers head the card; changing the sex changes the heading with it.
    const of = state === 'left' || (more && state === 'done') ? ` of ${Math.max(c.said.all, next)}` : '';
    const lost = Math.max(c.said.lost, a.lost + 1);
    const head = dead ? (lost > 1 ? `${nth(a.lost + 1)} stillborn` : 'Stillborn') : f.sex ? `${nth(a[f.sex] + 1)} ${f.sex}` : '';
    const pupCard = `<section class="card app-card"><div class="f-head"><h2>${head || `Pup ${next}${of}`}</h2>${head ? `<span>Pup ${next}${of}</span>` : ''}</div><div class="form-stack">
        ${kit.fChips('sex', 'Sex', [['female', 'Female'], ['male', 'Male']])}
        ${recs ? kit.fChips('alive', 'Born', [['yes', 'Alive'], ['no', 'Stillborn']]) : ''}
        ${collars}
        ${dead ? '' : `${kit.fIn('name', 'Name', { ph: P.pupName('', f.collar, pups, pups.length + 1) })}<small class="f-hint">Leave it as the collar color until you name them.</small>`}
        ${color}
        <div class="dates">${kit.fIn('wt', 'Birth weight (oz)', { type: 'number' })}${recs ? kit.fIn('time', 'Time', { type: 'time' }) : ''}</div>
        ${kit.fChips('abn', 'Abnormalities', ABNORMALITY_TYPES, { multi: true })}
        ${dead ? '' : kit.fIn('registry', 'Registry', { ph: 'AKC, CKC, UKC…', hint: 'Leave it empty if they won’t be registered' })}
      </div><button type="button" class="primary-btn" data-savepup>${icon('check')}Save pup ${next}</button>${more && state === 'done' && a.all ? '<button type="button" class="link" data-nomore>No more to add</button>' : ''}</section>`;
    const several = f.several
      ? kit.formCard('Add several at once', `<div class="dates">${kit.fIn('females', 'Females', { type: 'number' })}${kit.fIn('males', 'Males', { type: 'number' })}</div>${kit.note('several')}${kit.fIn('registry', 'Registry', { ph: 'AKC, CKC, UKC…', hint: 'Leave it empty if they won’t be registered' })}<p class="f-hint">Added as Puppy ${pups.length + 1}, Puppy ${pups.length + 2} and so on, females first. Name each one later.</p><div class="sa-btns"><button type="button" class="chip" data-sevoff>Cancel</button><button type="button" class="chip go" data-savesev>Add them</button></div>`)
      : `<button type="button" class="set-link" data-sevon>${icon('plus')}Add several at once</button>`;
    const born = isBorn(l);
    const finish = !born ? '' : state === 'left'
      ? `<button type="button" class="btn-2" data-href="litter.html?id=${enc(l.id)}">Finish later</button>${a.all ? `<button type="button" class="set-link" data-done>${icon('check')}${esc(onlyLine(c))}</button>` : ''}`
      : state === 'open' && a.all ? `<button type="button" class="btn-2" data-done>${icon('check')}Done adding</button>` : '';
    const whelping = a.all && !born ? kit.formCard('Is that all of them?', `<div class="dates">${kit.fIn('born', 'Born on', { type: 'date', max: ctx.D.today })}</div>${kit.fChips('delivery', 'Delivery', LITTER_DELIVERY_TYPE.map((x) => [x.value, x.label]), { toggle: true })}
        <button type="button" class="btn-2" data-whelped>${icon('flag')}Done whelping: mark the litter whelped</button><p class="f-hint">You can add a pup you missed afterwards.</p>`, `${a.all} born · ${a.live} alive`) : '';
    paint(`${f.several ? several : `${pupCard}${several}`}${finish}${whelping}${list}`);
  }

  // The day a pup born now gets: the litter's whelp date, or while it's Expected, the day
  // she's recording (Done whelping sets the litter's and carries it to them).
  const bornDay = () => (isBorn(ctx.D.litter) && ctx.D.litter.whelp_date && ctx.D.litter.whelp_date <= ctx.D.today ? ctx.D.litter.whelp_date : f.born && f.born <= ctx.D.today ? f.born : ctx.D.today);
  async function addPup({ name, sex, collar, color = null, colorName = '', wt = null, time = '', abn = [], registry = '' }) {
    const fields = { call_name: name, sex: sex || 'unknown', disposition: 'undecided', date_of_birth: bornDay(), ...(collar ? { collar_color: collar } : {}), ...(registry ? { registry } : {}), ...(colorName ? { color_markings: colorName } : {}) };
    let dog;
    if (mode() === 'records') {
      const was = countFields(await litterRepo.getById(ctx.D.litter.id));
      const rec = await birthRepo.create({ litter_id: ctx.D.litter.id, sex: sex || 'unknown', born_alive: true, birth_weight: wt, birth_time: time, color_id: color, abnormalities: abn });
      try { dog = (await birthRepo.makeDog(rec.id, fields)).dog; } catch (e) { await birthRepo.hardDelete(rec.id).then(() => litterRepo.update(ctx.D.litter.id, was)).catch(() => {}); throw e; }
    } else dog = await dogRepo.create({ ...baseFromLitter(ctx.D.litter, dam()), ...fields, ...(color ? { color_id: color } : {}) });
    if (wt) await eventRepo.create({ subject_type: 'dog', subject_id: dog.id, event_type: 'weight_check', event_date: fields.date_of_birth, title: 'Birth weight', details: weightDetails(wt) });
    for (const type of abn) await eventRepo.create({ subject_type: 'dog', subject_id: dog.id, event_type: 'abnormalities', event_date: fields.date_of_birth, title: type, details: { type } });
    return dog;
  }
  async function savePup() {
    const weight = () => (String(f.wt || '').trim() === '' ? null : Number(f.wt));
    if (kit.missing(() => [
      ...(f.sex || f.alive === 'no' ? [] : [['sex', 'Pick female or male']]),
      ...(line && f.color === '__new' && !String(f.newColor || '').trim() ? [['newColor', 'Name the new color']] : []),
      ...(weight() == null || weight() > 0 ? [] : [['wt', 'Birth weight is a number of ounces']])
    ])) return;
    const wt = weight();
    let color = null, colorName = String(f.colorText || '').trim();
    if (line && f.color === '__new') {
      const typed = String(f.newColor || '').trim();
      const c = await (await import('../data/colorRepo.js')).colorRepo.findOrAdd(typed);
      if (!colors.some((x) => x.id === c.id)) colors = [...colors, c];
      color = c.id; colorName = c.name; f.color = c.id;
    } else if (line && f.color) { color = f.color; colorName = colors.find((c) => c.id === f.color)?.name || ''; }
    if (f.alive === 'no') await birthRepo.create({ litter_id: ctx.D.litter.id, sex: f.sex || 'unknown', born_alive: false, birth_weight: wt, birth_time: P.clock(f.time), color_id: color, abnormalities: f.abn });
    else await addPup({ name: P.pupName(f.name, f.collar, ctx.D.pups, ctx.D.pups.length + 1), sex: f.sex, collar: f.collar, color, colorName, wt, time: P.clock(f.time), abn: f.abn, registry: String(f.registry || '').trim() });
    // Where no birth records are kept, the litter's counts follow its dogs.
    if (mode() !== 'records') await litterRepo.settleCounts(ctx.D.litter.id);
    more = false;
    toast('Pup saved');
  }
  async function saveSeveral() {
    const counts = () => [Number(f.males || 0), Number(f.females || 0)];
    const fits = ([m, w]) => [m, w].every((x) => Number.isInteger(x) && x >= 0) && m + w >= 1 && m + w <= 20;
    if (kit.missing(() => (fits(counts()) ? [] : [['several', 'Enter 1 to 20 puppies in all']]))) return;
    const [m, w] = counts();
    let i = ctx.D.pups.length;
    const made = [];
    try {
      for (const sex of [...Array(w).fill('female'), ...Array(m).fill('male')]) made.push(await addPup({ name: P.pupName('', '', [...ctx.D.pups, ...made], ++i), sex, registry: String(f.registry || '').trim() }));
    } finally {
      if (made.length) {
        if (mode() !== 'records') await litterRepo.settleCounts(ctx.D.litter.id);
        more = false;
        f.several = '';
        toast(`${made.length} added`);
      }
    }
  }
  // That's all of them: the litter's numbers become the pups she has.
  async function doneAdding() {
    if (unsaved() && !await askLeave()) return;
    await litterRepo.settleCounts(ctx.D.litter.id, { done: true });
    more = false;
    await ctx.refresh();
    settleForms();
    reset();
    draw();
    window.scrollTo(0, 0);
    toast('Litter updated');
  }
  async function whelped() {
    if (kit.missing(() => (!f.born ? [['born', 'Add the date']] : f.born > ctx.D.today ? [['born', 'That date hasn’t come yet']] : []))) return;
    await litterRepo.update(ctx.D.litter.id, { status: 'whelped', whelp_date: f.born, estimated_ready_date: addDaysToYMD(f.born, READY_DAYS), ...(f.delivery ? { delivery_type: f.delivery } : {}) });
    await litterRepo.settleCounts(ctx.D.litter.id, { done: true });
    // Every pup recorded while it was Expected was born with this litter.
    await P.moveBirthDates(ctx.D.roster.filter((d) => d.status === 'puppy' && d.date_of_birth !== f.born), f.born);
    return true;
  }
  async function birthMenu(id) {
    const x = ctx.D.births.find((r) => r.id === id);
    if (!x) return;
    const pick = await menu({ title: x.dog_id ? ctx.D.nameOf(x.dog_id) : `Pup #${x.birth_order}`, lede: P.birthLine(x), rows: [...(x.dog_id ? [{ value: 'open', icon: 'paw-print', title: 'Open this pup' }] : []), { value: 'del', icon: 'trash-2', tone: 'red', title: 'Remove this birth record', sub: x.dog_id ? 'The pup’s own record stays' : 'Entered by mistake' }] });
    if (pick === 'open') location.href = `dog.html?id=${enc(x.dog_id)}`;
    else if (pick === 'del' && !ctx.readOnly() && await ask({ title: 'Remove this birth record?', text: x.dog_id ? 'The pup stays on the litter. This can’t be undone.' : 'The litter has one pup fewer. This can’t be undone.', ok: 'Remove' })) { await birthRepo.hardDelete(id); await ctx.refresh(); reset(); draw(); }
  }

  wireForm(screen, kit, {
    redraw: draw,
    onChange: (k) => {
      if (k === 'sex') sexPicked = true;
      // Alive again takes the sex her numbers say; a stillborn's isn't assumed.
      else if (k === 'alive' && !sexPicked) f.sex = f.alive === 'no' ? '' : nextSex();
    }
  });
  let busy = false;
  screen.addEventListener('click', async (e) => {
    const b = e.target.closest('button');
    if (!b || !screen.contains(b)) return;
    if (b.dataset.birth) { birthMenu(b.dataset.birth).catch(fail); return; }
    if (b.hasAttribute('data-sevon') || b.hasAttribute('data-sevoff')) { if (b.hasAttribute('data-sevoff')) Object.assign(f, { males: '', females: '' }); else fillLeft(); f.several = b.hasAttribute('data-sevon') ? 'on' : ''; settleForms({ keep: Object.keys(f).filter((k) => !['males', 'females'].includes(k)) }); draw(); return; }
    if (b.hasAttribute('data-more') || b.hasAttribute('data-nomore')) { more = b.hasAttribute('data-more'); draw(); window.scrollTo(0, 0); return; }
    const act = b.hasAttribute('data-savepup') ? savePup : b.hasAttribute('data-savesev') ? saveSeveral : b.hasAttribute('data-whelped') ? whelped : b.hasAttribute('data-done') ? doneAdding : null;
    if (!act || busy || ctx.readOnly()) return;
    busy = true;
    const before = ctx.D.pups.length + ctx.D.births.length;
    try {
      if (await act()) { settleForms(); shellBack(`litter.html?id=${enc(ctx.D.litter.id)}`); return; }
    } catch (err) { fail(err); } finally { busy = false; }
    await ctx.refresh();
    if (ctx.D.pups.length + ctx.D.births.length !== before) { reset(); settleForms({ keep: ['born', 'delivery'] }); draw(); screen.scrollTo?.(0, 0); window.scrollTo(0, 0); }
  });
  draw();
}
