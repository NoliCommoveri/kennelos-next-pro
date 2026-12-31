// datedItems.js — the one list of dated things (UI Redesign plan D49): the dates already in
// her records (a litter due, a heat expected, a fee, deposit or payment due, a turn's
// deadline, picks opening, a shot due again, a stud trip, a lease), beside her events and
// reminders. The Calendar shows all of them; Home sorts what matters now into two boxes:
//   To do      what needs her: suggestions to act on, anything overdue, today's events and
//              the reminders whose day has come;
//   Coming up  what's scheduled and needs nothing yet, soonest first.
//
// Derived every time, never stored. Nothing here reads a table: data/datedItemsLoad.js
// loads the records and passes them in, so tests drive every rule.
//
// One thing, one row (the owner's rule: the same information never twice in one view).
// Every item names the facts it tells (`due:<litter>`, `fee:<entry>`, `event:<id>` …) and a
// nudge names the ones it covers (`covers`, data/nudges.js); Home never draws two rows, or a
// row and a tile, for one fact.
import { addDaysToYMD } from './dateUtils.js';
import { eventDueState } from './eventRepo.js';
import { descriptor, EVENT_TYPES, isOpenSale, PAIRING_ENDED_STATUSES, WHELPED_OR_LATER } from './vocab.js';
import { pairName, dayDate, eventIcon, subjectHref, nudgeLook } from './homeStages.js';
import { heatForecast, heatStarts, isCareDog, livesHere } from './dogCare.js';
import { readyDateOf } from './goHome.js';
import { TERMINAL_CONTRACT_STATUSES } from './contractRepo.js';
import { depositDueOf } from './saleChecks.js';
import { saleExtraCharges, stepDueDate, stepLabel } from './extraCharges.js';
import { hasSchedule } from './paymentSchedule.js';
import { ourStudPairingIds, studBoardingFor, travellingDogId, pickReadyDate, pickDue } from './studRules.js';
import { openTurns, plannedOpening, timeLabel, waitlistConfig, businessDays, entryName, isManuallyPaused } from './waitlistRules.js';

const ymd = (v) => (typeof v === 'string' && /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/.test(v) ? v : '');
const enc = encodeURIComponent;
const byId = (list) => new Map((list || []).map((r) => [r.id, r]));
const money = (n) => `$${Number(n || 0).toLocaleString('en-US', { minimumFractionDigits: Number(n) % 1 ? 2 : 0, maximumFractionDigits: 2 })}`;

// Each kind of record date: its name on the calendar, its badge there, its icon and tone.
export const DATE_KINDS = Object.freeze({
  due: { label: 'Due date', badge: 'badge-purple', icon: 'baby', tone: 'green' },
  planned: { label: 'Planned breeding', badge: 'badge-purple', icon: 'heart-handshake', tone: 'violet' },
  bred: { label: 'Bred', badge: 'badge-purple', icon: 'heart-handshake', tone: 'violet' },
  born: { label: 'Born', badge: 'badge-green', icon: 'baby', tone: 'green' },
  heat: { label: 'Heat expected', badge: 'badge-amber', icon: 'flame', tone: 'amber' },
  picks: { label: 'Deposits open', badge: 'badge-green', icon: 'list-ordered', tone: 'blue' },
  ready: { label: 'Ready to go home', badge: 'badge-green', icon: 'car', tone: 'green' },
  fee: { label: 'Application fee due', badge: 'badge-amber', icon: 'wallet', tone: 'amber' },
  turn: { label: 'Answer due', badge: 'badge-blue', icon: 'clock', tone: 'amber' },
  pause: { label: 'Pause ends', badge: 'badge-gray', icon: 'list-ordered', tone: 'blue' },
  deposit: { label: 'Deposit due', badge: 'badge-amber', icon: 'wallet', tone: 'amber' },
  payment: { label: 'Payment due', badge: 'badge-amber', icon: 'wallet', tone: 'amber' },
  shot: { label: 'Shot due', badge: 'badge-blue', icon: 'syringe', tone: 'blue' },
  stud: { label: 'Stud service', badge: 'badge-purple', icon: 'concierge-bell', tone: 'blue' },
  lease: { label: 'Lease', badge: 'badge-neutral', icon: 'file-pen-line', tone: 'blue' },
});

// A date that slipped by with no nudge of its own asks for this long; after that it's
// history (old records she brought in), and only the calendar shows it.
export const OVERDUE_ASK_DAYS = 60;
// Her own reminder on a heat or a shot stands for the next one from this long before it on
// (later too: she put it off). One set well ahead of that is about something else.
const REMINDER_LEAD_DAYS = 45;
// A shot this close to the due date counts as that one, when either has no vaccine named.
const SHOT_EARLY_DAYS = 21;

export const eventFact = (id) => `event:${id}`;
export const stayFact = (id) => `stay:${id}`;
const isVaccination = (e) => e.event_type === 'vaccination' && e.subject_type === 'dog' && !e.is_archived;
const vaccineName = (e) => String(e.details?.vaccine || '').toLowerCase().replace(/#?\s*\d+(st|nd|rd|th)?\b|\bbooster\b|[^a-z]+/g, ' ').trim();
// The next one's name: the vaccine without which dose the last one was ("Parvo", never "Parvo first shot").
const DOSE = /#\s*\d+|\b(first|second|third|fourth|fifth|final|1st|2nd|3rd|[4-9]th)\b|\b(shots?|doses?|boosters?|vaccinations?|vaccines?)\b/gi;
export const vaccineLabel = (e) => String(e.details?.vaccine || '').replace(DOSE, ' ').replace(/\s+/g, ' ').replace(/^[\s,·:()-]+|[\s,·:()-]+$/g, '') || 'vaccination';

// The steps of a sale's extras still to pay on their own dates (Family Requests plan §3.1).
// On a sale with a payment schedule, only an extra on its own dates (`own_due_dates`) keeps
// them; any other is paid through the schedule. A step due before pickup reads the pup's
// latest pickup date. → [{ sale, extra, step, date }]. The extra-due nudge reads this too.
export function extraSteps(sales, events, kennelsById = new Map()) {
  const pickup = new Map();
  for (const e of events) {
    if (e.event_type !== 'placement' || e.subject_type !== 'dog' || !e.event_date || e.is_archived) continue;
    if (!pickup.has(e.subject_id) || e.event_date > pickup.get(e.subject_id)) pickup.set(e.subject_id, e.event_date);
  }
  const out = [];
  for (const sale of sales) {
    if (sale.is_archived || !isOpenSale(sale) || sale.balance_paid_date) continue;
    const scheduled = hasSchedule(sale);
    for (const extra of saleExtraCharges(sale)) {
      if (scheduled && extra.own_due_dates !== true) continue;
      for (const step of extra.payments || []) {
        if (step.paid_date) continue;
        const date = stepDueDate(step, { sale, pickupDate: pickup.get(sale.dog_id) || '', openDays: businessDays(waitlistConfig(kennelsById.get(sale.kennel_id))) });
        if (date) out.push({ sale, extra, step, date });
      }
    }
  }
  return out;
}

/**
 * The dates in her records, past and to come, soonest first.
 *   today, flags (editionFlags)
 *   dogs, litters, pairings, events, contacts, kennels, sales, entries, offers,
 *   studServices, contracts   everything on record, archived too
 *   statements                Map(saleId → paymentStatement) for the open sales
 *   inScope(record), dogInScope(dog)   the active kennel (everything without them)
 * → [{ key, kind, date, subject, what, note, href, facts, act, series? }]
 *   act     it needs her once its date passes (a payment, a due litter), not just a mark
 *   series  the several dates of one thing (a sale's payments): Home shows the next one
 */
export function recordDates({
  today, flags = {}, dogs = [], litters = [], pairings = [], events = [], contacts = [], kennels = [], sales = [],
  statements = new Map(), entries = [], offers = [], studServices = [], contracts = [],
  inScope = () => true, dogInScope = () => true,
}) {
  const out = [];
  const add = (kind, date, item) => { if (ymd(date)) out.push({ kind, date, note: '', act: false, ...item }); };
  const live = (r) => r && !r.is_archived && inScope(r);
  const dogsById = byId(dogs); const littersById = byId(litters); const pairingsById = byId(pairings);
  const contactsById = byId(contacts); const kennelsById = byId(kennels); const entriesById = byId(entries);
  const nameOf = (id) => dogsById.get(id)?.call_name || dogsById.get(id)?.registered_name || '';
  const litterName = (l) => l.nickname || pairName(l, dogsById);
  const litterHref = (l) => `litter.html?id=${enc(l.id)}`;
  const outgoing = flags.studServices === false ? new Set() : ourStudPairingIds(studServices, dogsById);
  const liveEvents = events.filter((e) => e && !e.is_archived);
  const onDay = (type, subjectType, id, date) => liveEvents.some((e) => e.event_type === type && e.subject_type === subjectType && e.subject_id === id && e.event_date === date);

  // --- breeding ---
  // One due date per breeding: the Expected litter's when it's on file, else the pairing's.
  const litterOf = new Map();
  for (const l of litters) if (l.pairing_id && (!l.is_archived || l.status !== 'expected')) litterOf.set(l.pairing_id, l);
  for (const p of pairings.filter(live)) {
    if (PAIRING_ENDED_STATUSES.includes(p.status)) continue;
    const subject = pairName(p, dogsById);
    const href = `pairing.html?id=${enc(p.id)}`;
    if (p.status === 'planned') {
      if (!litterOf.has(p.id)) add('planned', p.planned_date, { key: `planned:${p.id}`, subject, what: 'planned breeding', href, facts: [`planned:${p.id}`], act: true });
      continue;
    }
    for (const date of new Set([p.planned_date, p.last_observed_date].filter((d) => ymd(d) && d <= today))) {
      if (!onDay('breeding_tie', 'pairing', p.id, date)) add('bred', date, { key: `bred:${p.id}:${date}`, subject, what: 'bred', href, facts: [`bred:${p.id}:${date}`] });
    }
    if (outgoing.has(p.id) || litterOf.has(p.id) || p.status === 'whelped') continue;
    add('due', p.expected_due_date, { key: `due:${p.id}`, subject, what: 'due', href, facts: [`due:${p.id}`], act: true });
  }
  for (const l of litters.filter(live)) {
    const p = l.pairing_id ? pairingsById.get(l.pairing_id) : null;
    const base = { subject: litterName(l), href: litterHref(l) };
    if (l.status === 'expected') {
      if (p && (outgoing.has(p.id) || PAIRING_ENDED_STATUSES.includes(p.status))) continue;
      add('due', ymd(p?.expected_due_date) || l.whelp_date, { ...base, key: `due:${l.id}`, what: 'due', facts: [`due:${l.id}`, ...(p ? [`due:${p.id}`] : [])], act: true });
    } else if (WHELPED_OR_LATER.includes(l.status) && ymd(l.whelp_date) && l.whelp_date <= today && !onDay('whelping_summary', 'litter', l.id, l.whelp_date)) {
      add('born', l.whelp_date, { ...base, key: `born:${l.id}`, what: 'born', facts: [`born:${l.id}`] });
    }
    if (['whelped', 'weaning', 'ready'].includes(l.status)) {
      add('ready', readyDateOf(l), { ...base, key: `ready:${l.id}`, what: 'ready to go home', facts: [`ready:${l.id}`] });
    }
    if (flags.waitlist && !l.waitlist_off && !l.picks_opened_date && !['sold', 'closed'].includes(l.status)) {
      const open = plannedOpening(l, waitlistConfig(kennelsById.get(l.kennel_id) || null));
      if (open) add('picks', open.date, { ...base, key: `picks:${l.id}`, what: 'deposits open', note: timeLabel(open.time), facts: [`picks:${l.id}`] });
    }
  }
  const myDogs = dogs.filter((d) => !d.is_archived && dogInScope(d));
  for (const h of heatForecast(myDogs, liveEvents, today, { pairings, litters })) {
    add('heat', h.next, { key: `heat:${h.dog.id}`, subject: nameOf(h.dog.id) || 'She', what: 'heat expected', href: `dog.html?id=${enc(h.dog.id)}`, facts: [`heat:${h.dog.id}`] });
  }

  // --- a shot due again: the latest of each vaccine, until a later one is on record ---
  const delivered = new Set(sales.filter((s) => !s.is_archived && s.status === 'delivered').map((s) => s.dog_id));
  const shots = new Map();
  for (const e of liveEvents.filter(isVaccination)) { if (!shots.has(e.subject_id)) shots.set(e.subject_id, []); shots.get(e.subject_id).push(e); }
  for (const d of myDogs) {
    if (!shots.has(d.id) || !isCareDog(d) || !livesHere(d) || (d.status === 'puppy' && delivered.has(d.id))) continue;
    for (const e of shots.get(d.id)) {
      const due = ymd(e.details?.next_due);
      if (!due || due <= (e.event_date || '')) continue;
      const name = vaccineName(e);
      const later = shots.get(d.id).some((x) => x.id !== e.id && (x.event_date > e.event_date || (x.event_date === e.event_date && String(x.created_at || '') > String(e.created_at || '')))
        && (vaccineName(x) && name ? vaccineName(x) === name : x.event_date >= addDaysToYMD(due, -SHOT_EARLY_DAYS)));
      if (later) continue;
      add('shot', due, { key: `shot:${e.id}`, subject: nameOf(d.id) || 'Unnamed', subjectId: d.id, what: `${vaccineLabel(e)} due`, href: `dog.html?id=${enc(d.id)}`, facts: [`shot:${e.id}`], act: true });
    }
  }

  // --- the waitlist ---
  if (flags.waitlist) {
    const who = (e) => entryName(e, contactsById.get(e.contact_id));
    for (const e of entries.filter(live)) {
      const href = `waitlist-entry.html?id=${enc(e.id)}`;
      if (e.status === 'approved') add('fee', e.fee_due_date, { key: `fee:${e.id}`, subject: who(e), what: 'application fee due', href, facts: [`fee:${e.id}`], act: true });
      if (e.status === 'active' && ymd(e.paused_until) && isManuallyPaused(e, addDaysToYMD(today, -1))) add('pause', addDaysToYMD(e.paused_until, 1), { key: `pause:${e.id}`, subject: who(e), what: 'pause ends', href, facts: [`pause:${e.id}`] });
    }
    for (const t of openTurns(offers.filter(live), null, { includeHeld: true })) {
      const e = entriesById.get(t.entry_id);
      if (!e) continue;
      const pick = t.offers.find((o) => o.chosen_dog_id);
      add('turn', t.respond_by_date, {
        key: `turn:${t.id}`, subject: who(e), what: pick ? `deposit due for ${nameOf(pick.chosen_dog_id) || 'their pick'}` : 'answer due',
        note: timeLabel(t.respond_by_time), href: `litter.html?id=${enc((pick || t.offers[0]).litter_id)}`, facts: [`turn:${t.id}`], act: true,
      });
    }
  }

  // --- money ---
  const turnSales = new Set(offers.filter((o) => !o.is_archived && o.outcome === 'open' && o.sale_id).map((o) => o.sale_id));
  const openSales = sales.filter((s) => live(s) && isOpenSale(s));
  const buyer = (s) => contactsById.get(s.buyer_contact_id)?.name || (s.side_entry_id && entriesById.has(s.side_entry_id) ? entryName(entriesById.get(s.side_entry_id), contactsById.get(entriesById.get(s.side_entry_id).contact_id)) : '') || 'The buyer';
  const forPup = (s) => (nameOf(s.dog_id) ? `for ${nameOf(s.dog_id)}` : '');
  const saleHref = (s) => `sale.html?id=${enc(s.id)}`;
  for (const s of openSales) {
    // A turn's pick waits on its deposit by the turn's own deadline: that row says it.
    if (s.status === 'deposit_pending' && !(flags.waitlist && turnSales.has(s.id))) {
      add('deposit', depositDueOf(s), { key: `deposit:${s.id}`, subject: buyer(s), what: 'deposit due', note: forPup(s), href: saleHref(s), facts: [`deposit:${s.id}`], act: true });
    }
    const st = statements.get(s.id);
    for (const d of st && !st.ended ? st.dueDates : []) {
      if (!(d.owed > 0)) continue;
      const what = d.isFinal ? (st.dueDates.length > 1 ? 'final payment due' : 'payment due') : `${d.label} due`;
      add('payment', d.date, { key: `payment:${s.id}:${d.id}`, subject: buyer(s), what, note: `${money(d.owed)} ${forPup(s)}`.trim(), href: saleHref(s), facts: [`payment:${s.id}:${d.id}`], act: true, series: `payment:${s.id}` });
    }
  }
  if (flags.extraCharges) {
    for (const { sale, extra, step, date } of extraSteps(openSales, events, kennelsById)) {
      add('payment', date, { key: `extra:${sale.id}:${extra.id}:${step.id}`, subject: buyer(sale), what: `${stepLabel(extra, step)} due`, note: `${step.amount ? money(step.amount) : ''} ${forPup(sale)}`.trim(), href: saleHref(sale), facts: [`extra:${sale.id}:${extra.id}:${step.id}`], act: true, series: `extra:${sale.id}:${extra.id}` });
    }
  }

  // --- stud services and leases ---
  if (flags.studServices !== false) {
    for (const s of studServices.filter(live)) {
      if (['cancelled', 'failed'].includes(s.status)) continue;
      const href = `stud-service.html?id=${enc(s.id)}`;
      const dog = nameOf(travellingDogId(s)) || nameOf(s.our_dog_id) || 'Stud service';
      // Its boarding on the calendar is the same trip.
      if (!studBoardingFor(s, events)) {
        const out1 = s.direction === 'to_us' ? 'arrives for stud service' : s.direction === 'shipped' ? 'semen ships' : 'leaves for stud service';
        add('stud', s.sent_date, { key: `studout:${s.id}`, subject: dog, what: out1, href, facts: [`studout:${s.id}`], act: s.status === 'arranged' });
        if (s.returned_date !== s.sent_date) add('stud', s.returned_date, { key: `studback:${s.id}`, subject: dog, what: s.direction === 'to_us' ? 'goes home from stud service' : 'back from stud service', href, facts: [`studback:${s.id}`], act: s.status !== 'completed' });
      }
      const ready = pickReadyDate(s);
      if (ready && pickDue(s, dogs, ready)) add('stud', ready, { key: `studpick:${s.id}`, subject: `${nameOf(s.our_dog_id) || 'Our stud'} × ${nameOf(s.partner_dog_id) || 'partner'}`, what: 'pick puppy ready', href, facts: [`studpick:${s.id}`], act: true });
    }
  }
  if (flags.contracts) {
    for (const c of contracts.filter(live)) {
      if (c.contract_type !== 'lease' || TERMINAL_CONTRACT_STATUSES.includes(c.status)) continue;
      const subject = nameOf(c.related_dog_id) || c.title || 'Lease';
      const href = `contract.html?id=${enc(c.id)}`;
      add('lease', c.lease_start_date, { key: `leasestart:${c.id}`, subject, what: 'lease starts', href, facts: [`leasestart:${c.id}`] });
      if (c.lease_end_date !== c.lease_start_date) add('lease', c.lease_end_date, { key: `leaseend:${c.id}`, subject, what: 'lease ends', href, facts: [`leaseend:${c.id}`], act: true });
    }
  }
  return out.sort((a, b) => a.date.localeCompare(b.date) || a.key.localeCompare(b.key));
}

// The facts her own pending reminder speaks for, so the app's version steps aside: the
// shot it was set for, and the heat predicted near it.
export function reminderFacts(ev, dogEvents, heatDates = new Map()) {
  const facts = [];
  const stands = (date) => Boolean(date) && ev.reminder_date >= addDaysToYMD(date, -REMINDER_LEAD_DAYS);
  if (isVaccination(ev) && stands(ymd(ev.details?.next_due))) facts.push(`shot:${ev.id}`);
  if (ev.event_type === 'heat_cycle' && ev.subject_type === 'dog' && heatStarts(ev.subject_id, dogEvents).pop() === ev.event_date
    && stands(heatDates.get(ev.subject_id))) facts.push(`heat:${ev.subject_id}`);
  return facts;
}

const isPendingReminder = (e) => !e.is_archived && Boolean(ymd(e.reminder_date)) && !e.reminder_dismissed;

/**
 * The Calendar's items: every event, every pending reminder, every record date.
 *   events   her events in scope; records: recordDates(); spanOf(ev) → { start, end, open }
 * On one day a thing shows once: a reminder set for its event's own day is that event, and
 * a date her reminder stands for on the same day is the reminder.
 * → [{ kind: 'event' | 'reminder' | 'record', ev? , rec?, start, end, open? }]
 */
export function calendarItems({ events = [], records = [], spanOf }) {
  const live = events.filter((e) => e && !e.is_archived);
  const items = live.filter((e) => ymd(e.event_date)).sort((a, b) => a.event_date.localeCompare(b.event_date)).map((ev) => ({ kind: 'event', ev, ...spanOf(ev) }));
  const heatDates = new Map(records.filter((r) => r.kind === 'heat').map((r) => [r.facts[0].slice(5), r.date]));
  const spoken = new Set();
  for (const ev of live.filter(isPendingReminder)) {
    for (const f of reminderFacts(ev, live, heatDates)) spoken.add(`${f}@${ev.reminder_date}`);
    if (ev.reminder_date === ev.event_date) continue;
    items.push({ kind: 'reminder', ev, start: ev.reminder_date, end: ev.reminder_date });
  }
  for (const rec of records) {
    if (rec.facts.some((f) => spoken.has(`${f}@${rec.date}`))) continue;
    items.push({ kind: 'record', rec, start: rec.date, end: rec.date });
  }
  return items;
}

// --- Home's two boxes ------------------------------------------------------------------
export const WEEK_DAYS = 7;

const daysAfter = (a, b) => Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 864e5);
/** "Today", "Tomorrow", "Wed Nov 25", with the year once it's another year and not close. */
export function whenText(date, today) {
  const n = daysAfter(today, date);
  if (n === 0) return 'Today';
  if (n === 1) return 'Tomorrow';
  return `${dayDate(date)}${date.slice(0, 4) !== today.slice(0, 4) && Math.abs(n) > 60 ? `, ${date.slice(0, 4)}` : ''}`;
}
const wasText = (date, today) => (daysAfter(date, today) === 1 ? 'yesterday' : whenText(date, today));
const OVERDUE = { label: 'Overdue', tone: 'red' };

// The time of day on an event, as she typed it.
const timeOf = (e) => String(e.details?.placement_time || e.details?.dropoff_time || e.details?.ring_time || '').trim();

/** "Birch", "Birch, Cedar", "Birch, Cedar and 4 more". */
export function namesText(names) {
  const u = [...new Set(names)];
  return u.length <= 2 ? u.join(', ') : u.length === 3 ? u.join(', ') : `${u.slice(0, 2).join(', ')} and ${u.length - 2} more`;
}

/**
 * Home's To do and Coming up.
 *   today
 *   events      her events, in scope (any; archived ones are left out)
 *   records     recordDates()
 *   nudges      computeNudges(): `covers` (facts), `opens` (its row goes straight to its page), and `soon` with its `date` (still ahead,
 *               asking nothing yet, so it belongs to Coming up)
 *   isDismissed(key)
 *   away        dogs away from home, stays: dogs staying with her (awayBoard)
 *   label(ev)   the event's subject in words; typeLabel(type); dogName(id)
 *   litterIdOf(dogId)   a pup's litter, so its pickup speaks for the litter's ready date
 * → { todo: [row], coming: [row], ongoing: [row] }, a row being
 *   { key, icon, tone, title, sub, pill?, date, href, facts, nudge?, dismissKeys?, doneIds?, reminderIds?, parts? }
 *   nudge        opens that nudge's sheet
 *   dismissKeys  overdue with no nudge of its own: Dismiss hides them
 *   doneIds      events Done marks; reminderIds: reminders Done puts away
 *   parts        [{ name, href }] when one row stands for several dogs
 *   ongoing: dogs away with no return date (no date to sort by, still worth seeing)
 */
export function homeLists({
  today, events = [], records = [], nudges = [], isDismissed = () => false, away = [], stays = [],
  label, typeLabel, dogName = () => '—', litterIdOf = () => null,
}) {
  const liveEvents = events.filter((e) => e && !e.is_archived && ymd(e.event_date));
  const heatDates = new Map(records.filter((r) => r.kind === 'heat').map((r) => [r.facts[0].slice(5), r.date]));
  const factsOf = (e) => [eventFact(e.id), ...(e.event_type === 'placement' && litterIdOf(e.subject_id) ? [`ready:${litterIdOf(e.subject_id)}`] : [])];
  const used = new Set();
  const take = (row) => { for (const f of row.facts) used.add(f); return row; };
  const free = (facts) => !facts.some((f) => used.has(f));

  // One row for the same thing on several dogs the same day (a litter's shots).
  const nameKey = (e) => e.title || typeLabel(e.event_type);
  const eventRows = (list, make) => {
    const groups = new Map();
    for (const e of list) {
      const k = `${e.event_type}|${nameKey(e).trim().toLowerCase()}|${make.date(e)}|${e.subject_type}|${make.split?.(e) || ''}`;
      if (!groups.has(k)) groups.set(k, []);
      groups.get(k).push(e);
    }
    return [...groups.values()].map((g) => {
      const e = g[0];
      const uniq = new Map(g.map((x) => [x.subject_id, x]));
      const many = uniq.size > 1;
      const hrefOf = (x) => subjectHref(x, `&openEvent=${enc(x.id)}`);
      const names = [...uniq.values()].map((x) => label(x));
      const row = make.row(e, g);
      return {
        icon: eventIcon(e.event_type), title: `${namesText(names)} · ${nameKey(e)}`, date: make.date(e),
        href: many ? `calendar.html?m=${e.event_date.slice(0, 7)}&d=${e.event_date}` : hrefOf(e),
        ...(many ? { parts: [...uniq.values()].map((x) => ({ name: label(x), href: hrefOf(x) })) } : {}),
        ...row,
        facts: [...new Set(g.flatMap((x) => [...factsOf(x), ...(make.facts?.(x) || [])]))],
      };
    });
  };
  // Record dates of one kind on several dogs the same day share a row too.
  const recordRows = (list, make) => {
    const groups = new Map();
    for (const r of list) {
      const k = r.kind === 'shot' ? `${r.kind}|${r.what.toLowerCase()}|${r.date}` : `${r.kind}|${r.subject}|${r.what}|${r.date}|${r.note}`;
      if (!groups.has(k)) groups.set(k, []);
      groups.get(k).push(r);
    }
    return [...groups.values()].map((g) => {
      const r = g[0];
      const kind = DATE_KINDS[r.kind];
      const many = new Set(g.map((x) => x.subject)).size > 1;
      return {
        icon: kind.icon, tone: kind.tone, title: `${namesText(g.map((x) => x.subject))} · ${r.what}`, date: r.date, href: many ? `calendar.html?m=${r.date.slice(0, 7)}&d=${r.date}` : r.href,
        ...(many ? { parts: g.map((x) => ({ name: x.subject, href: x.href })) } : {}),
        facts: g.flatMap((x) => x.facts), ...make(r, g),
      };
    });
  };

  // Her own reminders come first in who speaks: what they stand for is theirs, now or on the
  // day she put it off to.
  const reminders = liveEvents.filter(isPendingReminder);
  const dueReminders = reminders.filter((e) => e.reminder_date <= today);
  const spoken = new Set(reminders.flatMap((e) => reminderFacts(e, liveEvents, heatDates)));

  // --- To do ---
  const red = []; const now = []; const rest = [];
  const showing = nudges.filter((n) => !isDismissed(n.key));
  const everNudged = new Set(nudges.filter((n) => !n.soon).flatMap((n) => n.covers || []));
  // Closing out a pairing whose dog died answers its due date: "has she whelped?" isn't asked.
  const closing = new Set(nudges.filter((n) => n.key.startsWith('deceased-pairing:')).flatMap((n) => n.covers || []));
  for (const n of showing.filter((x) => !x.soon)) {
    const covers = n.covers || [];
    if (covers.some((f) => closing.has(f)) && !(n.key.startsWith('deceased-pairing:') && free(covers))) continue;
    if (covers.length && covers.every((f) => spoken.has(f))) continue;
    const look = nudgeLook(n.key);
    (look.tone === 'red' ? red : rest).push(take({ key: `n:${n.key}`, ...(n.opens ? {} : { nudge: n.key }), icon: look.icon, tone: look.tone, title: n.title, sub: n.detail, date: '', href: n.subjectHref, facts: [...covers] }));
  }
  const state = (e) => eventDueState(e, today);
  const overdue = liveEvents.filter((e) => state(e) === 'overdue' && free([eventFact(e.id)]) && !everNudged.has(eventFact(e.id)));
  red.push(...eventRows(overdue, {
    date: (e) => e.event_date,
    row: (e, g) => ({ key: `o:${e.id}`, tone: 'red', sub: `Was due ${wasText(e.event_date, today)}`, pill: OVERDUE, doneIds: g.map((x) => x.id) }),
  }).map(take));
  now.push(...eventRows(liveEvents.filter((e) => state(e) === 'due' && free([eventFact(e.id)])), {
    date: (e) => e.event_date,
    row: (e, g) => ({ key: `t:${e.id}`, tone: 'blue', sub: ['Today', g.length === 1 ? timeOf(e) : ''].filter(Boolean).join(' · '), doneIds: g.map((x) => x.id) }),
  }).map(take));
  const remindRows = eventRows(dueReminders.filter((e) => free([eventFact(e.id)])), {
    date: (e) => e.reminder_date,
    split: (e) => (state(e) === 'upcoming' ? e.event_date : ''),
    facts: (e) => reminderFacts(e, liveEvents, heatDates),
    row: (e, g) => {
      const ahead = state(e) === 'upcoming';
      const late = e.reminder_date < today && !ahead;
      return {
        key: `r:${e.id}`, tone: late ? 'red' : 'amber', pill: late ? OVERDUE : null, reminderIds: g.map((x) => x.id),
        // A heads-up says when the thing itself is; a follow-up, when it was to be done.
        sub: ahead ? whenText(e.event_date, today) : late ? `Reminder for ${wasText(e.reminder_date, today)}` : 'Reminder for today',
      };
    },
  }).map(take);
  for (const r of remindRows) (r.pill ? red : now).push(r);
  // A record's date that slipped by, when no nudge asks about it (nor did one she dismissed).
  const oldest = addDaysToYMD(today, -OVERDUE_ASK_DAYS);
  const slipped = records.filter((r) => r.act && r.date < today && r.date >= oldest && free(r.facts) && !r.facts.some((f) => spoken.has(f)) && !r.facts.some((f) => everNudged.has(f)) && !isDismissed(`dated:${r.key}:${r.date}`));
  red.push(...recordRows(slipped, (r, g) => ({
    key: `d:${r.key}`, tone: 'red', pill: OVERDUE, sub: [`Was ${wasText(r.date, today)}`, r.note].filter(Boolean).join(' · '), dismissKeys: g.map((x) => `dated:${x.key}:${x.date}`),
  })).map(take));
  const byDate = (a, b) => (a.date || '').localeCompare(b.date || '');
  // Nudges carry no date: they lead their group, in the order they were worked out.
  const todo = [...red.filter((r) => !r.date), ...red.filter((r) => r.date).sort(byDate), ...now.sort(byDate), ...rest];

  // --- Coming up ---
  const coming = [];
  const push = (rows) => { for (const r of rows) coming.push(r); };
  const soonFor = new Map();
  for (const n of showing.filter((x) => x.soon)) for (const f of n.covers || []) soonFor.set(f, n);
  // Events still ahead: a day's event not done, and a stay or treatment that starts later.
  const isSpan = (e) => descriptor(EVENT_TYPES, e.event_type).duration === 'span';
  // One planned on an earlier day that starts today counts; one she logs today has begun.
  const planned = (e) => e.event_date > today || (e.event_date === today && String(e.created_at || today).slice(0, 10) < today);
  const ahead = liveEvents.filter((e) => (state(e) === 'upcoming' || (isSpan(e) && e.is_done !== true && planned(e))) && free([eventFact(e.id)]));
  push(eventRows(ahead, {
    date: (e) => e.event_date, split: (e) => timeOf(e),
    row: (e) => ({ key: `e:${e.id}`, tone: 'blue', sub: [whenText(e.event_date, today), timeOf(e)].filter(Boolean).join(' · ') }),
  }));
  const aheadIds = new Set(ahead.map((e) => e.id));
  // A reminder still ahead, unless its event is (that row is the thing she's reminded of).
  push(eventRows(reminders.filter((e) => e.reminder_date > today && !aheadIds.has(e.id) && free([eventFact(e.id)])), {
    date: (e) => e.reminder_date,
    facts: (e) => reminderFacts(e, liveEvents, heatDates),
    row: (e) => ({ key: `r:${e.id}`, tone: 'amber', sub: `${whenText(e.reminder_date, today)} · reminder` }),
  }));
  // A stay's last day: a dog coming home, or one leaving her care. (Its own fact: a reminder
  // set on the stay is about something else, unless it's for that day.)
  const remindedOn = new Set(reminders.map((e) => `${e.id}@${e.reminder_date}`));
  const ends = (list, word) => list.filter((r) => ymd(r.returnDate) && r.outDate <= today && r.returnDate >= today && free([stayFact(r.sourceId)]) && !remindedOn.has(`${r.sourceId}@${r.returnDate}`)).map((r) => ({
    key: `a:${r.sourceId}`, icon: 'house', tone: '', date: r.returnDate, title: `${dogName(r.dogId)} · ${word}`,
    sub: [whenText(r.returnDate, today), r.reason, word === 'back home' ? r.location : ''].filter(Boolean).join(' · '), href: r.href, facts: [stayFact(r.sourceId)],
  }));
  push(ends(away, 'back home'));
  push(ends(stays, 'stay ends'));
  const ongoing = away.filter((r) => !ymd(r.returnDate) && r.outDate <= today && free([stayFact(r.sourceId)])).map((r) => ({
    key: `a:${r.sourceId}`, icon: 'house', tone: '', date: '', title: `${dogName(r.dogId)} · away`,
    sub: [r.reason, r.location, 'no return date'].filter(Boolean).join(' · '), href: r.href, facts: [stayFact(r.sourceId)],
  }));
  const told = new Set(coming.flatMap((r) => r.facts));
  const next = new Set();
  const dated = records.filter((r) => {
    if (r.date < today || !free(r.facts) || r.facts.some((f) => told.has(f))) return false;
    if (!r.series) return true;
    if (next.has(r.series)) return false;
    next.add(r.series);
    return true;
  });
  push(recordRows(dated, (r, g) => {
    const n = g.length === 1 ? r.facts.map((f) => soonFor.get(f)).find(Boolean) : null;
    return { key: `d:${r.key}`, sub: [r.kind === 'heat' && r.date !== today ? `About ${whenText(r.date, today)}` : whenText(r.date, today), g.length === 1 ? r.note : ''].filter(Boolean).join(' · '), ...(n ? { nudge: n.key } : {}) };
  }));
  // A suggestion about a date to come that no record above carries still gets its row.
  const onRecord = new Set(records.flatMap((r) => r.facts));
  for (const n of showing.filter((x) => x.soon && ymd(x.date) && !(x.covers || []).some((f) => onRecord.has(f) || used.has(f)))) {
    const look = nudgeLook(n.key);
    coming.push({ key: `n:${n.key}`, nudge: n.key, icon: look.icon, tone: look.tone, title: n.title, sub: whenText(n.date, today), date: n.date, href: n.subjectHref, facts: [...(n.covers || [])] });
  }
  coming.sort((a, b) => byDate(a, b) || a.key.localeCompare(b.key));
  return { todo, coming, ongoing };
}

/**
 * The rows Home draws: To do's first `todoMax` until she asks for all, and Coming up's next
 * seven days, then what's later, up to `comingMax`; `more` counts the rest (the calendar has
 * them). `facts` are the ones on screen, for the tiles.
 */
export function homeRows({ todo, coming, ongoing }, { today, showAll = false, todoMax = 6, comingMax = 8 }) {
  const shownTodo = showAll || todo.length <= todoMax ? todo : todo.slice(0, todoMax);
  const weekEnd = addDaysToYMD(today, WEEK_DAYS - 1);
  const shown = coming.slice(0, comingMax);
  const week = shown.filter((r) => r.date <= weekEnd);
  const later = shown.filter((r) => r.date > weekEnd);
  return {
    todo: shownTodo, todoCount: todo.length, week, later, ongoing, more: coming.length - shown.length,
    caughtUp: !todo.length && !coming.length && !ongoing.length,
    facts: new Set([...shownTodo, ...shown].flatMap((r) => r.facts)),
  };
}
