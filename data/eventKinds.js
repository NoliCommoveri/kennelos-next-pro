// eventKinds.js — how a dog's events look and group in the forest look (UI Redesign plan
// Phase 3, batch B, §5.8; the prototype's EV_TYPES, EV_USED, timeline and D27's day groups):
//   - LOOK: each event type's icon, tone and group (Health, Breeding, Everyday, Shows);
//   - pickerGroups(dog, types): Add event's type chips: Frequent first (the four she adds
//     most), then each group; a type that doesn't fit the dog is left out (no heat cycle
//     for a male or a puppy). The three health-test types go through Log a test instead;
//   - summary(ev, contactName): a card's line (its details, the contact, the notes);
//   - dayGroups(events): the timeline's days: three or more events on one day show as one
//     card (D27), its lead the day's vet visit (else its first), the kinds counted;
//   - HISTORY_FILTER: the History filter's definition (filterSheet.createFilter), with Show
//     (Current / Archived; archived events stay out until it asks for them, owner 2026-12-03).
// Pure: no repo, no DOM.
import { EVENT_TYPES, descriptor } from './vocab.js';
import { TEST_TYPES } from './healthTestLog.js';

export const LOOK = {
  vaccination: ['syringe', 'blue', 'Health'],
  preventative: ['shield-check', 'blue', 'Health'],
  vet_visit: ['stethoscope', 'blue', 'Health'],
  screening_test: ['test-tube', 'blue', 'Health'],
  medication: ['pill', 'blue', 'Health'],
  illness: ['thermometer', 'red', 'Health'],
  injury: ['circle-alert', 'red', 'Health'],
  surgery: ['stethoscope', 'red', 'Health'],
  abnormalities: ['circle-alert', 'red', 'Health'],
  genetic_test: ['shield-check', 'violet', 'Health'],
  ofa_pennhip: ['shield-check', 'violet', 'Health'],
  breed_specific_test: ['shield-check', 'violet', 'Health'],
  heat_cycle: ['flame', 'amber', 'Breeding'],
  breeding_tie: ['heart', 'violet', 'Breeding'],
  progesterone_test: ['test-tube', 'blue', 'Breeding'],
  ultrasound: ['activity', 'violet', 'Breeding'],
  pregnancy_update: ['baby', 'green', 'Breeding'],
  whelping_summary: ['baby', 'green', 'Breeding'],
  weight_check: ['scale', 'gray', 'Everyday'],
  milestone: ['flag', 'green', 'Everyday'],
  evaluation: ['clipboard-check', 'green', 'Everyday'],
  boarding: ['house', 'gray', 'Everyday'],
  acquisition: ['house-plus', 'green', 'Everyday'],
  placement: ['heart-handshake', 'green', 'Everyday'],
  note: ['file-text', 'gray', 'Everyday'],
  show: ['trophy', 'blue', 'Shows'],
  title_earned: ['award', 'blue', 'Shows']
};
export const GROUPS = ['Health', 'Breeding', 'Everyday', 'Shows'];
export const FREQUENT = ['weight_check', 'vaccination', 'vet_visit', 'heat_cycle'];
const FALLBACK = ['file-text', 'gray', 'Everyday'];
export const lookOf = (type) => LOOK[type] || FALLBACK;

/** Does this type fit this dog? A heat cycle is for a grown female only. */
export function fits(dog, type) {
  if (type === 'heat_cycle') return dog?.sex === 'female' && dog?.status !== 'puppy';
  return true;
}

/**
 * Add event's chips: [{ label, types: [{ value, label, icon, tone }] }], Frequent first.
 * `types`: eventTypesFor('dog') (edition-filtered). Health tests are left out (Log a test).
 */
export function pickerGroups(dog, types) {
  const ok = types.filter((t) => !TEST_TYPES.includes(t.value) && fits(dog, t.value));
  const chip = (t) => ({ value: t.value, label: t.label, icon: lookOf(t.value)[0], tone: lookOf(t.value)[1] });
  const out = [{ label: 'Frequent', types: FREQUENT.map((v) => ok.find((t) => t.value === v)).filter(Boolean).map(chip) }];
  for (const g of GROUPS) {
    const list = ok.filter((t) => lookOf(t.value)[2] === g).map(chip);
    if (list.length) out.push({ label: g, types: list });
  }
  return out.filter((g) => g.types.length);
}

const fmt = (iso) => (/^\d{4}-\d{2}-\d{2}$/.test(iso || '') ? new Date(`${iso}T12:00:00`).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }) : '');
const optLabel = (f, v) => {
  const o = (f.options || []).find((x) => (x && typeof x === 'object' ? x.value : x) === v);
  return o && typeof o === 'object' ? o.label : v;
};

/** A card's line: its details as "Label: value", the contact, then the notes. */
export function summary(ev, contactName = '') {
  const typeDef = descriptor(EVENT_TYPES, ev.event_type);
  // A weight reads as one: "1 lb 4 oz".
  const lbs = Number(ev.details?.weight_lbs) || 0, oz = Number(ev.details?.weight_oz) || 0;
  const weight = ev.event_type === 'weight_check' && (lbs || oz) ? [lbs ? `${lbs} lb` : '', oz ? `${oz} oz` : ''].filter(Boolean).join(' ') : '';
  const parts = (typeDef.fields || [])
    .filter((f) => !(weight && ['weight_lbs', 'weight_oz'].includes(f.key)))
    .filter((f) => ev.details?.[f.key] != null && ev.details[f.key] !== '')
    .filter((f) => !(f.contactFallback && ev.related_contact_id))
    .map((f) => `${f.label}: ${f.type === 'date' ? fmt(ev.details[f.key]) : optLabel(f, ev.details[f.key])}`);
  if (weight) parts.unshift(weight);
  if (contactName) parts.push(`${typeof typeDef.relatedContact === 'string' ? typeDef.relatedContact : 'With'}: ${contactName}`);
  if (ev.notes) parts.push(ev.notes);
  return parts.join(' · ');
}

/** The date a card shows: a span as start – end ("ongoing" while open). */
export function whenText(ev) {
  if (descriptor(EVENT_TYPES, ev.event_type).duration === 'span') return `${fmt(ev.event_date)} – ${ev.event_end_date ? fmt(ev.event_end_date) : 'ongoing'}`;
  return fmt(ev.event_date);
}

// D27: a day with this many events or more shows as one card.
export const GROUP_AT = 3;
const PLURAL = { 'Vet visit': 'vet visits', Vaccination: 'vaccinations', 'Screening test': 'screening tests', Preventative: 'dewormers', 'Weight check': 'weight checks', Medication: 'medications' };
const ONE = { Preventative: 'dewormer' };

/** The kinds on one day, counted: "2 vaccinations · dewormer". */
export function kindsLine(events) {
  const by = new Map();
  for (const e of events) {
    const l = descriptor(EVENT_TYPES, e.event_type).label;
    by.set(l, (by.get(l) || 0) + 1);
  }
  const line = [...by].map(([l, n]) => (n > 1 ? `${n} ${PLURAL[l] || `${l.toLowerCase()}s`}` : (ONE[l] || l.toLowerCase()))).join(' · ');
  return line.charAt(0).toUpperCase() + line.slice(1);
}

/**
 * The timeline, newest first, as days: [{ date, events, grouped, lead }]. `grouped` when the
 * day has GROUP_AT or more; `lead` is its vet visit, else its first event.
 */
export function dayGroups(events) {
  const sorted = [...events].sort((a, b) => String(b.event_date || '').localeCompare(String(a.event_date || ''))
    || String(b.created_at || '').localeCompare(String(a.created_at || '')));
  const days = [];
  for (const e of sorted) {
    const last = days[days.length - 1];
    if (last && last.date === (e.event_date || '')) last.events.push(e);
    else days.push({ date: e.event_date || '', events: [e] });
  }
  return days.map((d) => ({ ...d, grouped: d.events.length >= GROUP_AT, lead: d.events.find((e) => e.event_type === 'vet_visit') || d.events[0] }));
}

/** History's filter (assets/filterSheet.js createFilter's `def`). */
export const HISTORY_FILTER = {
  date: 'Date',
  dd: ['Type'],
  get: {
    date: (e) => e.event_date,
    Show: (e) => (e.is_archived ? 'Archived' : 'Current'),
    Group: (e) => lookOf(e.event_type)[2],
    Type: (e) => descriptor(EVENT_TYPES, e.event_type).label
  },
  text: (e) => [e.title, e.notes, descriptor(EVENT_TYPES, e.event_type).label, ...Object.values(e.details || {}).filter((v) => typeof v === 'string' || typeof v === 'number')].join(' ')
};

/** What History lists: archived events only when Show asks for them. */
export function shownEvents(filtered, showSel = []) {
  return showSel.includes('Archived') ? filtered : filtered.filter((e) => !e.is_archived);
}
