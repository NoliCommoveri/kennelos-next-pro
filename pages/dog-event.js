// dog-event.js — a dog's Add event, Edit event and Log a test in the forest look (UI Redesign
// plan Phase 3, batch B, §5.8; the prototype's S.addevent, S.editevent and S.logtest). The
// rules are data/eventSave.js, shared with the old event form (assets/eventForm.js):
//   - dog-event.html?dog=: Add event starts with what it is: Frequent (the four she adds
//     most), a Health test row (Log a test), then the types by group (data/eventKinds.js);
//     a type that doesn't fit the dog is left out.
//   - &type=<type> (or an old address's logEvent= with logDate=, logTitle=, logEnd=,
//     logContact=, logDetails=, fromReminder=): the form for that type. &id=<event>: Edit
//     event, with Archive this event (or Unarchive) and Delete at its foot (§5.7 item 10).
//   - The form has every field live's form has (§5.7 item 11): the date (a span's start and
//     end), Done (follows the date until she sets it), the title, the contact (vet, handler,
//     boarding) with + New contact, the type's own questions, the cost and, once there's a
//     cost, its category, Remind me, and notes.
//   - &test=1[&name=<planned test>]: Log a test: the test (her planned ones first, then her
//     usual tests), what it's filed as, the result and Normal or abnormal, the date, cost and
//     lab, and on family pages (this test, and for a parent, all its results).
//   - ?litter= or ?pairing= in place of ?dog=: the same form for a litter's own events (a
//     whelping summary, a note) or a pairing's (a breeding logged on a planned pairing makes it
//     Bred: data/pairingHub.tieChanges). A litter also offers a dog's types under Each
//     puppy at home: she ticks which pups, and each gets its own entry (and its own cost).
// A save goes back where she came from (else the dog's History, or Health tests for a test).
// The Demo is read-only: the form opens, nothing is saved.
import { dogRepo, dogName as nameOf } from '../data/dogRepo.js';
import { litterRepo } from '../data/litterRepo.js';
import { pairingRepo } from '../data/pairingRepo.js';
import { saleRepo } from '../data/saleRepo.js';
import { rosterOf, homePups } from '../data/litterCheckin.js';
import { litterName } from '../data/litterHub.js';
import { tieChanges } from '../data/pairingHub.js';
import { eventRepo, testTokensOf, testMatchTokensOf } from '../data/eventRepo.js';
import { expenseRepo } from '../data/expenseRepo.js';
import { contactRepo } from '../data/contactRepo.js';
import { kennelRepo } from '../data/kennelRepo.js';
import { editionFlags } from '../data/editionConfig.js';
import { isReadOnly, readOnlyWhy } from '../data/demoMode.js';
import { isWaitlistOnlineOffered } from '../data/cloud/cloudConfig.js';
import { todayYMD } from '../data/dateUtils.js';
import {
  eventTypesFor, descriptor, EVENT_TYPES, EXPENSE_CATEGORIES, CONTACT_TYPE, RELATED_CONTACT_ROLE,
  PARENT_TESTS_SHOWN, TEST_FAMILY_PAGES, TEST_OUTCOME
} from '../data/vocab.js';
import {
  loadEventChoices, startDraft, switchType, setDate, sourceTyped, softChecks, saveDraft, formFields,
  fieldSuggestions, fallbackKey, contactLabel, optValue, optLabel, prefillFromParams, dismissSourceReminder
} from '../data/eventSave.js';
import { TEST_TYPES, TEST_TYPE_FIELDS, testTypeFor, testEvent, unloggedPlanned, testResultSuggestions } from '../data/healthTestLog.js';
import { pickerGroups, lookOf, fits, GROUPS } from '../data/eventKinds.js';
import { esc, param } from '../assets/ui.js';
import { icon } from '../assets/icon.js';
import { formKit, wireForm } from '../assets/forestForm.js';
import { toast, toastNext } from '../assets/forestToast.js';
import { shortDate } from '../assets/forestRows.js';
import { ask } from '../assets/forestAsk.js';
import { redrawAppbar, shellBack } from '../nav.js';

const screen = document.getElementById('screen');
const errorBox = document.getElementById('page-error');
const enc = encodeURIComponent;
const chev = `<span class="chev">${icon('chevron-right')}</span>`;

function showError(msg) {
  errorBox.hidden = false;
  errorBox.innerHTML = `<div class="stub-note warn">${icon('circle-alert')}<span>${esc(msg)}</span></div>`;
}
function paint(html) {
  [...screen.children].forEach((el) => { if (el.id !== 'app-nav' && el.id !== 'page-error') el.remove(); });
  screen.insertAdjacentHTML('beforeend', html);
}
const addDays = (ymd, n) => {
  const d = new Date(`${ymd}T12:00:00`);
  d.setDate(d.getDate() + n);
  return d.toISOString().slice(0, 10);
};

// `on`: whose event it is { type: 'dog'|'litter'|'pairing', id, name }; `pups`: the litter's
// pups at home; `each`: this event goes on each pup she ticks.
const ctx = { dog: null, on: null, pups: [], each: false, types: [], choices: null, event: null, linkedExpense: null, draft: null, mode: 'pick', today: todayYMD(), back: '' };
const ui = { selOpen: null };

// The form's state is the draft itself: "d.<key>" is one of its details.
const state = new Proxy({}, {
  get: (_, k) => {
    const d = ctx.draft;
    if (!d) return undefined;
    return typeof k === 'string' && k.startsWith('d.') ? d.details[k.slice(2)] : d[k];
  },
  set: (_, k, v) => {
    const d = ctx.draft;
    if (!d) return true;
    if (k.startsWith('d.')) d.details[k.slice(2)] = v; else d[k] = v;
    return true;
  }
});
const kit = formKit(state, ui, { bools: ['is_done'] });

// --- Add event: the type first ------------------------------------------------------------
function drawPicker() {
  if (ctx.on.type !== 'dog') { drawOtherPicker(); return; }
  const groups = pickerGroups(ctx.dog, ctx.types);
  const chip = (t) => `<button type="button" class="type-chip" data-type="${esc(t.value)}"><span class="row-ic ${esc(t.tone)}">${icon(t.icon)}</span>${esc(t.label)}</button>`;
  const card = (g) => `<section class="card app-card"><div class="group-label">${esc(g.label)}</div><div class="type-grid">${g.types.map(chip).join('')}</div></section>`;
  const tests = `<section class="card"><div class="rows"><button type="button" class="row" data-href="dog-event.html?dog=${enc(ctx.dog.id)}&test=1"><span class="row-ic blue">${icon('shield-check')}</span><span class="row-main"><span class="row-t">Health test</span><span class="row-s">OFA, PennHIP, DNA, eyes, cardiac</span></span><span class="row-end">${chev}</span></button></div></section>`;
  paint(`${groups.length ? card(groups[0]) : ''}${tests}${groups.slice(1).map(card).join('')}`);
}

// A litter's or a pairing's own types; then, for a litter, a dog's types for its pups.
function drawOtherPicker() {
  const chip = (t, each) => { const [ic, tone] = lookOf(t.value); return `<button type="button" class="type-chip" data-type="${esc(t.value)}"${each ? ' data-each' : ''}><span class="row-ic ${esc(tone)}">${icon(ic)}</span>${esc(t.label)}</button>`; };
  const card = (title, types, each = false) => (types.length ? `<section class="card app-card"><div class="group-label">${esc(title)}</div><div class="type-grid">${types.map((t) => chip(t, each)).join('')}</div></section>` : '');
  const own = card(ctx.on.type === 'litter' ? 'The litter' : 'The pairing', ctx.types);
  // Her heat is logged on her, not on the pairing.
  if (ctx.on.type === 'pairing' && ctx.on.rec.dam_id) {
    paint(`${own}<section class="card"><div class="rows"><button type="button" class="row" data-href="dog-event.html?dog=${enc(ctx.on.rec.dam_id)}&type=heat_cycle"><span class="row-ic amber">${icon('flame')}</span><span class="row-main"><span class="row-t">Heat cycle</span><span class="row-s">On ${esc(ctx.on.dam || 'the dam')}’s history</span></span><span class="row-end">${chev}</span></button></div></section>`);
    return;
  }
  if (ctx.on.type !== 'litter' || !ctx.pups.length) { paint(own); return; }
  const care = `<section class="card"><div class="rows"><button type="button" class="row" data-href="litter.html?id=${enc(ctx.on.id)}&s=care"><span class="row-ic">${icon('stethoscope')}</span><span class="row-main"><span class="row-t">Puppy care</span><span class="row-s">Weights, shots, deworming or a vet visit for the whole litter</span></span><span class="row-end">${chev}</span></button></div></section>`;
  const pupTypes = eventTypesFor('dog').filter((t) => fits({ status: 'puppy' }, t.value) && t.value !== 'weight_check' && t.value !== 'note');
  paint(`${own}${care}${GROUPS.map((g) => card(`Each puppy · ${g.toLowerCase()}`, pupTypes.filter((t) => lookOf(t.value)[2] === g), true)).join('')}`);
}

// --- the form ------------------------------------------------------------------------------
const roleOf = (type) => RELATED_CONTACT_ROLE[type] || null;

function contactField(typeDef) {
  const d = ctx.draft;
  const label = contactLabel(typeDef);
  const role = roleOf(typeDef.value);
  const roleLabel = role ? (CONTACT_TYPE.find((t) => t.value === role)?.label || role) : '';
  const contacts = ctx.choices.contacts.filter((c) => !c.is_archived || c.id === d.related_contact_id);
  const opt = (c) => [c.id, `${c.name || 'Unnamed'}${c.is_archived ? ' (archived)' : ''}`];
  const has = (c) => role && (c.contact_type || []).includes(role);
  const tagged = contacts.filter(has).map(opt);
  const rest = contacts.filter((c) => !has(c)).map(opt);
  const opts = [['', 'None'], ...(tagged.length ? [{ group: `${roleLabel}s`, opts: tagged }] : []), ...(rest.length ? [{ group: tagged.length ? 'Other contacts' : 'Contacts', opts: rest }] : []), ['__new', '+ New contact']];
  const fb = fallbackKey(typeDef);
  const typed = fb && !d.related_contact_id ? String(d.details[fb] || '').trim() : '';
  const hint = typed ? `Recorded as “${typed}”. Pick their contact, or + New contact, to link it.` : '';
  return `${kit.fSel('related_contact_id', label, opts, { hint })}${d.related_contact_id === '__new' ? kit.fIn('newContact', 'Their name', { hint: role ? `Added to People, tagged ${roleLabel.toLowerCase()}` : 'Added to People' }) : ''}`;
}

// One of the type's own questions, in the forest form's pieces.
function fieldHtml(typeDef, f) {
  const k = `d.${f.key}`;
  if (f.type === 'textarea') return kit.fText(k, f.label);
  if (f.type === 'number') return kit.fIn(k, f.label, { attrs: f.step ? `step="${esc(f.step)}"` : '' });
  if (f.type === 'date') return kit.fIn(k, f.label, { type: 'date' });
  if (f.type === 'select') {
    const opts = (f.options || []).map((o) => [optValue(o), optLabel(o)]);
    if (opts.length <= 5 && opts.every(([, l]) => String(l).length <= 24)) return kit.fChips(k, f.label, opts, { toggle: true });
    return kit.fSel(k, f.label, [['', f.blankLabel || 'Not set'], ...opts]);
  }
  if (f.type === 'combobox') {
    const cur = String(ctx.draft.details[f.key] ?? '');
    const sugg = [...new Set(fieldSuggestions(typeDef, f, ctx.choices).map((o) => String(optValue(o))))].filter(Boolean).slice(0, 8);
    const chips = sugg.length ? `<div class="chips wrap">${sugg.map((v) => `<button type="button" class="chip" data-fc="${esc(k)}|${esc(v)}|toggle" aria-pressed="${cur === v}">${esc(v)}</button>`).join('')}</div>` : '';
    return `<div class="f-group">${kit.fIn(k, f.label)}${chips}</div>`;
  }
  return kit.fIn(k, f.label);
}

const REMIND = [['', 'No reminder'], ['14', 'In 2 weeks'], ['30', 'In a month'], ['90', 'In 3 months'], ['pick', 'Pick a date']];

function drawForm() {
  const d = ctx.draft;
  const typeDef = descriptor(EVENT_TYPES, d.event_type);
  const span = typeDef.duration === 'span';
  const [ic, tone] = lookOf(d.event_type);
  const fields = formFields(typeDef);
  const remind = d.details.next_due ? [...REMIND.slice(0, 1), ['due', 'When it’s due again'], ...REMIND.slice(1)] : REMIND;
  const done = span ? '' : `${kit.fSwitch('is_done', 'Done', true, false)}<small class="f-hint">${d.is_done ? 'Off makes it a to-do: it’s overdue if its date passes.' : 'A to-do: on Home and Coming up until you mark it done.'}</small>`;
  const costSet = String(d.cost ?? '').trim() !== '';
  const ev = ctx.event;
  const costLabel = ctx.each ? 'Cost per pup ($)' : 'Cost ($)';
  const foot = ev ? `<section class="card big-rows"><div class="rows"><button type="button" class="row" data-arch><span class="row-ic gray">${icon(ev.is_archived ? 'archive-restore' : 'archive')}</span><span class="row-main"><span class="row-t">${ev.is_archived ? 'Unarchive this event' : 'Archive this event'}</span><span class="row-s">${ev.is_archived ? 'Back on the timeline' : 'Off the timeline; History’s filter can show it'}</span></span></button></div></section>
    <section class="card big-rows danger"><div class="rows"><button type="button" class="row" data-del><span class="row-ic">${icon('trash-2')}</span><span class="row-main"><span class="row-t">Delete this event</span></span></button></div></section>` : '';
  paint(`<button type="button" class="type-now" data-change><span class="row-ic ${esc(tone)}">${icon(ic)}</span><span>${esc(typeDef.label)}${ev?.is_archived ? ' · archived' : ''}</span><span class="link">Change</span></button>
    ${ctx.each ? `<section class="card app-card">${kit.fChips('pups', 'Puppies', ctx.pups.map((d) => [d.id, nameOf(d)]), { multi: true })}</section>` : ''}
    ${kit.formCard('', `<div class="dates">${kit.fIn('event_date', span ? 'Start date' : 'Date', { type: 'date', required: true })}${span ? kit.fIn('event_end_date', 'End date', { type: 'date', hint: 'Blank while it’s still going' }) : kit.fIn('cost', costLabel, { type: 'number' })}</div>
      ${span ? kit.fIn('cost', costLabel, { type: 'number' }) : ''}
      ${costSet ? kit.fSel('expenseCategory', 'Cost category', EXPENSE_CATEGORIES.map((c) => [c.value, c.label])) : ''}
      ${kit.fIn('title', 'Title', { ph: typeDef.label })}
      ${typeDef.relatedContact ? contactField(typeDef) : ''}
      ${fields.map((f) => fieldHtml(typeDef, f)).join('')}
      ${done}
      ${kit.fText('notes', 'Notes')}`)}
    <section class="card app-card">${kit.fChips('remind', 'Remind me', remind)}${d.remind === 'pick' ? `<div class="dates">${kit.fIn('remindOn', 'On', { type: 'date' })}</div>` : ''}</section>
    ${kit.saveBar(ev ? 'Save' : 'Add event')}
    ${foot}`);
}

// --- Log a test ---------------------------------------------------------------------------
const KIND_LABEL = { genetic_test: 'Genetic test', ofa_pennhip: 'OFA / PennHIP', breed_specific_test: 'Breed-specific test' };

function drawTest() {
  const d = ctx.draft;
  const t = ctx.test;
  const name = String(d.tname || '').trim();
  const typeKey = d.tkind || (name ? testTypeFor(name, t.events, testTokensOf) : '');
  const f = TEST_TYPE_FIELDS[typeKey] || TEST_TYPE_FIELDS.breed_specific_test;
  const names = [...new Set([...t.todo, ...t.usual.filter((n) => !t.done.has(n.toLowerCase()))])];
  const nameChips = names.length ? `<div class="chips wrap">${names.map((n) => `<button type="button" class="chip" data-fc="tname|${esc(n)}" aria-pressed="${name === n}">${esc(n)}</button>`).join('')}</div>` : '';
  const results = t.results.slice(0, 10);
  const parent = ctx.dog.status !== 'puppy' && editionFlags.waitlist && isWaitlistOnlineOffered();
  paint(`${t.todo.length ? `<div class="stub-note">${icon('calendar-clock')}<span>Still to do: ${esc(t.todo.join(', '))}</span></div>` : ''}
    <section class="card app-card"><div class="f-group"><div class="group-label">Test</div>${nameChips}${kit.fIn('tname', names.length ? 'Or another test' : 'Test', { ph: 'Hips (OFA), DNA breed panel, Eyes (CAER)…' })}</div>
      ${name ? kit.fChips('tkind', 'Filed as', TEST_TYPES.map((k) => [k, KIND_LABEL[k]])) : ''}</section>
    ${name ? `${kit.formCard('Result', `<div class="f-group">${kit.fIn('tresult', f.result === 'rating' ? 'Rating' : 'Result')}<div class="chips wrap">${results.map((r) => `<button type="button" class="chip" data-fc="tresult|${esc(r)}|toggle" aria-pressed="${String(d.tresult || '') === r}">${esc(r)}</button>`).join('')}</div></div>
      ${kit.fChips('toutcome', 'Normal or abnormal?', TEST_OUTCOME.map((o) => [o, o]), { toggle: true })}`)}
    ${kit.formCard('', `<div class="dates">${kit.fIn('event_date', 'Date', { type: 'date', required: true })}${kit.fIn('cost', 'Cost ($)', { type: 'number' })}</div>
      ${f.lab ? kit.fIn('tlab', 'Lab', { ph: 'Embark, Wisdom, Paw Print…' }) : ''}
      ${kit.fText('notes', 'Notes')}`)}
    ${parent ? `<section class="card app-card">${kit.fChips('tfamily', 'This test on family pages', [['', 'Follow my setting'], ...TEST_FAMILY_PAGES.map((o) => [o.value, o.label])])}
      ${kit.fChips('dogtests', `${nameOf(ctx.dog)}’s results on family pages`, [['', 'Follow Waitlist settings'], ...PARENT_TESTS_SHOWN.map((o) => [o.value, o.label])])}</section>` : ''}
    ${kit.saveBar('Log test')}` : ''}`);
}

const draw = () => (ctx.mode === 'pick' ? drawPicker() : ctx.mode === 'test' ? drawTest() : drawForm());

// --- saving --------------------------------------------------------------------------------
function goBack() { shellBack(ctx.back); }

async function newContactIfAsked() {
  const d = ctx.draft;
  if (d.related_contact_id !== '__new') return;
  const name = String(d.newContact || '').trim();
  if (!name) { d.related_contact_id = ''; return; }
  const role = roleOf(d.event_type);
  const c = await contactRepo.create({ name, contact_type: role ? [role] : [] });
  ctx.choices.contacts.push(c);
  d.related_contact_id = c.id;
}

function reminderOf(d) {
  if (d.remind === 'pick') return d.remindOn || '';
  if (d.remind === 'due') return d.details.next_due || '';
  if (/^\d+$/.test(String(d.remind || ''))) return addDays(d.event_date, Number(d.remind));
  return '';
}

let saving = false;
async function save() {
  if (saving) return;
  if (isReadOnly()) { toast(`${readOnlyWhy()}: nothing is saved`); return; }
  saving = true;
  try {
    if (ctx.mode === 'test') await saveTest();
    else await saveEvent();
  } catch (e) {
    toast(e.message || String(e));
  } finally { saving = false; }
}

async function saveEvent() {
  const d = ctx.draft;
  if (!d.event_date) { toast('A date is needed'); return; }
  d.reminder_date = reminderOf(d);
  const pups = ctx.each ? ctx.pups.filter((p) => (d.pups || []).includes(p.id)) : null;
  if (pups && !pups.length) { toast('Pick at least one puppy'); return; }
  const sctx = { subjectType: pups ? 'dog' : ctx.on.type, subjectId: ctx.on.id, event: ctx.event, today: ctx.today };
  for (const q of await softChecks(d, { ...sctx, cascade: pups?.map((p) => ({ id: p.id, label: nameOf(p) })) || null })) {
    if (!(await ask({ title: q.title, text: q.message.split('\n\n'), ok: q.confirmLabel, no: q.cancelLabel }))) return;
  }
  await newContactIfAsked();
  await saveDraft(d, { ...sctx, linkedExpense: ctx.linkedExpense, cascade: pups?.map((p) => p.id) || null });
  if (!ctx.event) await dismissSourceReminder(param('fromReminder'), { subjectType: ctx.on.type, subjectId: ctx.on.id, eventType: d.event_type });
  const bred = ctx.event ? '' : await tieOnPairing(d);
  if (bred) { toastNext(bred); goBack(); return; }
  toast(ctx.event ? 'Saved' : pups ? `Added to ${pups.length} pup${pups.length === 1 ? '' : 's'}` : 'Event added');
  goBack();
}

// A breeding logged on a planned pairing makes it Bred, due 63 days on; a later one is its Again on.
async function tieOnPairing(d) {
  if (ctx.on.type !== 'pairing' || d.event_type !== 'breeding_tie') return '';
  const changes = tieChanges(ctx.on.rec, d.details?.tie_date || d.event_date, ctx.today);
  if (!Object.keys(changes).length) return '';
  const p = await pairingRepo.update(ctx.on.id, changes);
  return changes.status ? `${ctx.on.name} is bred${p.expected_due_date ? `, due ${shortDate(p.expected_due_date)}` : ''}` : 'Event added';
}

async function saveTest() {
  const d = ctx.draft;
  const name = String(d.tname || '').trim();
  if (!name) { toast('Pick or type the test'); return; }
  if (!d.event_date) { toast('A date is needed'); return; }
  const type = d.tkind || testTypeFor(name, ctx.test.events, testTokensOf);
  const ev = testEvent({ dogId: ctx.dog.id, name, type, date: d.event_date, result: d.tresult || '', lab: d.tlab || '', outcome: d.toutcome || '' });
  if (d.tfamily) ev.details.family_pages = d.tfamily;
  const draft = startDraft({ prefill: ev, today: ctx.today });
  Object.assign(draft, { cost: d.cost ?? '', notes: d.notes || '', expenseCategory: 'testing' });
  await saveDraft(draft, { subjectType: 'dog', subjectId: ctx.dog.id });
  if ((d.dogtests ?? '') !== (ctx.dog.waitlist_tests || '')) await dogRepo.update(ctx.dog.id, { waitlist_tests: d.dogtests || null });
  toast(`${name} logged`);
  goBack();
}

async function toggleArchive() {
  if (isReadOnly()) { toast(`${readOnlyWhy()}: nothing is changed`); return; }
  const ev = ctx.event;
  try {
    if (ev.is_archived) await eventRepo.unarchive(ev.id); else await eventRepo.archive(ev.id);
  } catch (e) { toast(e.message || String(e)); return; }
  toast(ev.is_archived ? 'Back on the timeline' : 'Event archived');
  goBack();
}

async function del() {
  if (isReadOnly()) { toast(`${readOnlyWhy()}: nothing is changed`); return; }
  const ev = ctx.event;
  const text = ctx.linkedExpense ? ['Its cost comes off Financials too.', 'This can’t be undone.'] : ['This can’t be undone.'];
  if (!(await ask({ title: `Delete “${ev.title || 'this event'}”?`, text, ok: 'Delete', no: 'Cancel' }))) return;
  try {
    // The linked expense goes with it (the event can't be deleted while it points here).
    if (ctx.linkedExpense) await expenseRepo.hardDelete(ctx.linkedExpense.id);
    await eventRepo.hardDelete(ev.id);
  } catch (e) { toast(e.message || String(e)); return; }
  toast('Event deleted');
  goBack();
}

// --- wiring --------------------------------------------------------------------------------
wireForm(screen, kit, {
  redraw: () => draw(),
  onChange: (k, { typing } = {}) => {
    const d = ctx.draft;
    if (!d) return;
    if (k === 'is_done') d.doneTouched = true;
    if (k === 'event_date') setDate(d, d.event_date, ctx.today);
    const src = descriptor(EVENT_TYPES, d.event_type).titleFrom;
    if (src && k === `d.${src}`) sourceTyped(d);
    if (k === 'tname' && !typing) d.tkind = '';
  },
  onDate: (k) => { if (k === 'event_date' && ctx.draft) setDate(ctx.draft, ctx.draft.event_date, ctx.today); }
});
// Leaving a box redraws what depends on it (Done follows the date; a cost shows its
// category; the title follows its source; a typed test name shows its questions).
// A field that redraws the form when she leaves it (the date, the cost, a title's source)
// waits while a press is down: leaving it by tapping Save mustn't redraw Save away under
// her finger, which would lose the tap.
let pressing = false;
let pendingDraw = false;
screen.addEventListener('pointerdown', () => { pressing = true; });
for (const t of ['pointerup', 'pointercancel']) {
  document.addEventListener(t, () => {
    if (!pressing) return;
    pressing = false;
    setTimeout(() => { if (pendingDraw) { pendingDraw = false; draw(); } }, 0);
  });
}
screen.addEventListener('change', (e) => {
  const k = e.target.dataset?.fv;
  const d = ctx.draft;
  if (!k || !d) return;
  const src = descriptor(EVENT_TYPES, d.event_type).titleFrom;
  if (['cost', 'tname'].includes(k) || (src && k === `d.${src}`)) {
    if (k === 'tname') d.tkind = '';
    if (pressing) pendingDraw = true;
    else draw();
  }
});
screen.addEventListener('click', (e) => {
  const b = e.target.closest('button');
  if (!b || !screen.contains(b)) return;
  if (b.dataset.href) { location.href = b.dataset.href; return; }
  if (b.dataset.type) {
    const each = b.hasAttribute('data-each');
    if (each !== ctx.each) ctx.draft = null;
    ctx.each = each;
    if (ctx.draft) switchType(ctx.draft, b.dataset.type);
    else ctx.draft = startDraft({ prefill: { event_type: b.dataset.type }, types: ctx.each ? eventTypesFor('dog') : ctx.types, contacts: ctx.choices.contacts, today: ctx.today });
    ctx.draft.remind ??= '';
    if (each) ctx.draft.pups ??= ctx.pups.map((p) => p.id);
    ctx.mode = 'form';
    setTitle();
    draw();
    return;
  }
  if (b.hasAttribute('data-change')) { ctx.mode = 'pick'; setTitle(); draw(); return; }
  if (b.hasAttribute('data-save')) { save(); return; }
  if (b.hasAttribute('data-cancel')) { goBack(); return; }
  if (b.hasAttribute('data-arch')) { toggleArchive(); return; }
  if (b.hasAttribute('data-del')) del();
});

function setTitle() {
  const name = ctx.on.name;
  const title = ctx.mode === 'test' ? 'Log a test' : ctx.event ? 'Edit event' : ctx.mode === 'form' ? descriptor(EVENT_TYPES, ctx.draft.event_type).label : 'Add event';
  Object.assign(screen.dataset, { shellTitle: title, shellSub: name });
  document.title = `${title} — ${name} — KennelOS`;
  redrawAppbar();
}

// The event being edited, or a new one (its type, when the address names it).
async function loadEvent(id, back) {
  ctx.back = back;
  if (id) {
    const event = await eventRepo.getById(id);
    if (!event || event.subject_type !== ctx.on.type || event.subject_id !== ctx.on.id) { showError(`That event isn’t on this ${ctx.on.type}. It may have been deleted.`); return false; }
    ctx.event = event;
    ctx.linkedExpense = await expenseRepo.getOneByEvent(event.id);
    // A type this edition doesn't offer (a Pro show restored into Lite) keeps its own.
    if (!ctx.types.some((t) => t.value === event.event_type)) ctx.types = [...ctx.types, descriptor(EVENT_TYPES, event.event_type)];
    ctx.draft = startDraft({ event, types: ctx.types, linkedExpense: ctx.linkedExpense, contacts: ctx.choices.contacts, today: ctx.today });
    Object.assign(ctx.draft, { remind: event.reminder_date ? 'pick' : '', remindOn: event.reminder_date || '' });
    ctx.mode = 'form';
    return true;
  }
  const prefill = prefillFromParams(new URLSearchParams(location.search)) || (param('type') ? { event_type: param('type') } : null);
  if (prefill && EVENT_TYPES.some((t) => t.value === prefill.event_type)) {
    ctx.draft = startDraft({ prefill, types: ctx.types, contacts: ctx.choices.contacts, today: ctx.today });
    ctx.draft.remind = '';
    ctx.mode = 'form';
  }
  return true;
}
// A litter's or a pairing's event.
async function loadOther() {
  const type = param('litter') ? 'litter' : 'pairing';
  const rec = await (type === 'litter' ? litterRepo : pairingRepo).getById(param(type));
  if (!rec) { showError(`That ${type} isn’t in your records. It may have been deleted.`); return; }
  const parents = new Map(await Promise.all([rec.dam_id, rec.sire_id].filter(Boolean).map(async (x) => [x, nameOf(await dogRepo.getById(x))])));
  ctx.on = { type, id: rec.id, rec, dam: parents.get(rec.dam_id) || '', name: litterName(rec, (x) => parents.get(x) || '') };
  ctx.types = eventTypesFor(type);
  if (type === 'litter') {
    const roster = rosterOf(rec.id, await dogRepo.getByLitter(rec.id));
    ctx.pups = homePups(roster, (await Promise.all(roster.map((d) => saleRepo.getByDog(d.id)))).flat());
  }
  ctx.choices = await loadEventChoices(type === 'litter' ? [...ctx.types, ...eventTypesFor('dog')] : ctx.types);
  if (!(await loadEvent(param('id'), `${type}.html?id=${enc(rec.id)}&s=${type === 'litter' ? 'history' : 'breeding'}`))) return;
  setTitle();
  draw();
}

async function main() {
  if (param('litter') || param('pairing')) { await loadOther(); return; }
  const dogId = param('dog');
  const dog = dogId ? await dogRepo.getById(dogId) : null;
  if (!dog) { showError('That dog isn’t in your records. It may have been deleted.'); return; }
  ctx.dog = dog;
  ctx.on = { type: 'dog', id: dog.id, name: nameOf(dog) };
  const hub = (s) => `dog.html?id=${enc(dog.id)}&s=${s}`;
  ctx.types = eventTypesFor('dog');
  ctx.choices = await loadEventChoices(ctx.types);
  const id = param('id');
  if (param('test')) {
    const [events, usual] = await Promise.all([
      Promise.all(TEST_TYPES.map((t) => eventRepo.getByType(t))).then((x) => x.flat()),
      kennelRepo.getVocabulary()
    ]);
    const mine = await eventRepo.getForSubject('dog', dog.id);
    const done = new Set(mine.filter((e) => !e.is_archived).flatMap((e) => testMatchTokensOf(e)).map((x) => String(x).trim().toLowerCase()));
    const todo = unloggedPlanned(dog, mine, testMatchTokensOf);
    ctx.test = { events, usual, done, todo, results: testResultSuggestions(await eventRepo.getTestResultValues()) };
    ctx.draft = { event_date: ctx.today, tname: param('name') || todo[0] || '', tkind: '', tresult: '', toutcome: '', tlab: '', cost: '', notes: '', tfamily: '', dogtests: dog.waitlist_tests || '', details: {} };
    ctx.mode = 'test';
    ctx.back = hub('health');
  } else if (!(await loadEvent(id, hub('history')))) return;
  setTitle();
  draw();
}

main().catch((e) => showError(e.message || String(e)));
