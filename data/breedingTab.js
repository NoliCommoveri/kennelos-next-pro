// breedingTab.js — what the Breedings tab says about each litter, pairing and dam (UI Redesign
// plan Phase 4, §5.9; the prototype's S.litters), the screen being pages/breeding.js:
//   - litterCard: a litter's pill, its three facts (Bred, or Planned · Due · Day of 63 before the birth;
//     Whelped · Puppies · Ready after), how far along it is, and one line: its go-home days, else
//     whose turn it is to pick, else its puppies' plans;
//   - pairingLine: a pairing's one line (when she bred or plans to, when it's due);
//   - activeDams: her breeding females, each Whelping, In heat, Watching (a heat due soon or late), Bred,
//     Pregnant, Resting (nursing) or waiting on a later heat, in that order of what needs her;
//   - exportTable: More's Export litters and Export pairings;
//   - litterFilterDef, pairingFilterDef: the filter bar's groups (assets/filterSheet.js).
// Newest first is dogSections' litterWhen and pairingWhen. An expected litter's whelp_date is
// its due date. Pure: rows in, words out, and `today` is passed in.
import { pupCount, bornLine } from './pupCounts.js';
import { bornText, lastLine, whelpLine } from './whelping.js';
import { addDaysToYMD } from './dateUtils.js';
import { breedingDogs, livesHere, heatStarts, predictNextHeat, HEAT_NOTICE_DAYS, NURSING_DAYS } from './dogCare.js';
import { litterWhen, pairingWhen, ENDED_PAIRING } from './dogSections.js';
import { DUE_DAYS } from './litterPairing.js';
import { plural } from './dogLists.js';
import { FOSTER_DIRECTION, LITTER_STATUS, PAIRING_STATUS, PAIRING_TYPE, descriptor } from './vocab.js';

const READY_DAYS = 56;
// Past its date by more than this, a pregnancy left open says nothing about her now.
const AFTER_DUE_DAYS = 14;
// When the prototype says to start testing and to x-ray: day 5 of a heat, day 55 of a pregnancy.
export const PROGESTERONE_DAY = 5;
// Past this day of a heat untested, saying so no longer helps.
const PROGESTERONE_UNTIL = 14;
export const XRAY_DAY = 55;
// An x-ray from about this day on counts the puppies; before it, it's about something else.
const XRAY_COUNTS_FROM = 40;
const XRAY = /x-?\s?ray|radiograph/i;
// How long a heat with no end logged counts as still on.
const HEAT_DAYS = 21;

const LITTER_TONE = { expected: 'blue', whelped: 'green', weaning: 'green', ready: 'green', sold: 'gray', closed: 'gray' };
const PAIRING_TONE = { planned: 'blue', bred: 'violet', confirmed_pregnant: 'green', whelped: 'green' };
const label = (vocab, v) => (v ? descriptor(vocab, v)?.label || v : '');
// "Foster in", without the list's "— external dam".
const fosterWord = (v) => label(FOSTER_DIRECTION, v).split(' — ')[0];
const ms = (ymd) => Date.parse(`${ymd}T00:00:00Z`);
const daysBetween = (a, b) => Math.round((ms(b) - ms(a)) / 86400000);
const clampPct = (n) => Math.max(0, Math.min(100, Math.round(n)));
const newest = (when) => (a, b) => String(when(b) || '').localeCompare(String(when(a) || '')) || String(b.created_at || '').localeCompare(String(a.created_at || ''));

export const newestLitters = (list) => list.slice().sort(newest(litterWhen));
export const newestPairings = (list) => list.slice().sort(newest(pairingWhen));
export const litterPill = (l) => [label(LITTER_STATUS, l.status), LITTER_TONE[l.status] || 'gray'];
export const pairingPill = (p) => [label(PAIRING_STATUS, p.status), PAIRING_TONE[p.status] || 'gray'];

// When she was bred: the first tie, else the last one seen.
const bredOn = (p) => p?.planned_date || p?.last_observed_date || '';

function puppiesText(litter, pups) {
  const m = pups.filter((d) => d.sex === 'male').length;
  const f = pups.filter((d) => d.sex === 'female').length;
  const alive = litter.puppies_born_alive ?? litter.puppies_born_total;
  // Short of her numbers: hers, not the pups added so far (birth records aren't read here).
  const hers = bornLine(pupCount(litter, { dogs: pups }));
  if (hers) return hers;
  if (m || f) return `${m} M · ${f} F`;
  if (pups.length) return String(pups.length);
  return alive != null && alive !== '' ? String(alive) : 'Not entered';
}

function plansLine(pups) {
  const n = (v) => pups.filter((d) => d.disposition === v).length;
  const undecided = pups.filter((d) => !d.disposition || d.disposition === 'undecided').length;
  return [[n('available'), 'available'], [undecided, 'undecided'], [n('health_hold'), 'on hold'], [n('placed'), 'placed'], [n('keeping'), 'staying with you']]
    .filter(([c]) => c).map(([c, w]) => `${c} ${w}`).join(' · ');
}

/** The days its puppies go home, from their scheduled pickups: "Go-home weekend Nov 21–22". */
export function goHomeLine(pups, pickups, today, fmt = (d) => d) {
  const ids = new Set(pups.map((d) => d.id));
  const dates = [...new Set(pickups.filter((e) => !e.is_archived && e.event_type === 'placement' && e.subject_type === 'dog' && ids.has(e.subject_id) && e.event_date >= today).map((e) => e.event_date))].sort();
  if (!dates.length) return '';
  const [a, b] = [dates[0], dates[dates.length - 1]];
  const day = (d) => new Date(ms(d)).getUTCDay();
  if (a === b) return `Go-home ${fmt(a)}`;
  const span = a.slice(0, 7) === b.slice(0, 7) && !/^\d{4}-/.test(fmt(a)) && !/, \d{4}$/.test(fmt(a)) ? `${fmt(a)}–${Number(b.slice(8))}` : `${fmt(a)} to ${fmt(b)}`;
  return `Go-home ${day(a) === 6 && day(b) === 0 && daysBetween(a, b) === 1 ? 'weekend ' : ''}${span}`;
}

/** Whose turn it is on a litter whose picks are open. `turnNames`: the families with an open turn on it. */
export function picksLine(l, turnNames = []) {
  if (!l.picks_opened_date || ['sold', 'closed'].includes(l.status)) return '';
  if (!turnNames.length) return 'Picks open';
  const poss = (n) => `${n}’s turn`;
  return `Picks open · ${turnNames.length === 1 ? poss(turnNames[0]) : `${turnNames.length} families’ turns`}`;
}

/** When to x-ray for a count: her booked one, else from day 55; '' once she's had it. */
export function xrayText({ dog, bred, events, today, fmt = (d) => d }) {
  if (!bred) return '';
  const from = addDaysToYMD(bred, XRAY_COUNTS_FROM);
  const list = events.filter((e) => !e.is_archived && e.subject_type === 'dog' && e.subject_id === dog.id && e.event_date >= from
    && XRAY.test([e.title, e.details?.reason, e.details?.findings, e.notes].filter(Boolean).join(' '))).sort((a, b) => a.event_date.localeCompare(b.event_date));
  const booked = list.find((e) => e.event_date >= today && e.is_done !== true);
  if (booked) return `x-ray ${fmt(booked.event_date)}`;
  if (list.length) return '';
  const start = addDaysToYMD(bred, XRAY_DAY);
  return start > today ? `x-ray from ${fmt(start)}` : 'x-ray now';
}

/**
 * A litter's card.
 *   { pups: its Dog records, pairing, fosterPartner (a name), pickups (upcoming placement
 *     events), turnNames (families with an open turn on it), whelping (whelping.whelpInfo while
 *     it's being whelped), today, fmt (YYYY-MM-DD → words) }
 * → { pill, facts: [[label, value] ×3], pct (null once closed), line }
 */
export function litterCard(l, { pups = [], pairing = null, fosterPartner = '', pickups = [], turnNames = [], whelping = null, today, fmt = (d) => d }) {
  const foster = l.foster_direction ? `${fosterWord(l.foster_direction)}${fosterPartner ? ` · ${fosterPartner}` : ''}` : '';
  if (l.status === 'expected') {
    const tie = bredOn(pairing);
    const due = l.whelp_date || pairing?.expected_due_date || (tie ? addDaysToYMD(tie, DUE_DAYS) : '');
    const bred = tie || (due ? addDaysToYMD(due, -DUE_DAYS) : '');
    const day = bred ? daysBetween(bred, today) : null;
    const late = due && due < today ? `${plural(daysBetween(due, today), 'day')} past due` : '';
    const stage = pairing && !ENDED_PAIRING.has(pairing.status) && pairing.status !== 'whelped' ? label(PAIRING_STATUS, pairing.status) : '';
    return {
      pill: whelping ? [`Whelping · ${bornText(whelping)}`, 'amber'] : litterPill(l),
      facts: [[pairing?.status === 'planned' || bred > today ? 'Planned' : 'Bred', bred ? fmt(bred) : 'Not set'], ['Due', due ? fmt(due) : 'Not set'], ['Day', day == null || day < 0 ? 'Not yet' : `${day} of ${DUE_DAYS}`]],
      pct: day == null ? 0 : clampPct((day / DUE_DAYS) * 100),
      line: [whelping ? lastLine(whelping) : late || stage, foster].filter(Boolean).join(' · ')
    };
  }
  return {
    pill: litterPill(l),
    facts: [['Whelped', l.whelp_date ? fmt(l.whelp_date) : 'Not set'], ['Puppies', puppiesText(l, pups)], ['Ready', l.estimated_ready_date ? fmt(l.estimated_ready_date) : 'Not set']],
    pct: l.status === 'closed' ? null : l.whelp_date ? clampPct((daysBetween(l.whelp_date, today) / READY_DAYS) * 100) : 0,
    line: [goHomeLine(pups, pickups, today, fmt) || picksLine(l, turnNames) || plansLine(pups), foster].filter(Boolean).join(' · ')
  };
}

/** A pairing's line: "Bred Oct 6 and Oct 8 · due Dec 8", "Planned for Nov 27", or its litter's birth. */
export function pairingLine(p, { litter = null, pups = 0, fmt = (d) => d } = {}) {
  if (p.status === 'whelped') {
    return litter?.whelp_date ? `Whelped ${fmt(litter.whelp_date)}${pups ? ` · ${plural(pups, 'puppy', 'puppies')}` : ''}` : 'No litter recorded yet';
  }
  if (!p.status || p.status === 'planned') return p.planned_date ? `Planned for ${fmt(p.planned_date)}` : 'Date not set';
  const first = bredOn(p);
  const again = p.planned_date && p.last_observed_date && p.last_observed_date !== p.planned_date ? ` and ${fmt(p.last_observed_date)}` : '';
  return [
    first ? `Bred ${fmt(first)}${again}` : 'Breeding date not set',
    p.expected_due_date && !ENDED_PAIRING.has(p.status) ? `due ${fmt(p.expected_due_date)}` : ''
  ].filter(Boolean).join(' · ');
}

/** "Juniper × Ranger is bred, due Feb 4": a pairing whose litter isn't on her list yet. */
export function comingLine(p, { name, fmt = (d) => d }) {
  if (!p.status || p.status === 'planned') return `${name} is planned${p.planned_date ? ` for ${fmt(p.planned_date)}` : ''}`;
  return `${name} is ${p.status === 'bred' ? 'bred' : 'confirmed pregnant'}${p.expected_due_date ? `, due ${fmt(p.expected_due_date)}` : ''}`;
}

const STATES = {
  whelping: ['Whelping', 'amber', 'baby', 'amber'],
  heat: ['In heat', 'amber', 'flame', 'amber'],
  watching: ['Watching', 'amber', 'flame', 'amber'],
  bred: ['Bred', 'violet', 'heart', 'violet'],
  pregnant: ['Pregnant', 'green', 'baby', ''],
  resting: ['Resting', 'blue', 'moon', 'blue'],
  later: ['Not due', 'gray', 'calendar-clock', '']
};
const ORDER = Object.keys(STATES);

/**
 * Her breeding females living with her and where each one is.
 *   { dogs, events (heat cycles, and the vet visits an x-ray would be in), pairings, litters,
 *     whelping (whelping.whelpingByLitter), today, fmt }
 * → [{ dog, state, pill, icon, tone, line }], what needs her first, then soonest.
 */
export function activeDams({ dogs = [], events = [], pairings = [], litters = [], whelping = new Map(), today, fmt = (d) => d }) {
  const open = addDaysToYMD(today, -AFTER_DUE_DAYS);
  const out = breedingDogs(dogs, 'female').filter(livesHere).map((dog) => {
    const say = (state, when, line) => ({ dog, state, when: when || '9999', pill: STATES[state].slice(0, 2), icon: STATES[state][2], tone: STATES[state][3], line });
    const starts = heatStarts(dog.id, events);
    const next = predictNextHeat(starts.filter((d) => d <= today));

    // Carrying: an expected litter, else a bred or confirmed pairing, still near its date.
    const mine = (x) => !x.is_archived && x.dam_id === dog.id;
    const now = litters.find((l) => mine(l) && whelping.has(l.id));
    if (now) return say('whelping', '', whelpLine(whelping.get(now.id)));
    const litter = litters.filter((l) => mine(l) && l.status === 'expected' && l.whelp_date >= open).sort((a, b) => a.whelp_date.localeCompare(b.whelp_date))[0];
    const dueOf = (p) => p.expected_due_date || (bredOn(p) ? addDaysToYMD(bredOn(p), DUE_DAYS) : '');
    const pairing = (litter && pairings.find((p) => !p.is_archived && p.id === litter.pairing_id))
      || pairings.filter((p) => mine(p) && ['bred', 'confirmed_pregnant'].includes(p.status) && dueOf(p) >= open).sort((a, b) => dueOf(a).localeCompare(dueOf(b)))[0];
    // A litter set up ahead of a planned breeding isn't a pregnancy yet.
    const planned = pairing && ['planned', ...ENDED_PAIRING].includes(pairing.status);
    if ((litter || pairing) && !planned) {
      const due = litter?.whelp_date || dueOf(pairing);
      const bred = bredOn(pairing) || addDaysToYMD(due, -DUE_DAYS);
      const day = daysBetween(bred, today);
      const line = [day >= 0 && day <= DUE_DAYS ? `Day ${day} of ${DUE_DAYS}` : '', xrayText({ dog, bred, events, today, fmt }), due < today ? `was due ${fmt(due)}` : `due ${fmt(due)}`].filter(Boolean).join(' · ');
      return say(pairing?.status === 'bred' ? 'bred' : 'pregnant', due, line);
    }

    const heat = events.filter((e) => e && !e.is_archived && e.subject_type === 'dog' && e.subject_id === dog.id && e.event_type === 'heat_cycle' && e.event_date && e.event_date <= today)
      .sort((a, b) => b.event_date.localeCompare(a.event_date))[0];
    if (heat && (heat.event_end_date ? heat.event_end_date >= today : daysBetween(heat.event_date, today) < HEAT_DAYS)) {
      const day = daysBetween(heat.event_date, today) + 1;
      const tested = events.some((e) => !e.is_archived && e.event_type === 'progesterone_test' && e.event_date >= heat.event_date
        && ((e.subject_type === 'dog' && e.subject_id === dog.id) || (e.subject_type === 'pairing' && pairings.some((p) => p.id === e.subject_id && p.dam_id === dog.id))));
      const test = tested || day > PROGESTERONE_UNTIL ? '' : day < PROGESTERONE_DAY ? `progesterone from ${fmt(addDaysToYMD(heat.event_date, PROGESTERONE_DAY - 1))}` : 'progesterone now';
      return say('heat', heat.event_date, [`Day ${day}`, `started ${fmt(heat.event_date)}`, test].filter(Boolean).join(' · '));
    }

    const born = litters.filter((l) => mine(l) && l.status !== 'expected' && l.whelp_date && l.whelp_date <= today && l.whelp_date >= addDaysToYMD(today, -NURSING_DAYS))
      .sort((a, b) => b.whelp_date.localeCompare(a.whelp_date))[0];
    if (born) {
      const until = addDaysToYMD(born.whelp_date, NURSING_DAYS);
      return say('resting', until, `Nursing until about ${fmt(until)}${next && next.next > today ? ` · next heat about ${fmt(next.next)}` : ''}`);
    }

    if (!next) return say('later', '', 'No heat logged yet');
    const until = daysBetween(today, next.next);
    if (until < 0) return say('watching', next.next, `Heat was expected about ${fmt(next.next)} · progesterone from day ${PROGESTERONE_DAY}`);
    return until <= HEAT_NOTICE_DAYS
      ? say('watching', next.next, `Heat expected about ${fmt(next.next)} · progesterone from day ${PROGESTERONE_DAY}`)
      : say('later', next.next, `Next heat about ${fmt(next.next)}`);
  });
  return out.sort((a, b) => ORDER.indexOf(a.state) - ORDER.indexOf(b.state) || a.when.localeCompare(b.when) || (a.dog.call_name || '').localeCompare(b.dog.call_name || ''));
}

/** The Litters filter: when, Show, Status, Foster (once she has a foster litter), Dam, Sire. */
export function litterFilterDef({ nameOf, breedOf = () => '', anyFoster = false, today }) {
  return {
    date: 'Whelped or due',
    dd: ['Dam', 'Sire'],
    get: {
      Show: (l) => (l.is_archived ? 'Archived' : 'Current'),
      date: (l) => l.whelp_date || '',
      Status: (l) => label(LITTER_STATUS, l.status) || 'None',
      ...(anyFoster ? { Foster: (l) => fosterWord(l.foster_direction) || 'None' } : {}),
      Dam: (l) => nameOf(l.dam_id) || 'Not entered',
      Sire: (l) => nameOf(l.sire_id) || 'Not entered'
    },
    text: (l) => `${l.nickname || ''} ${nameOf(l.dam_id)} ${nameOf(l.sire_id)} ${breedOf(l.dam_id)} ${l.litter_registration_number || ''}`,
    today
  };
}

/** The Pairings filter: when, Show, Status, Dam, Sire. */
export function pairingFilterDef({ nameOf, today }) {
  return {
    date: 'Bred or planned',
    dd: ['Dam', 'Sire'],
    get: {
      Show: (p) => (p.is_archived ? 'Archived' : 'Current'),
      date: (p) => p.last_observed_date || p.planned_date || p.expected_due_date || '',
      Status: (p) => label(PAIRING_STATUS, p.status) || 'None',
      Dam: (p) => nameOf(p.dam_id) || 'Not entered',
      Sire: (p) => nameOf(p.sire_id) || 'Not entered'
    },
    text: (p) => `${nameOf(p.dam_id)} ${nameOf(p.sire_id)}`,
    today
  };
}

/** What Export writes for a list: { file, fields, rows }, the columns the old Active dams table had. */
export function exportTable(key, list, nameOf, today) {
  const litters = key === 'litters';
  const cols = litters
    ? [['Litter', (l) => l.nickname || ''], ['Dam', (l) => nameOf(l.dam_id)], ['Sire', (l) => nameOf(l.sire_id)], ['Whelp date', (l) => l.whelp_date || ''],
      ['Born', (l) => l.puppies_born_total ?? ''], ['Status', (l) => label(LITTER_STATUS, l.status)]]
    : [['Sire', (p) => nameOf(p.sire_id)], ['Dam', (p) => nameOf(p.dam_id)], ['Type', (p) => label(PAIRING_TYPE, p.pairing_type)], ['Planned', (p) => p.planned_date || ''],
      ['Due', (p) => p.expected_due_date || ''], ['Status', (p) => label(PAIRING_STATUS, p.status)]];
  return { file: `${key}-${today}.csv`, fields: cols.map(([h]) => h), rows: list.map((r) => cols.map(([, get]) => get(r))) };
}
