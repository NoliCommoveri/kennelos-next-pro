// pairing.js — the Pairing hub in the forest look (UI Redesign plan Phase 4, batch C, §5.9;
// the prototype's S.pairing and S.pairingsec; what it says is data/pairingHub.js):
//   - pairing.html?id=: its parents, the stage bar (what each stage does to its litter is
//     data/pairingStage.js), what needs her (line warnings, to-dos past their date), and tiles.
//   - &s=details, check (COI, warnings and, in Pro, shared ancestors), breeding (events on the
//     pairing and the dam's around it), expenses.
//   - an old address (?new=1, &edit=1, &openEvent=, &logEvent=) goes to the page that has it now.
// With its litter, the pairing follows it (data/litterPairing.js). Reached by id it always
// opens, with the scope notice when it's another kennel's.
import { pairingRepo } from '../data/pairingRepo.js';
import { litterRepo } from '../data/litterRepo.js';
import { dogRepo, dogName } from '../data/dogRepo.js';
import { eventRepo, eventDueState } from '../data/eventRepo.js';
import { expenseRepo } from '../data/expenseRepo.js';
import { kennelRepo } from '../data/kennelRepo.js';
import { editionFlags } from '../data/editionConfig.js';
import { isReadOnly, readOnlyWhy } from '../data/demoMode.js';
import { websiteLinkOffered } from '../data/kennelportApi.js';
import { CapExceededError } from '../data/repoBase.js';
import { todayYMD, addDaysToYMD } from '../data/dateUtils.js';
import { createKinship } from '../data/kinship.js';
import { pairingWarnings } from '../data/pairingWarnings.js';
import { pctText, pairCoi, NO_PEDIGREE } from '../data/dogSections.js';
import { plural } from '../data/dogLists.js';
import { ourRole, ourStudPairingIds } from '../data/studRules.js';
import { lookOf, summary, whenText } from '../data/eventKinds.js';
import { rosterOf } from '../data/litterCheckin.js';
import { litterName, bredOn } from '../data/litterHub.js';
import { movePairing } from '../data/pairingStage.js';
import { EVENT_TYPES, LITTER_DELIVERY_TYPE, PAIRING_STATUS, descriptor } from '../data/vocab.js';
import { pupCount } from '../data/pupCounts.js';
import { whelpingByLitter } from '../data/whelping.js';
import * as P from '../data/pairingHub.js';
import { esc, param } from '../assets/ui.js';
import { repaint } from '../assets/forestPaint.js';
import { icon } from '../assets/icon.js';
import { formKit, wireForm, settleForms } from '../assets/forestForm.js';
import { row, rows, pill, fmtDate, shortDate, empty, setLink } from '../assets/forestRows.js';
import { toast } from '../assets/forestToast.js';
import { renderUpgradeNudge } from '../assets/upgradeNudge.js';
import { renderScopeNotice } from '../assets/kennelScopeUI.js';
import { redrawAppbar } from '../nav.js';

const screen = document.getElementById('screen');
const errorBox = document.getElementById('page-error');
const enc = encodeURIComponent;
const label = (vocab, v) => (v ? descriptor(vocab, v)?.label || v : '');

function showError(msg) {
  errorBox.hidden = false;
  errorBox.innerHTML = `<div class="stub-note warn">${icon('circle-alert')}<span>${esc(msg)}</span></div>`;
}
const paint = (html) => repaint(screen, html);

let D = null; // the records
const ui = { selOpen: null, stageOpen: false, born: null, archived: false };
const say = (ymd) => (String(ymd).slice(0, 4) === D.today.slice(0, 4) ? shortDate(ymd) : fmtDate(ymd));

async function load(id) {
  const pairing = await pairingRepo.getById(id);
  if (!pairing) return null;
  const today = todayYMD();
  const [dogs, kennels, litters, own, damEvents, expenses, overdue, services] = await Promise.all([
    dogRepo.getAll({ includeArchived: true, includePedigreeOnly: true }),
    kennelRepo.getAll({ includeArchived: true }),
    litterRepo.getAllForPairing(id),
    eventRepo.getForSubject('pairing', id, { includeArchived: true }),
    pairing.dam_id ? eventRepo.getForSubject('dog', pairing.dam_id) : [],
    expenseRepo.getForSubject('pairing', id, { includeArchived: true }),
    eventRepo.getOverdue().catch(() => []),
    editionFlags.studServices ? import('../data/studServiceRepo.js').then((m) => m.studServiceRepo.getByPairing(id)) : []
  ]);
  const dogsById = new Map(dogs.map((d) => [d.id, d]));
  const nameOf = (x) => (dogsById.has(x) ? dogName(dogsById.get(x)) : '');
  const kin = createKinship(dogs);
  const known = kin.has(pairing.sire_id) && kin.has(pairing.dam_id);
  const sorted = litters.slice().sort((a, b) => Number(Boolean(a.is_archived)) - Number(Boolean(b.is_archived)));
  const whelping = (await whelpingByLitter(sorted, dogs)).values().next().value || null;
  return {
    whelping, pairing, today, dogs, dogsById, nameOf, kennels, litters: sorted, litter: P.liveLitter(sorted), own, damEvents, expenses, overdue, kin,
    services: services.filter((s) => !s.is_archived),
    events: P.breedEvents(pairing, { own: own.filter((e) => !e.is_archived), damEvents, today }),
    ourStud: ourStudPairingIds(services, dogsById).has(id),
    coi: known ? kin.litterCoi(pairing.sire_id, pairing.dam_id, { recordedCoi: pairing.recorded_coi }) : null,
    warnings: known ? pairingWarnings(kin, pairing.sire_id, pairing.dam_id, { recordedCoi: pairing.recorded_coi, nameOf }) : [],
    name: P.pairingName(pairing, nameOf)
  };
}
const refresh = async () => { D = await load(D.pairing.id); };
// How many pups a litter has: on its roster, or the counts typed on it while more are to be added.
const pupsOf = (l) => {
  const dogs = D.dogs.filter((d) => d.litter_id === l.id && !d.pedigree_only);
  const c = pupCount(l, { dogs });
  return c.state === 'left' ? c.said.live : rosterOf(l.id, dogs).length || Number(l.puppies_born_alive ?? l.puppies_born_total) || 0;
};
const here = (s) => `pairing.html?id=${enc(D.pairing.id)}&s=${s}`;
const dogLink = (id) => (D.nameOf(id) ? `<a class="link" href="dog.html?id=${enc(id)}">${esc(D.nameOf(id))}</a>` : 'Unknown');

// --- the hub --------------------------------------------------------------------------------
const kit = formKit(new Proxy({}, { get: (_, k) => ui.born?.[k], set: (_, k, v) => { if (ui.born) ui.born[k] = v; return true; } }), ui);

function stageHtml() {
  const st = P.pairingStage(D.pairing, { litter: D.litter, pups: D.litter ? pupsOf(D.litter) : 0, whelping: D.whelping, ourStud: D.ourStud, today: D.today, fmt: say });
  const open = ui.stageOpen;
  const btnAttr = (b) => (b.href ? `data-href="${esc(b.href)}"` : b.born ? 'data-born' : `data-to="${esc(b.to)}"`);
  const btns = st.btns.length && !open && !ui.born
    ? `<div class="sb-btns">${st.btns.map((b) => `<button type="button" class="sb-btn" ${btnAttr(b)}>${b.icon ? icon(b.icon) : ''}${esc(b.label)}</button>`).join('')}</div>` : '';
  const picks = open ? `<div class="sb-picks"><div class="chips wrap">${st.picks.map((p) => `<button type="button" class="chip" data-to="${esc(p.to)}" aria-pressed="${p.on}">${esc(p.label)}</button>`).join('')}</div><p class="sb-note">${esc(st.note)}</p></div>` : '';
  return `<section class="stage-bar ${esc(st.tone)}"><div class="sb-top"><button type="button" class="sb-stage" data-stage aria-expanded="${open}" aria-label="Stage: ${esc(st.label)}. Change">${esc(st.label)}${icon(open ? 'chevron-up' : 'chevron-down')}</button>${st.line ? `<span class="sb-line">${esc(st.line)}</span>` : ''}</div>${btns}${picks}</section>`;
}
// Whelped asks when they were born: saving it records the litter.
function bornCard() {
  if (!ui.born) return '';
  const y = addDaysToYMD(D.today, -1), due = D.pairing.expected_due_date;
  return kit.formCard('When were they born?', `${kit.fChips('when', '', [['today', `Today · ${say(D.today)}`], ['yest', `Yesterday · ${say(y)}`], ['earlier', 'Earlier']])}
    ${ui.born.when === 'earlier' ? `<div class="dates">${kit.fIn('d', 'Born on', { type: 'date', max: D.today })}</div>` : ''}
    ${kit.fChips('delivery', 'Delivery', LITTER_DELIVERY_TYPE.map((x) => [x.value, x.label]), { toggle: true })}
    <div class="sa-btns"><button type="button" class="chip" data-borncancel>Cancel</button><button type="button" class="chip go" data-bornsave>Mark whelped</button></div>`, due ? `Due ${say(due)}` : '');
}
function attention() {
  const wday = (d) => fmtDate(d, { weekday: 'short', month: 'short', day: 'numeric' });
  return [
    ...D.warnings.map((w) => row({ icon: 'triangle-alert', tone: 'red', title: w.text, href: here('check') })),
    ...D.overdue.filter((e) => !e.is_archived && e.subject_type === 'pairing' && e.subject_id === D.pairing.id)
      .map((e) => row({ icon: 'clock', tone: 'amber', title: e.title || 'To-do', sub: e.event_date && e.event_date < D.today ? `Was due ${wday(e.event_date)}` : 'Due today', href: `dog-event.html?pairing=${enc(D.pairing.id)}&id=${enc(e.id)}` }))
  ];
}
function drawHub() {
  const p = D.pairing, pair = pairCoi(D.kin, p.sire_id, p.dam_id, p.recorded_coi);
  const tiles = P.pairingTiles(p, {
    litters: D.litters, pupsOf, events: D.events, expenses: D.expenses, services: D.services, roleOf: (s) => ourRole(s, D.dogsById),
    coi: !pair || D.warnings.length ? '' : pair.known ? `${pair.text} ${pair.from} · no warnings` : pair.text, fmt: say
  });
  paint(`<div id="scope-notice"></div>
    <section class="card hub-head"><div class="hub-line">${dogLink(p.dam_id)} × ${dogLink(p.sire_id)}</div></section>
    ${p.is_archived && editionFlags.manualDogArchive && !isReadOnly() ? `<section class="card big-rows"><div class="rows">${row({ icon: 'folder', tone: 'gray', title: 'Bring back', sub: 'Archived. Bring it back into Breedings', attr: 'data-unarchive' })}</div></section>` : ''}
    ${stageHtml()}${bornCard()}
    ${rows(attention())}
    <div class="sec-grid">${tiles.map((t) => `<button type="button" class="sec-tile" data-href="${esc(t.href)}">${icon(t.icon)}<b>${esc(t.title)}</b><span>${esc(t.sub)}</span></button>`).join('')}</div>`);
  renderScopeNotice(document.getElementById('scope-notice'), p, { kind: 'pairing' });
}

let busy = false;
async function setStage(to, born = null) {
  if (busy) return;
  if (isReadOnly()) { toast(`${readOnlyWhy()}: nothing is changed`); return; }
  const adding = to === 'confirmed_pregnant' && !D.litter && !D.ourStud;
  if (D.pairing.status === to && !adding && !born) { ui.stageOpen = false; drawHub(); return; }
  ui.stageOpen = false;
  if (to === 'whelped' && !D.ourStud && !D.litter && !born) { askBorn(); return; }
  busy = true;
  errorBox.hidden = true;
  let did = '', litter = null;
  try {
    ({ did, litter } = await movePairing(D.pairing, to, { ourStud: D.ourStud, today: D.today, ...(born || {}) }));
    await refresh();
  } catch (e) {
    if (e instanceof CapExceededError) { errorBox.hidden = false; renderUpgradeNudge(errorBox, e); errorBox.scrollIntoView({ block: 'nearest' }); } else toast(e.message || String(e));
    drawHub();
    return;
  } finally { busy = false; }
  ui.born = null;
  settleForms();
  drawHub();
  const more = { added: '. Its litter is on Litters as expected', back: '. Its expected litter is back on Litters', born: '. Litter added: record each puppy on its Births', off: '. Its expected litter is off Litters' }[did] || '';
  toast(`${D.name}: ${label(PAIRING_STATUS, to).toLowerCase()}${more}`);
  if (did === 'born') location.href = `litter.html?id=${enc(litter.id)}`;
}
function askBorn() {
  const due = D.pairing.expected_due_date;
  ui.born = { when: '', d: due && due < addDaysToYMD(D.today, -1) ? due : '', delivery: '' };
  drawHub();
}
function saveBorn() {
  const b = ui.born;
  const day = () => (b.when === 'today' ? D.today : b.when === 'yest' ? addDaysToYMD(D.today, -1) : b.d);
  if (kit.missing(() => (!b.when ? [['when', 'Pick when they were born']] : !day() ? [['d', 'Add the date']] : day() > D.today ? [['d', 'That date hasn’t come yet']] : []))) return undefined;
  const d = day();
  return setStage('whelped', { born: d, delivery: b.delivery });
}

// --- Details --------------------------------------------------------------------------------
function drawDetails() {
  const p = D.pairing, bred = bredOn(p), again = P.againOn(p), planned = P.isPlanned(p);
  const own = D.kennels.filter((k) => k.is_own_kennel && !k.is_archived);
  const facts = [
    ['Dam', dogLink(p.dam_id)], ['Sire', dogLink(p.sire_id)], ['Stage', esc(label(PAIRING_STATUS, p.status))], ['Method', esc(P.methodLabel(p.method)) || 'Not set'],
    planned ? ['Planned for', esc(fmtDate(p.planned_date)) || 'Not set'] : ['Bred', bred ? `${esc(fmtDate(bred))}${again ? ` and ${esc(shortDate(again))}` : ''}` : 'Not set'],
    ['Due', esc(fmtDate(p.expected_due_date))],
    ['On website', websiteLinkOffered() ? (p.show_on_website ? 'Upcoming litter' : 'Not listed') : ''],
    ['Kennel', editionFlags.multiKennel && own.length > 1 ? esc(D.kennels.find((k) => k.id === p.kennel_id)?.kennel_name || '') : '']
  ].filter(([, v]) => v);
  paint(`<section class="card"><dl class="facts">${facts.map(([k, v]) => `<div class="fact"><dt>${esc(k)}</dt><dd>${v}</dd></div>`).join('')}</dl></section>
    ${p.notes ? `<section class="card app-card"><div class="group-label">Notes</div><div class="quote" style="white-space:pre-wrap">${esc(p.notes)}</div></section>` : ''}`);
}

// --- Pairing check -----------------------------------------------------------------------------
// The COI and her warnings; Pro adds the ancestors behind it (Line Management plan D9).
function drawCheck() {
  const p = D.pairing, c = D.coi;
  if (!c) { paint(empty('git-compare', 'Pick both parents to see what a litter of theirs would be.')); return; }
  const pair = pairCoi(D.kin, p.sire_id, p.dam_id, p.recorded_coi);
  if (!pair.known) {
    const bare = [p.dam_id, p.sire_id].filter((id) => !D.kin.hasParents(id));
    paint(empty('git-compare', `${NO_PEDIGREE}. Add ${bare.map((id) => `${D.nameOf(id) || 'their'}’s`).join(' and ')} parents to see this litter’s COI.`, { btn: 'Add parents', href: `dog.html?id=${enc(bare[0])}&s=pedigree` }));
    return;
  }
  const r = D.kin.relationship(p.sire_id, p.dam_id);
  const sire = D.nameOf(p.sire_id), dam = D.nameOf(p.dam_id);
  const rel = r.kind === 'none' ? 'No shared ancestors on record' : r.role ? `${sire} is ${dam}’s ${String(r.role).toLowerCase()}` : `${sire} and ${dam} are related`;
  const pro = editionFlags.lineManagement;
  const gens = c.depth?.complete || 0;
  const source = c.source === 'recorded' ? `Recorded${p.recorded_coi?.method ? ` (${p.recorded_coi.method})` : ''} · calculated ${pctText(c.calculated)}` : gens > 1 ? `Calculated ${pair.from}, ${gens} full generations` : `Calculated ${pair.from}`;
  const paths = (list) => list.map((x) => (x ? x.split('.').join('’s ') : 'itself')).join(', ');
  const shared = pro ? D.kin.sharedAncestors(p.sire_id, p.dam_id) : [];
  const related = D.kin.relatedness(p.sire_id, p.dam_id);
  paint(`<section class="card hub-head"><div class="hub-reg">${esc(rel)}</div>
      <div class="coi-big"><b>${esc(pctText(c.value))}</b><span>COI of a litter${pro && related > 0 ? ` · related ${esc(pctText(related))}` : ''}</span></div><p class="f-hint">${esc(source)}</p></section>
    ${rows(D.warnings.length ? D.warnings.map((w) => still({ icon: 'triangle-alert', tone: 'red', title: w.text })) : [still({ icon: 'circle-check', title: 'No warnings at your settings' })])}
    ${pro ? `<section class="card"><div class="section-h"><h2>Shared ancestors</h2><span class="fcount">${shared.length}</span></div><div class="rows">${shared.map((x) => row({ icon: 'git-fork', title: D.nameOf(x.id) || 'Unnamed dog', sub: `${sire}: ${paths(x.pathsFromA)} · ${dam}: ${paths(x.pathsFromB)}`, href: `dog.html?id=${enc(x.id)}` })).join('') || '<p class="lede pad">None recorded.</p>'}</div></section>` : ''}`);
}
const still = ({ icon: ic, tone = '', title }) => `<div class="row" style="cursor:default"><span class="row-ic ${tone}">${icon(ic)}</span><span class="row-main"><span class="row-t">${esc(title)}</span></span></div>`;

// --- Breeding ----------------------------------------------------------------------------------
function drawBreeding() {
  const p = D.pairing;
  const cost = new Map(D.expenses.filter((x) => x.event_id && !x.is_archived).map((x) => [x.event_id, Number(x.amount) || 0]));
  const gone = D.own.filter((e) => e.is_archived);
  const list = ui.archived ? P.breedEvents(p, { own: D.own, damEvents: D.damEvents, today: D.today }) : D.events;
  const dam = D.nameOf(p.dam_id) || 'the dam';
  const DUE = { overdue: ['Overdue', 'red'], due: ['Due', 'amber'], upcoming: ['Upcoming', 'blue'] };
  const card = (e) => {
    const [ic, tone] = lookOf(e.event_type), type = descriptor(EVENT_TYPES, e.event_type).label, line = summary(e, '');
    const href = `dog-event.html?${e.subject_type === 'pairing' ? 'pairing' : 'dog'}=${enc(e.subject_id)}&id=${enc(e.id)}`;
    const n = cost.get(e.id);
    return `<div class="tl-item"><div class="tl-date">${esc(whenText(e))}</div><button type="button" class="card tl-card" data-href="${esc(href)}"><div class="tl-top"><span class="pill ${esc(tone)}">${icon(ic)}${esc(type)}</span><b>${esc(e.title || type)}</b>${e.is_archived ? pill(['Archived', 'gray']) : ''}${pill(DUE[eventDueState(e, D.today)])}${n ? `<span class="cost">$${esc(n.toLocaleString('en-US'))}</span>` : ''}</div>${line ? `<div class="tl-body">${esc(line)}</div>` : ''}</button></div>`;
  };
  const bred = bredOn(p), again = P.againOn(p);
  const when = !P.isPlanned(p) && bred ? `<section class="card hub-head"><div class="hub-reg">Bred ${esc(say(bred))}${again ? ` and ${esc(say(again))}` : ''}</div></section>` : '';
  paint(`${when}${list.length ? `<p class="lede">This pairing’s events, and ${esc(dam)}’s heat, progesterone, breedings and ultrasounds around it. Tap one to change it.</p><div class="timeline">${list.map(card).join('')}</div>`
    : empty('heart', `${when ? 'No tests or other events yet' : 'Nothing logged yet'}. ${dam}’s heat, progesterone tests and breedings show here.`, { btn: 'Add event', href: `dog-event.html?pairing=${enc(p.id)}` })}
    ${gone.length ? `<button type="button" class="set-link" data-archived aria-pressed="${ui.archived}">${icon('folder')}${ui.archived ? 'Hide archived events' : `Show ${plural(gone.length, 'archived event')}`}</button>` : ''}`);
}

// --- opening --------------------------------------------------------------------------------------
const SECTIONS = {
  details: { title: 'Details', draw: drawDetails, bar: (id) => ({ shellAction: 'Edit', shellActionGo: `pages/pairing-edit.html?id=${enc(id)}`, shellActionIcon: 'pencil' }) },
  check: { title: 'Pairing check', draw: drawCheck },
  breeding: { title: 'Breeding', draw: drawBreeding, bar: (id) => ({ shellAction: 'Add', shellActionGo: `pages/dog-event.html?pairing=${enc(id)}`, shellActionIcon: 'plus' }) },
  expenses: { title: 'Expenses', draw: async () => (await import('../assets/dogExpensesView.js')).mountExpenses({ screen, paint, subject: { type: 'pairing', id: D.pairing.id, name: D.name, event: (id) => `dog-event.html?pairing=${enc(D.pairing.id)}${id ? `&id=${enc(id)}` : ''}` } }) }
};
let section = null;

screen.addEventListener('click', async (e) => {
  const b = e.target.closest('button');
  if (!b || !screen.contains(b)) return;
  if (b.dataset.href) { location.href = b.dataset.href; return; }
  if (b.hasAttribute('data-archived')) { ui.archived = !ui.archived; drawBreeding(); return; }
  if (section !== null) return;
  if (b.hasAttribute('data-stage')) { ui.stageOpen = !ui.stageOpen; ui.born = null; settleForms(); drawHub(); }
  else if (b.dataset.to) setStage(b.dataset.to);
  else if (b.hasAttribute('data-born')) askBorn();
  else if (b.hasAttribute('data-borncancel')) { ui.born = null; settleForms(); drawHub(); }
  else if (b.hasAttribute('data-bornsave')) saveBorn();
  else if (b.hasAttribute('data-unarchive')) {
    try { await pairingRepo.unarchive(D.pairing.id); await refresh(); } catch (err) { toast(err.message || String(err)); return; }
    drawHub();
    toast(`${D.name} is back`);
  }
});

async function main() {
  const target = P.oldAddressTarget(new URLSearchParams(location.search));
  if (target) { location.replace(target); return; }
  const id = param('id');
  if (!id) { showError('No pairing was named. Open one from Breedings.'); return; }
  D = await load(id);
  if (!D) { showError('That pairing isn’t in your records. It may have been deleted.'); return; }
  section = SECTIONS[param('s')] ? param('s') : null;
  const s = SECTIONS[section];
  document.title = `${s ? `${s.title} · ` : ''}${D.name} — KennelOS`;
  Object.assign(screen.dataset, s ? { shellTitle: s.title, shellSub: D.name, ...(s.bar?.(id) || {}) } : { shellTitle: D.name, shellSub: 'Pairing' });
  redrawAppbar();
  if (s) { await s.draw(); return; }
  wireForm(screen, kit, { redraw: drawHub });
  if (param('born') && !D.litter && !D.ourStud) askBorn(); else drawHub();
}
main().catch((e) => showError(e.message || String(e)));
