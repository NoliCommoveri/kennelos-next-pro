// dogSections.js — what a dog's Batch C sections hold, worked out without the screen (UI
// Redesign plan Phase 3, batch C, §5.8; the prototype's dogsec "sale", "breedings",
// "contracts" and "shows", and the §5.7 doors 14–25):
//   - breedingGroups: a dog's pairings and litters in one list (§5.7 item 20), grouped Coming
//     (pairings with no litter yet that are still going), Litters, Outside studs (a female's
//     stud-service bookings) and Didn't take (pairings that ended without a litter), each
//     newest first (item 25). A pairing with its litter is shown only as the litter (item 22).
//   - contractGroups: every contract naming the dog (its own `related_dog_id`, its sales' and
//     its stud services'), under a header per kind it has (Sale, Co-own, Lease, Foster, Stud
//     service, Other; item 14), newest first, with the co-own or lease arrangement first under
//     its kind; `toSign`, those sent and waiting on a signature.
//   - saleParts: the current sale (open, else the delivered one) and the earlier ones (ended,
//     or delivered before a later sale), newest first (item 16).
//   - showParts: titles (titlesOf), where each title stands (showPoints) and every show result,
//     newest first, upcoming marked (item 18).
//   - dogCardLine: the Dog card tile's line on a sold or placed dog (item 16).
// Pure: the page reads the records and passes them in.
import { titlesOf } from './dogTitles.js';
import { showRecordFrom } from './showPoints.js';

const live = (x) => x && !x.is_archived;
const isYmd = (v) => /^\d{4}-\d{2}-\d{2}$/.test(v || '');

/** Newest first (§5.7 item 25): a litter by its whelp date (an expected litter's whelp_date is its due date). */
export const litterWhen = (l) => l.whelp_date || (l.created_at || '').slice(0, 10);
/** A pairing by its breeding date, else its planned date, else its due date. */
export const pairingWhen = (p) => p.last_observed_date || p.planned_date || p.expected_due_date || (p.created_at || '').slice(0, 10);
const newestFirst = (when) => (a, b) => String(when(b) || '').localeCompare(String(when(a) || '')) || String(b.created_at || '').localeCompare(String(a.created_at || ''));

export const ENDED_PAIRING = new Set(['not_pregnant', 'failed', 'cancelled']);
const OPEN_SALE = new Set(['deposit_pending', 'deposit_paid', 'paid_in_full']);

/**
 * A dog's breedings.
 *   data: { litters, pairings, studServices } (any; this dog's are picked out)
 * → { coming: [pairing], litters: [litter], outside: [studService], ended: [pairing], count }
 * `outside` is a female's bookings with outside studs (her our_dog_id, any direction).
 */
export function breedingGroups(dog, { litters = [], pairings = [], studServices = [] } = {}) {
  const mine = (x) => live(x) && (x.sire_id === dog.id || x.dam_id === dog.id);
  const ls = litters.filter(mine).sort(newestFirst(litterWhen));
  const withLitter = new Set(litters.filter((l) => live(l) && l.pairing_id).map((l) => l.pairing_id));
  const ps = pairings.filter((p) => mine(p) && !withLitter.has(p.id)).sort(newestFirst(pairingWhen));
  const coming = ps.filter((p) => !ENDED_PAIRING.has(p.status) && p.status !== 'whelped');
  const ended = ps.filter((p) => ENDED_PAIRING.has(p.status));
  // A whelped pairing whose litter isn't on record still belongs to her breedings: under Coming
  // it would read wrong, so it joins the litters' group as itself.
  const whelped = ps.filter((p) => p.status === 'whelped');
  const outside = dog.sex === 'female'
    ? studServices.filter((s) => live(s) && s.our_dog_id === dog.id).sort((a, b) => String(b.sent_date || b.created_at || '').localeCompare(String(a.sent_date || a.created_at || '')))
    : [];
  return { coming, litters: ls, whelped, outside, ended, count: ls.length + ps.length + outside.length };
}

/** The Breedings tile's line: "2 litters · 13 puppies · bred, due Feb 4 · 1 outside stud". */
export function breedingsLine(g, { plural, short = (d) => d }) {
  const pups = g.litters.reduce((n, l) => n + (Number(l.puppies_born_alive ?? l.puppies_born_total) || 0), 0);
  return [
    g.litters.length && `${plural(g.litters.length, 'litter')}${pups ? ` · ${plural(pups, 'puppy', 'puppies')}` : ''}`,
    g.coming.length && g.coming.map((p) => [String(p.status || 'planned').replace(/_/g, ' '), (p.status || 'planned') === 'planned' ? p.planned_date && `for ${short(p.planned_date)}` : p.expected_due_date && `due ${short(p.expected_due_date)}`].filter(Boolean).join(p.status && p.status !== 'planned' ? ', ' : ' ')).join(' · '),
    g.outside.length && plural(g.outside.length, 'outside stud')
  ].filter(Boolean).join(' · ').replace(/^[a-z]/, (c) => c.toUpperCase());
}

// The kinds a dog's Contracts screen shows, in order (§5.7 item 14). A reservation is about a
// family, not a dog, and never names one.
export const CONTRACT_KINDS = ['sale', 'co_own', 'lease', 'foster', 'stud_service', 'other'];
const ARRANGEMENT = { co_owned: 'co_own', leased_in: 'lease', leased_out: 'lease' };

/**
 * Every contract naming the dog.
 *   data: { contracts (all, or at least the dog's), sales (the dog's), studServices (any) }
 * → { groups: [{ type, contracts }], arrangement: 'co_own'|'lease'|null, toSign: [contract], all }
 * A kind shows when it has a contract, or it's the dog's co-own or lease arrangement.
 */
export function contractGroups(dog, { contracts = [], sales = [], studServices = [] } = {}) {
  const saleIds = new Set(sales.filter((s) => s.dog_id === dog.id).map((s) => s.id));
  const studIds = new Set(studServices.filter((s) => s.our_dog_id === dog.id || s.partner_dog_id === dog.id).map((s) => s.id));
  const seen = new Set();
  const all = contracts.filter((c) => {
    if (!live(c) || seen.has(c.id) || c.contract_type === 'reservation') return false;
    const ok = c.related_dog_id === dog.id || (c.related_sale_id && saleIds.has(c.related_sale_id)) || (c.related_stud_service_id && studIds.has(c.related_stud_service_id));
    if (ok) seen.add(c.id);
    return ok;
  });
  const when = (c) => c.signed_date || (c.updated_at || c.created_at || '').slice(0, 10);
  all.sort((a, b) => String(when(b)).localeCompare(String(when(a))));
  const arrangement = ARRANGEMENT[dog.ownership_type] || null;
  const kindOf = (c) => (CONTRACT_KINDS.includes(c.contract_type) ? c.contract_type : 'other');
  const groups = CONTRACT_KINDS
    .filter((t) => all.some((c) => kindOf(c) === t) || t === arrangement)
    .map((t) => ({ type: t, contracts: all.filter((c) => kindOf(c) === t) }));
  return { groups, arrangement, toSign: all.filter((c) => c.status === 'sent'), all };
}

/** Where a new contract of a kind starts, with the dog (and its sale, or stud service) filled in. */
export function newContractHref(dog, type = '', { sale = null, studService = null } = {}) {
  const p = new URLSearchParams({ new: '1' });
  if (type === 'sale' && sale) p.set('sale', sale.id);
  else if (type === 'stud_service' && studService) p.set('stud_service', studService.id);
  else {
    p.set('dog', dog.id);
    if (type && type !== 'sale' && type !== 'stud_service') p.set('type', type);
  }
  return `contract.html?${p.toString()}`;
}

/**
 * The dog's sale and its earlier ones.
 * → { current: sale|null, earlier: [sale] } (earlier: every other sale, newest first)
 */
export function saleParts(dog, sales = []) {
  const mine = sales.filter((s) => live(s) && s.dog_id === dog.id)
    .sort((a, b) => String(b.sale_date || b.created_at || '').localeCompare(String(a.sale_date || a.created_at || '')));
  const current = mine.find((s) => OPEN_SALE.has(s.status)) || mine.find((s) => s.status === 'delivered') || null;
  return { current, earlier: mine.filter((s) => s !== current) };
}

/** The Dog card tile on a sold or placed dog (§5.7 item 16): null when there's no new owner yet. */
export function dogCardLine(dog, sales = []) {
  const { current } = saleParts(dog, sales);
  if (!current && dog.disposition !== 'placed') return null;
  return 'Send it to the new owner';
}

/**
 * Shows & titles (§5.7 item 18).
 *   events: the dog's events (shows and title_earned among them)
 * → { titles: [{ abbr, organization, earned_on, source, index? }], tracks, shows: [{ event, upcoming }] }
 * A title's `index` is its place in Dog.titles (the ones she can change here); titles from a
 * logged event or the registered name carry `event_id` or `source: 'name'` instead.
 */
export function showParts(dog, events = [], { today = '' } = {}) {
  const field = Array.isArray(dog.titles) ? dog.titles : [];
  const titles = titlesOf(dog, events).map((t) => {
    const index = field.findIndex((f) => String(f?.abbr || '').toUpperCase().replace(/[.\s]/g, '') === String(t.abbr).toUpperCase().replace(/[.\s]/g, ''));
    return index >= 0 ? { ...t, index } : t;
  });
  const { tracks, history } = showRecordFrom(events, undefined, { held: field });
  return {
    titles,
    tracks,
    shows: history.map((e) => ({ event: e, upcoming: isYmd(e.event_date) && isYmd(today) && e.event_date > today }))
  };
}

/** The Shows & titles tile's line: "CH, CGC · 9 of 15 pts toward GCH · next Dec 12". */
export function showsLine(parts, { short }) {
  const up = parts.shows.filter((s) => s.upcoming).map((s) => s.event.event_date).sort()[0];
  const tr = parts.tracks.find((t) => !t.progress.complete && !t.titleEvent && !t.heldTitle);
  return [
    parts.titles.map((t) => t.abbr).join(', '),
    tr && `${tr.progress.points} of ${tr.track.points} pts toward ${tr.track.title}`,
    up && `next ${short(up)}`
  ].filter(Boolean).join(' · ');
}

/** A share as the prototype writes it: 25%, 12.5%, 3.1%. */
export const pctText = (v) => { const r = Math.round(v * 1000) / 10; return `${r.toFixed(r % 1 ? 1 : 0)}%`; };

/**
 * A pairing's COI in words, never an all-clear with nothing behind it: a calculated 0% while
 * either dog has no parents entered is "Not enough pedigree yet".
 * → null (a parent missing) | { known, value, text: "COI 3.1%", from: "from 14 ancestors" }
 */
export function pairCoi(kin, sireId, damId, recordedCoi = null) {
  if (!kin.has(sireId) || !kin.has(damId)) return null;
  const c = kin.litterCoi(sireId, damId, { recordedCoi });
  if (c.source !== 'recorded' && !c.value && !(kin.hasParents(sireId) && kin.hasParents(damId))) return { known: false, value: 0, text: NO_PEDIGREE, from: '' };
  const n = kin.ancestorCount(sireId, damId);
  return { known: true, value: c.value, text: `COI ${pctText(c.value)}`, from: c.source === 'recorded' ? 'recorded' : `from ${n} ${n === 1 ? 'ancestor' : 'ancestors'}` };
}
export const NO_PEDIGREE = 'Not enough pedigree yet';

/**
 * A dog's Relatives (Line Management plan; the prototype's lineDogsec "relatives"): every
 * other dog in her program, closest first, with how they're related and, for an adult of the
 * other sex, what a litter of the two would be.
 *   kin:  createKinship(every dog, pedigree-only ones too)
 *   dogs: the dogs to list (her program's: not archived, not pedigree-only, not outside)
 * → { related: [{ dog, value, role, tone, coi }], none: [dog], line }
 */
export function relativesOf(dog, dogs, kin) {
  const others = dogs.filter((x) => x.id !== dog.id);
  const related = [];
  const none = [];
  for (const x of others) {
    const value = kin.relatedness(dog.id, x.id);
    if (!(value > 0)) { none.push(x); continue; }
    const r = kin.relationship(x.id, dog.id);
    const close = ['parent', 'child', 'full_sibling'].includes(r.kind);
    const pairable = x.sex && dog.sex && x.sex !== dog.sex && x.status !== 'puppy' && dog.status !== 'puppy';
    const coi = pairable ? kin.litterCoi(dog.sex === 'male' ? dog.id : x.id, dog.sex === 'male' ? x.id : dog.id).value : null;
    related.push({ dog: x, value, role: r.role || 'Related', kind: r.kind, tone: close ? 'red' : r.kind === 'half_sibling' ? 'amber' : 'gray', coi });
  }
  related.sort((a, b) => b.value - a.value);
  const name = (d) => d.call_name || d.registered_name || 'Unnamed dog';
  const line = related.length ? `${related.length} in your program · closest ${name(related[0].dog)} (${String(related[0].role).toLowerCase()})` : dog.sire_id || dog.dam_id ? 'None in your program' : 'Add parents to see them';
  return { related, none, line };
}
