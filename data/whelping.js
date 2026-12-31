// whelping.js — a litter being whelped now (Tester Findings plan §1d, B4; the prototype's
// whelpingNow, whelpPups and whelpLine). An Expected litter with pups is being whelped:
// nothing is stored to say so, so it shows on her other synced devices too, until she taps
// Finished and marks it whelped. What the whelping screens write is data/whelpingSave.js.
//   - whelpPups: its pups in the order they were born: by day, then time. A live pup's day is its
//     dog's birth date; a stillborn's, which has no dog, is its record's died_on;
//   - whelpInfo: how many, of which sex, and when the last came; bornText, lastText, whelpLine
//     and sexesText say it: "3 born · last at 3:05 am", "2 females, 1 male, 1 sex not set";
//   - pupTitle, pupHeading: "Blue collar" in the list, "2nd female" on the pup's screen;
//   - finishProblems, finishDefaults: what Finished asks and still needs;
//   - expectedLitters, whelpStartProblems, startRecords: Add breeding's Whelping now;
//   - whelpingByLitter: every litter being whelped, for the lists, Home and the nudges. The
//     only one that reads records; the rest are rows in, answers out.
import { addDaysToYMD } from './dateUtils.js';
import { DUE_DAYS, sameParent } from './litterPairing.js';
import { collarLabel } from './collarColor.js';
import { nth } from './pupCounts.js';
import { plural } from './dogLists.js';
import { lastWeights } from './litterCheckin.js';
import { editionFlags } from './editionConfig.js';

const READY_DAYS = 56;
const blank = (v) => v == null || String(v).trim() === '';
const pad = (n) => String(n).padStart(2, '0');
const upperFirst = (s) => (s ? s[0].toUpperCase() + s.slice(1) : s);

/** "6:42 am" → "06:42", what a time box and the order need ('' when it isn't a time). */
export function unclock(text) {
  const m = /^(\d{1,2}):(\d{2})\s*([ap])m$/i.exec(String(text || '').trim());
  if (!m || Number(m[1]) < 1 || Number(m[1]) > 12 || Number(m[2]) > 59) return '';
  return `${pad((Number(m[1]) % 12) + (m[3].toLowerCase() === 'p' ? 12 : 0))}:${m[2]}`;
}
/** A saved moment as this device's day and time. */
export function localAt(iso) {
  const d = new Date(iso);
  if (!iso || Number.isNaN(d.getTime())) return { day: '', time: '' };
  return { day: `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`, time: `${pad(d.getHours())}:${pad(d.getMinutes())}` };
}

/** The name she gave a pup, '' while it goes by its collar or its number. */
export function givenName(dog) {
  const name = String(dog?.call_name || '').trim(), key = name.toLowerCase();
  return !name || /^puppy \d+$/.test(key) || (dog.collar_color && key === `${collarLabel(dog.collar_color)} collar`.toLowerCase()) ? '' : name;
}

/** Its pups in birth order: [{ key, rec, dog, alive, sex, day, at, wt, name, collar }]. */
export function whelpPups({ births = [], dogs = [], weights = new Map() } = {}) {
  const recs = births.filter((r) => !r.is_archived), byId = new Map(dogs.map((d) => [d.id, d]));
  const linked = new Set(recs.map((r) => r.dog_id).filter(Boolean));
  const list = [
    ...recs.map((rec) => ({ rec, dog: byId.get(rec.dog_id) || null })),
    ...dogs.filter((d) => !d.pedigree_only && !d.is_archived && !linked.has(d.id)).map((dog) => ({ rec: null, dog }))
  ].map(({ rec, dog }) => {
    const alive = rec ? rec.born_alive !== false : true, made = localAt((rec || dog).created_at);
    const sex = rec ? rec.sex : dog.sex;
    const day = dog?.date_of_birth || rec?.died_on || made.day;
    const at = unclock(rec ? rec.birth_time : dog.birth_time);
    return {
      key: (rec || dog).id, rec, dog, alive, day, at, sex: ['female', 'male'].includes(sex) ? sex : '',
      wt: rec ? rec.birth_weight ?? null : weights.get(dog.id) ?? null, name: givenName(dog), collar: dog?.collar_color || '',
      // One with no time given takes its place by when it was added; the time isn't said.
      sort: `${day} ${at || (made.day === day ? made.time : '')}`, order: rec?.birth_order ?? 0, made: String((rec || dog).created_at || '')
    };
  });
  return list.sort((a, b) => a.sort.localeCompare(b.sort) || a.order - b.order || a.made.localeCompare(b.made));
}

/** The pups of a litter's screens' records (pages/litter.js's D). */
export const pupsNow = (D) => whelpPups({ births: D.births, dogs: D.pups, weights: new Map([...lastWeights(D.pupEvents)].map(([id, w]) => [id, w.oz])) });

/** What the pups come to, or null with none: { n, live, lost, female, male, unset, first, last }. */
export function whelpInfo(pups) {
  if (!pups.length) return null;
  const live = pups.filter((x) => x.alive), of = (s) => live.filter((x) => x.sex === s).length;
  return { n: pups.length, live: live.length, lost: pups.length - live.length, female: of('female'), male: of('male'), unset: of(''), first: pups[0].day, last: pups[pups.length - 1].at };
}
const clock = (hhmm) => { const h = Number(hhmm.slice(0, 2)); return `${h % 12 || 12}:${hhmm.slice(3)} ${h < 12 ? 'am' : 'pm'}`; };
export const bornText = (i) => `${i.n} born`;
export const lastText = (i) => (i.last ? `last at ${clock(i.last)}` : '');
export const whelpLine = (i) => [bornText(i), lastText(i)].filter(Boolean).join(' · ');
export const lastLine = (i) => upperFirst(lastText(i));
export const sexesText = (i, { unset = true } = {}) => [i.female && plural(i.female, 'female'), i.male && plural(i.male, 'male'), i.lost && `${i.lost} stillborn`, unset && i.unset && `${i.unset} sex not set`].filter(Boolean).join(', ');

/** What the list calls a pup: her name for it, its collar, or its number. */
export const pupTitle = (x, n) => (x.alive === false ? 'Stillborn' : x.name || (x.collar ? `${collarLabel(x.collar)} collar` : `Puppy ${n}`));
export const pupLine = (x) => [x.alive && x.name && x.collar ? `${collarLabel(x.collar)} collar` : '', x.at ? clock(x.at) : '', x.wt ? `${x.wt} oz` : 'Add weight'].filter(Boolean).join(' · ');
/** What a pup's own screen is headed: "2nd female", "Stillborn", or "New pup" until its sex is set. */
export function pupHeading(pups, x) {
  if (!x.alive) return 'Stillborn';
  return x.sex ? `${nth(pups.filter((q) => q.alive && q.sex === x.sex).indexOf(x) + 1)} ${x.sex}` : 'New pup';
}

// --- Finished ---------------------------------------------------------------------------------
/** When she bred, when her pairing says so and it could have made this litter; else ''. */
export const bredKnown = (pairing, born) => {
  const bred = pairing?.planned_date || pairing?.last_observed_date || '';
  return bred && (!born || bred <= born) ? bred : '';
};
export const hasPrices = (l) => ['expected_price_male', 'expected_price_female', 'expected_deposit_male', 'expected_deposit_female'].some((k) => !blank(l?.[k]));
/** Its answers as they start: Born on is the first pup's day, and follows it until she changes it. */
export function finishDefaults(litter, info, saved = null) {
  const f = { born: '', delivery: litter.delivery_type || '', bredOk: 'yes', bred: '', prices: 'usual', pm: '', pf: '', dep: '', wl: litter.waitlist_off ? 'no' : 'yes', nick: litter.nickname || '', lost: '', ...(saved || {}) };
  f.born ||= info?.first || '';
  return f;
}
export function finishProblems(f, { pups = [], pairing = null, today = '' } = {}) {
  const out = [];
  if (pups.some((x) => x.alive && !x.sex)) out.push(['sexes', 'Tap each one and pick female or male.']);
  if (blank(f.born)) out.push(['born', 'Add the date']);
  else if (f.born > today) out.push(['born', 'That date hasn’t come yet']);
  if (!blank(f.lost) && !(Number.isInteger(Number(f.lost)) && Number(f.lost) >= 0)) out.push(['lost', 'A whole number, like 1']);
  if (pairing && !bredKnown(pairing, f.born) && f.bredOk === 'no') {
    if (blank(f.bred)) out.push(['bred', 'Add the breeding date']);
    else if (f.born && f.bred > f.born) out.push(['bred', 'The breeding can’t be after they were born']);
  }
  return out;
}

// --- Whelping now, on Add breeding ----------------------------------------------------------------
const waiting = (l) => l.status === 'expected' && !l.is_archived;
/** The litters she's expecting: her dog's first when she came from one, then by due date. */
export const expectedLitters = (litters, dogId = '') => litters.filter(waiting).sort((a, b) => {
  const hers = (l) => (dogId && [l.dam_id, l.sire_id].includes(dogId) ? 0 : 1);
  return hers(a) - hers(b) || (a.whelp_date || '9').localeCompare(b.whelp_date || '9');
});
/** What Start still needs. `pairing`: the one picked; `form.dam`/`form.sire`: the parents, with none on record. */
export function whelpStartProblems(form, { pairing = null, litters = [], nameOf = () => '' } = {}) {
  if (!form.from) return [['from', 'Pick the pairing, or None on record']];
  const dam = pairing ? pairing.dam_id : form.dam, sire = pairing ? pairing.sire_id : form.sire, out = [];
  if (!dam) out.push(['dam', 'Pick the dam']);
  if (!sire) out.push(['sire', 'Pick the sire']);
  if (sameParent(dam, sire)) out.push(['sire', 'The dam and the sire must be different dogs']);
  const has = dam && litters.find((l) => waiting(l) && l.dam_id === dam);
  if (has) out.push([pairing ? 'from' : 'dam', `${nameOf(dam)} already has a litter expected, by ${nameOf(has.sire_id) || 'another sire'}. Tap it above.`]);
  return out;
}
/** Start: the Expected litter, and the pairing to make or the changes to the picked one. */
export function startRecords(form, { pairing = null, today, onSite = null } = {}) {
  const bred = bredKnown(pairing, today);
  // A date still ahead isn't when she bred: Finished asks for it, and she's due today.
  const ahead = pairing && !bred && (pairing.planned_date || pairing.last_observed_date);
  const due = ahead ? today : pairing?.expected_due_date || (bred ? addDaysToYMD(bred, DUE_DAYS) : today);
  const dam_id = pairing ? pairing.dam_id : form.dam, sire_id = pairing ? pairing.sire_id : form.sire;
  const litter = { dam_id, sire_id, status: 'expected', whelp_date: due, estimated_ready_date: addDaysToYMD(due, READY_DAYS), ...(onSite == null ? {} : { show_on_website: onSite }) };
  const status = { status: 'confirmed_pregnant', pairing_type: 'actual' };
  return pairing
    ? { litter, newPairing: null, pairingChanges: { ...status, ...(ahead ? { planned_date: null, last_observed_date: null } : {}) } }
    : { litter, newPairing: { dam_id, sire_id, ...status, method: 'natural', planned_date: null, last_observed_date: null, expected_due_date: due }, pairingChanges: null };
}

// --- the lists --------------------------------------------------------------------------------------
/** Map(litter id → whelpInfo) for each litter being whelped. `dogs`: every dog, archived ones too. */
export async function whelpingByLitter(litters, dogs) {
  const out = new Map(), open = litters.filter(waiting);
  if (!open.length) return out;
  const repo = editionFlags.lineManagement ? (await import('./birthRecordRepo.js')).birthRecordRepo : null;
  await Promise.all(open.map(async (l) => {
    const info = whelpInfo(whelpPups({ births: repo ? await repo.forLitter(l.id) : [], dogs: dogs.filter((d) => d.litter_id === l.id) }));
    if (info) out.set(l.id, info);
  }));
  return out;
}
