// pairingHub.js — what the Pairing hub and its screens say (UI Redesign plan Phase 4, batch C,
// §5.9, §5.7 item 30; pages/pairing.js and pages/pairing-edit.js):
//   - pairingStage: the stage bar: tone, line, the next step, the stages it can move to. With
//     its litter the pairing follows it, and can only end while the litter is expected
//     (data/litterPairing.js).
//   - pairingTiles: the hub's tiles and each one's line.
//   - breedEvents: Breeding's list: every event logged on the pairing, and the dam's heat,
//     progesterone, breedings, ultrasounds and pregnancy updates around it.
//   - draftFrom / candidateFrom / dueFollows / pairingWarn: Edit pairing's form.
//   - stageDates / typeFor: what a stage change fills in (data/pairingStage.js writes it).
//   - tieChanges: what a logged breeding does to its pairing: a planned one is bred.
//   - oldAddressTarget: where the old page's addresses land.
// `planned_date` is the first breeding (planned, then done) and `last_observed_date` the last.
// Pure: rows in, words out; `today` and `fmt` are passed in.
import { addDaysToYMD } from './dateUtils.js';
import { DUE_DAYS, sameParent, ENDING_STATUSES, endsAllowed } from './litterPairing.js';
import { pairingLine } from './breedingTab.js';
import { daysBetween } from './litterCheckin.js';
import { whelpLine } from './whelping.js';
import { isBorn, bredOn } from './litterHub.js';
import { plural, usd } from './dogLists.js';
import { PAIRING_STATUS, PAIRING_METHOD, LITTER_STATUS, STUD_SERVICE_STATUS, descriptor } from './vocab.js';

const enc = encodeURIComponent;
const blank = (v) => v == null || v === '';
const label = (vocab, v) => (v ? descriptor(vocab, v)?.label || v : '');
const same = (d) => d;
const TONE = { planned: 'blue', bred: 'violet', confirmed_pregnant: 'green', whelped: 'green' };

export const pairingName = (p, nameOf) => `${nameOf(p.dam_id) || 'Unknown'} × ${nameOf(p.sire_id) || 'Unknown'}`;
export const methodLabel = (v) => label(PAIRING_METHOD, v).replace(' — ', ', ');
export const isPlanned = (p) => !p.status || p.status === 'planned';
/** The last breeding, when there was more than one. */
export const againOn = (p) => (p.planned_date && p.last_observed_date && p.last_observed_date !== p.planned_date ? p.last_observed_date : '');
/** Its litter: the one on her lists, else null. */
export const liveLitter = (litters) => litters.find((l) => !l.is_archived) || null;

/**
 * The stage bar: { tone, label, line, btns: [{ label, to|href|born, icon }], picks, note }.
 *   litter: its litter (not archived) or null; pups: how many it has.
 *   whelping: whelping.whelpInfo while that litter is being whelped.
 *   ourStud: our stud on somebody else's dam, whose litter isn't hers to record.
 */
export function pairingStage(p, { litter = null, pups = 0, whelping = null, ourStud = false, today, fmt = same }) {
  const st = p.status || 'planned';
  let tone = TONE[st] || 'gray';
  const go = (to, text, icon = '') => ({ to, label: text, icon });
  const confirm = [go('confirmed_pregnant', 'Confirmed pregnant', 'check'), go('not_pregnant', 'Not pregnant')];
  let btns = [];
  if (st === 'planned') btns = [{ label: 'Log a breeding', icon: 'heart', href: `dog-event.html?pairing=${enc(p.id)}&type=breeding_tie` }];
  else if (st === 'bred') btns = confirm;
  else if (st === 'confirmed_pregnant') {
    if (p.expected_due_date && daysBetween(today, p.expected_due_date) <= 7) tone = 'amber';
    btns = [ourStud ? go('whelped', 'Whelped', 'baby') : { born: true, label: 'Record the birth', icon: 'baby' }, ...(ourStud ? [] : [go('confirmed_pregnant', 'Add the expected litter', 'plus')])];
  } else if (st === 'whelped' && !ourStud) btns = [{ born: true, label: 'Add its litter', icon: 'plus' }];
  const text = pairingLine(p, { litter, pups, fmt });
  const line = ourStud && st === 'whelped' ? '' : text;
  const pick = (s) => ({ to: s, label: label(PAIRING_STATUS, s), on: s === st });
  if (litter && whelping) {
    return {
      tone: 'amber', label: 'Whelping', line: `${whelpLine(whelping)} · follows its litter`,
      btns: [{ label: 'Open the litter', icon: 'paw-print', href: `litter.html?id=${enc(litter.id)}` }],
      picks: [pick(st)], note: 'Its parents, status and dates come from the litter: change them there.'
    };
  }
  if (litter) {
    // Its litter leads: born, nothing moves here; expected, it can still be confirmed or end.
    const open = !isBorn(litter);
    const ahead = open && !['confirmed_pregnant', 'whelped'].includes(st) ? ['planned', 'bred', 'confirmed_pregnant'] : [];
    const to = open ? [...new Set([st, ...ahead, ...(endsAllowed(litter) ? ENDING_STATUSES : [])])] : [st];
    return {
      tone, label: label(PAIRING_STATUS, st), line: `${line} · follows its litter`,
      btns: [...(open && ['planned', 'bred'].includes(st) ? btns.slice(0, 1) : []), { label: 'Open the litter', icon: 'paw-print', href: `litter.html?id=${enc(litter.id)}` }],
      picks: PAIRING_STATUS.map((s) => s.value).filter((s) => to.includes(s)).map(pick),
      note: 'Its parents, status and dates come from the litter: change them there.'
    };
  }
  return {
    tone, label: label(PAIRING_STATUS, st), line, btns, picks: PAIRING_STATUS.map((s) => pick(s.value)),
    note: ourStud ? 'Your stud, their dam: the litter is recorded by her owner.' : 'Confirmed pregnant adds the expected litter. Not pregnant, Failed or Cancelled takes an expected litter off Litters.'
  };
}

/** The hub's tiles: [{ icon, title, sub, href }]. `coi`: the Pairing check's line, when no warning shows above them.
 *  The breeding dates are on the stage bar, so no tile says them again. */
export function pairingTiles(p, { litters = [], pupsOf = () => 0, events = [], expenses = [], services = [], roleOf = () => '', coi = '', fmt = same }) {
  const here = (s) => `pairing.html?id=${enc(p.id)}&s=${s}`;
  const spent = expenses.filter((x) => !x.is_archived);
  const last = events[0];
  return [
    { icon: 'id-card', title: 'Details', sub: methodLabel(p.method) || 'Dates, method and notes', href: here('details') },
    ...(coi ? [{ icon: 'git-compare', title: 'Pairing check', sub: coi, href: here('check') }] : []),
    { icon: 'heart', title: 'Breeding', sub: events.length ? `${plural(events.length, 'event')}${last.event_date ? ` · last ${fmt(last.event_date)}` : ''}` : isPlanned(p) ? 'Nothing logged yet' : 'No tests or other events yet', href: here('breeding') },
    ...litters.map((l) => {
      const n = pupsOf(l);
      return { icon: 'paw-print', title: 'Litter', sub: [label(LITTER_STATUS, l.status), l.is_archived ? 'archived' : isBorn(l) ? (n ? plural(n, 'puppy', 'puppies') : '') : l.whelp_date ? `due ${fmt(l.whelp_date)}` : ''].filter(Boolean).join(' · '), href: `litter.html?id=${enc(l.id)}` };
    }),
    ...services.map((s) => ({ icon: 'concierge-bell', title: 'Stud service', sub: [roleOf(s) === 'stud' ? 'Your stud' : roleOf(s) === 'dam' ? 'Your dam' : '', label(STUD_SERVICE_STATUS, s.status).toLowerCase()].filter(Boolean).join(' · '), href: `stud-service.html?id=${enc(s.id)}` })),
    { icon: 'receipt', title: 'Expenses', sub: spent.length ? `${usd(spent.reduce((n, x) => n + (Number(x.amount) || 0), 0))} so far` : 'None yet', href: here('expenses') }
  ];
}

// --- Breeding ---------------------------------------------------------------------------------
export const BREED_TYPES = ['heat_cycle', 'progesterone_test', 'breeding_tie', 'ultrasound', 'pregnancy_update'];
const AROUND = { before: 45, after: 7 };

/** Every event on the pairing, and the dam's breeding events from 45 days before it to a week past due; newest first. */
export function breedEvents(p, { own = [], damEvents = [], today }) {
  const from = addDaysToYMD(bredOn(p) || today, -AROUND.before);
  const due = p.expected_due_date || (bredOn(p) ? addDaysToYMD(bredOn(p), DUE_DAYS) : '');
  const to = due ? addDaysToYMD(due, AROUND.after) : '9999-12-31';
  const hers = damEvents.filter((e) => !e.is_archived && BREED_TYPES.includes(e.event_type) && e.event_date >= from && e.event_date <= to);
  return [...own, ...hers].sort((a, b) => String(b.event_date || '').localeCompare(String(a.event_date || '')) || String(b.created_at || '').localeCompare(String(a.created_at || '')));
}

// --- stages ------------------------------------------------------------------------------------

/** Planned / Actual, set from the stage (§5.7 item 30): one called off before it happened keeps its own. */
export function typeFor(status, current) {
  if (status === 'planned') return 'planned';
  return ['failed', 'cancelled'].includes(status) ? current || 'planned' : 'actual';
}

/** The dates a move to Bred or later fills in: today when no breeding date has come yet, due 63 days on. */
export function stageDates(p, to, today) {
  if (!['bred', 'confirmed_pregnant'].includes(to)) return {};
  const was = bredOn(p);
  const first = !was || (isPlanned(p) && was > today) ? today : was;
  const out = {};
  if (first !== (p.planned_date || '')) out.planned_date = first;
  if (blank(p.last_observed_date) || p.last_observed_date < first) out.last_observed_date = first;
  const due = dueFollows({ d: was, due: p.expected_due_date }, first);
  if (due && due !== p.expected_due_date) out.expected_due_date = due;
  return out;
}

/** What logging a breeding on `date` changes on its pairing ({} when nothing). */
export function tieChanges(p, date, today) {
  if (!p || p.is_archived || blank(date) || date > today) return {};
  if (isPlanned(p)) {
    return { status: 'bred', pairing_type: 'actual', planned_date: date, last_observed_date: date, expected_due_date: dueFollows({ d: bredOn(p), due: p.expected_due_date }, date) };
  }
  if (p.status !== 'bred') return {};
  if (!bredOn(p)) return { planned_date: date, last_observed_date: date, ...(blank(p.expected_due_date) ? { expected_due_date: addDaysToYMD(date, DUE_DAYS) } : {}) };
  return date > (p.last_observed_date || p.planned_date) ? { last_observed_date: date } : {};
}

// --- Edit pairing --------------------------------------------------------------------------------

/** The due date once the breeding date is `d`: 63 days on, unless she set her own. */
export function dueFollows(before, d) {
  const auto = blank(before.due) || (!blank(before.d) && before.due === addDaysToYMD(before.d, DUE_DAYS));
  return auto ? (d ? addDaysToYMD(d, DUE_DAYS) : '') : before.due;
}

export const blankPairing = () => ({ status: 'planned', dam_id: '', sire_id: '', d: '', d2: '', due: '', method: '', web: false, notes: '' });
export function draftFrom(p) {
  return {
    status: p.status || 'planned', dam_id: p.dam_id || '', sire_id: p.sire_id || '',
    d: bredOn(p), d2: isPlanned(p) ? '' : againOn(p), due: p.expected_due_date || '',
    method: p.method || '', web: Boolean(p.show_on_website), notes: p.notes || ''
  };
}

/** What Save writes. `before`: the record (null: a new one); `locked`: its litter has the parents and due date. */
export function candidateFrom(f, before, { locked = false, website = false } = {}) {
  const planned = f.status === 'planned';
  const out = {
    planned_date: f.d || null, method: f.method || null, notes: String(f.notes || '').trim(),
    // A planned one keeps a last date it already had; a bred one's is Again on, else the first.
    last_observed_date: planned ? before?.last_observed_date ?? null : f.d2 || f.d || null
  };
  if (!locked) Object.assign(out, { dam_id: f.dam_id, sire_id: f.sire_id, expected_due_date: f.due || null });
  if (website) out.show_on_website = Boolean(f.web);
  if (!before) Object.assign(out, { status: f.status, pairing_type: typeFor(f.status) });
  return out;
}

/** What stops a save, or ''. */
export function pairingProblems(f) {
  if (sameParent(f.dam_id, f.sire_id)) return [['sire_id', 'The dam and the sire must be different dogs']];
  return [...(f.dam_id ? [] : [['dam_id', 'Pick the dam']]), ...(f.sire_id ? [] : [['sire_id', 'Pick the sire']])];
}
/** What's worth a second look; none of it stops a save. */
export function pairingWarn(f, { dogsById = new Map(), nameOf = same, today = '' } = {}) {
  const out = [];
  if (dogsById.get(f.sire_id)?.sex === 'female') out.push(`${nameOf(f.sire_id)} is recorded as female.`);
  if (dogsById.get(f.dam_id)?.sex === 'male') out.push(`${nameOf(f.dam_id)} is recorded as male.`);
  if (f.d && f.due && f.due < f.d) out.push('The due date is before the breeding.');
  if (f.status !== 'planned' && f.d && f.d2 && f.d2 < f.d) out.push('Again on is before the first breeding.');
  if (['bred', 'confirmed_pregnant'].includes(f.status) && today && f.d > today) out.push('The first breeding hasn’t come yet.');
  return out;
}

/** Where an old pairing address lands now, or null when it's the hub's own. */
export function oldAddressTarget(params) {
  const get = (k) => params.get(k);
  if (get('new')) return `pairing-edit.html?${params.toString()}`;
  const id = get('id');
  if (!id) return null;
  if (get('edit')) return `pairing-edit.html?id=${enc(id)}`;
  if (get('openEvent')) return `dog-event.html?pairing=${enc(id)}&id=${enc(get('openEvent'))}`;
  if (get('logEvent')) {
    const p = new URLSearchParams(params);
    p.delete('id');
    p.delete('s');
    return `dog-event.html?pairing=${enc(id)}&${p.toString()}`;
  }
  return null;
}
