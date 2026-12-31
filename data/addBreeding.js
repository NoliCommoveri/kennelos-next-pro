// addBreeding.js — what Add breeding saves (UI Redesign plan Phase 3, batch C; §5.7 item 20;
// the prototype's S.addbreeding), the screen being pages/breeding-add.js. One way in for a
// pairing or a litter; it asks first whether the litter has arrived:
//   - Not yet: a pairing at the stage she's at (Planned, Bred, Confirmed pregnant). Confirmed
//     pregnant also adds the expected litter, due 63 days after the first breeding, with its
//     prices and whether it's offered to the waitlist.
//   - Whelping now: an Expected litter to add each pup to (data/whelping.js, whelpingSave.js).
//   - Arrived: the litter, Whelped, from a pairing on record or none. Its breeding date is the
//     pairing's, else worked back 63 days from the whelp date for her to confirm or change;
//     saving records the litter and its pairing as Whelped (a new Whelped pairing when none was
//     picked, as data/guidedLitter.js does).
// Pure: the form in, the records' fields out; the page writes them through the repos.
import { addDaysToYMD } from './dateUtils.js';
import { PAIRING_ENDED_STATUSES } from './vocab.js';
import { sameParent } from './litterPairing.js';

export const DUE_DAYS = 63;
export const READY_DAYS = 56;
export const STAGES = [['planned', 'Planned'], ['bred', 'Bred'], ['confirmed_pregnant', 'Confirmed pregnant']];
const blank = (v) => v == null || String(v).trim() === '';
const num = (v) => (blank(v) ? null : Number(v));
const count = (v) => (blank(v) ? 0 : Math.max(0, Math.floor(Number(v)) || 0));

export function emptyForm(dog = null) {
  return {
    arrived: '', from: 'none',
    dam: dog?.sex === 'female' ? dog.id : '', sire: dog?.sex === 'male' ? dog.id : '',
    status: 'planned', d: '', d2: '', method: 'natural', web: 'no',
    wd: '', bredOk: 'yes', bred: '', bred2: '',
    m: '', fem: '', lost: '', delivery: '',
    prices: 'usual', pm: '', pf: '', dep: '', wl: 'yes', nick: '', notes: ''
  };
}

/** Her pairings still waiting on their litter (newest first), the dog's own when one is given. */
export function openPairings(pairings, litters, dogId = null) {
  const linked = new Set(litters.filter((l) => !l.is_archived && l.pairing_id).map((l) => l.pairing_id));
  return pairings
    .filter((p) => !p.is_archived && !linked.has(p.id) && p.status !== 'whelped' && !PAIRING_ENDED_STATUSES.includes(p.status))
    .filter((p) => !dogId || p.dam_id === dogId || p.sire_id === dogId)
    .sort((a, b) => String(b.last_observed_date || b.planned_date || b.created_at || '').localeCompare(String(a.last_observed_date || a.planned_date || a.created_at || '')));
}

/** The pairing an arrived litter starts on: the dog's she came from, else hers to pick ('');
 *  'none' when there's nothing to pick from. */
export const startFrom = (open, dog = null) => (!open.length ? 'none' : dog ? open[0].id : '');

/** Litters her new pups may already belong to: not closed or archived, newest first. */
export const litterForPups = (litters) => litters
  .filter((l) => !l.is_archived && l.status !== 'closed')
  .sort((a, b) => String(b.whelp_date || '').localeCompare(String(a.whelp_date || '')));

/** The due date a breeding date means ('' without one). */
export const dueFrom = (bred) => (blank(bred) ? '' : addDaysToYMD(bred, DUE_DAYS));
/** The breeding date a whelp date works back to. */
export const bredBack = (wd) => (blank(wd) ? '' : addDaysToYMD(wd, -DUE_DAYS));

/** The breeding date an arrived litter records: the pairing's, else 63 days back (or hers). */
export function arrivedBred(f, pairing = null) {
  const known = pairing && (pairing.planned_date || pairing.last_observed_date);
  if (known) return { bred: pairing.planned_date || pairing.last_observed_date, again: pairing.planned_date && pairing.last_observed_date !== pairing.planned_date ? pairing.last_observed_date || '' : '', fromPairing: true };
  if (f.bredOk === 'no') return { bred: f.bred || '', again: f.bred2 || '', fromPairing: false };
  return { bred: bredBack(f.wd), again: '', fromPairing: false };
}

/** Days from a breeding to the whelp date when that's unusual (outside 57–70), else null. */
export function oddGap(bred, wd) {
  if (blank(bred) || blank(wd)) return null;
  const days = Math.round((Date.parse(wd) - Date.parse(bred)) / 86400000);
  return days < 57 || days > 70 ? days : null;
}

/** What stops the save: every [form key, what to say]. `pairing` is the one picked for an arrived litter. */
export function formProblems(f, { pairing = null, today = '' } = {}) {
  if (f.arrived !== 'yes' && f.arrived !== 'no') return [['arrived', 'Say whether the litter has arrived']];
  const out = [];
  const dam = pairing ? pairing.dam_id : f.dam;
  const sire = pairing ? pairing.sire_id : f.sire;
  if (!dam) out.push(['dam', 'Pick the dam']);
  if (!sire) out.push(['sire', 'Pick the sire']);
  if (sameParent(dam, sire)) out.push(['sire', 'The dam and the sire must be different dogs']);
  if (f.arrived === 'no') {
    if (f.status !== 'planned' && blank(f.d)) out.push(['d', 'Add the first breeding date']);
    if (f.status !== 'planned' && today && f.d > today) out.push(['d', 'The first breeding can’t be in the future']);
    if (f.status !== 'planned' && !blank(f.d2) && !blank(f.d) && f.d2 < f.d) out.push(['d2', 'Again on can’t be before the first breeding']);
    return out;
  }
  if (blank(f.wd)) out.push(['wd', 'Add the whelp date']);
  else if (today && f.wd > today) out.push(['wd', 'The whelp date can’t be in the future']);
  if (!blank(f.wd)) {
    const b = arrivedBred(f, pairing);
    // A date from the pairing has no box here: the whelp date is the one to check.
    const at = b.fromPairing ? 'wd' : 'bred';
    if (blank(b.bred)) out.push([at, 'Add the breeding date']);
    else if (b.bred > f.wd) out.push([at, 'The breeding can’t be after the whelp date']);
  }
  return out;
}

/** The litter's prices: her usual (suggested) or her own; {} when none. */
export function priceFields(f, usual = null) {
  if (f.prices === 'usual') {
    if (!usual) return {};
    return Object.fromEntries(Object.entries(usual).filter(([, v]) => !blank(v)).map(([k, v]) => [k, Number(v)]));
  }
  const out = {};
  if (!blank(f.pm)) out.expected_price_male = num(f.pm);
  if (!blank(f.pf)) out.expected_price_female = num(f.pf);
  if (!blank(f.dep)) { out.expected_deposit_male = num(f.dep); out.expected_deposit_female = num(f.dep); }
  return out;
}

/** Not yet: the pairing, and for Confirmed pregnant the expected litter (else null). */
export function notYetRecords(f, { usual = null, websiteOffered = false } = {}) {
  const bred = f.status === 'planned' ? '' : f.d;
  const pairing = {
    dam_id: f.dam, sire_id: f.sire,
    pairing_type: f.status === 'planned' ? 'planned' : 'actual',
    status: f.status,
    method: f.method || null,
    planned_date: f.d || null,
    last_observed_date: f.status !== 'planned' ? (f.d2 || f.d || null) : null,
    expected_due_date: dueFrom(f.d) || null,
    notes: blank(f.notes) ? '' : f.notes.trim()
  };
  if (websiteOffered) pairing.show_on_website = f.web === 'yes';
  const litter = f.status === 'confirmed_pregnant'
    ? { dam_id: f.dam, sire_id: f.sire, status: 'expected', whelp_date: dueFrom(bred) || null, waitlist_off: f.wl === 'no', ...priceFields(f, usual), ...(websiteOffered ? { show_on_website: f.web === 'yes' } : {}) }
    : null;
  return { pairing, litter };
}

/** Arrived: the litter, and the pairing to make (none picked) or the changes to the picked one. */
export function arrivedRecords(f, { pairing = null, usual = null } = {}) {
  const dam = pairing ? pairing.dam_id : f.dam;
  const sire = pairing ? pairing.sire_id : f.sire;
  const alive = count(f.m) + count(f.fem);
  const lost = count(f.lost);
  const b = arrivedBred(f, pairing);
  const litter = {
    dam_id: dam, sire_id: sire, status: 'whelped', whelp_date: f.wd,
    estimated_ready_date: addDaysToYMD(f.wd, READY_DAYS),
    // No counts yet: left empty, and Births' Done adding fills them in from the pups.
    ...(alive + lost ? {
      puppies_born_total: alive + lost, puppies_born_alive: alive, puppies_born_deceased: lost,
      puppies_born_male: count(f.m), puppies_born_female: count(f.fem)
    } : {}),
    waitlist_off: f.wl === 'no', ...priceFields(f, usual)
  };
  if (!blank(f.delivery)) litter.delivery_type = f.delivery;
  if (!blank(f.nick)) litter.nickname = f.nick.trim();
  if (!blank(f.notes)) litter.notes = f.notes.trim();
  if (pairing) {
    const changes = { status: 'whelped', pairing_type: 'actual' };
    if (!pairing.planned_date && !pairing.last_observed_date) Object.assign(changes, { planned_date: b.bred, last_observed_date: b.again || b.bred });
    return { litter, newPairing: null, pairingChanges: changes };
  }
  return {
    litter,
    newPairing: {
      dam_id: dam, sire_id: sire, pairing_type: 'actual', status: 'whelped',
      planned_date: b.bred || null, last_observed_date: b.again || b.bred || null,
      expected_due_date: dueFrom(b.bred) || null
    },
    pairingChanges: null
  };
}
