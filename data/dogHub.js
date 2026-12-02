// dogHub.js — what a dog's hub shows, worked out without the screen (UI Redesign plan Phase 3,
// batch A, §5.8; the prototype's S.dog, dogStage, dogSectionsBase and the §5.7 doors):
//   - head:  the name, its pills (sex; status, or Pedigree only; Archived), the registered
//            name, and one line: age · sire × dam · color;
//   - stage: a puppy's plan (Undecided, Available, Keeping, Placed, Health hold) as a stage bar,
//            with the quick moves it offers; Deceased as a gray bar; adults have none;
//   - attention: what needs her about this dog (to-dos past their date, planned pairings
//            her warnings flag);
//   - tiles: one per section, each with a line, in the prototype's rules: a pedigree-only
//            ancestor shows only Details and Pedigree (Bring into use first); every dog she
//            owns has Sale; her breeding dogs always have Litters and Pairings (a female's
//            bookings with outside studs count under Pairings); At stud on her Active
//            breeding males; Shows & titles past puppyhood; Contracts when one names the dog
//            or it's co-owned or leased; Documents where the edition keeps them.
// Pure: the page reads the records and passes them in. A tile's `href` is where it opens;
// a section not yet in the forest look opens the old page's section (dog-legacy.html?s=),
// until its batch (§5.8).
import { ageText, plural, usd, STATUS_PILL, DISP_PILL } from './dogLists.js';

export const DISP_TONE = { undecided: 'amber', available: 'blue', keeping: 'green', placed: 'green', health_hold: 'amber' };
const DISP_LINE = {
  available: 'The waitlist can offer this puppy',
  keeping: 'Staying in your program',
  health_hold: 'Not offered until you change it',
  undecided: 'Not offered yet'
};
// The plans a stage bar's chips change to (Placed comes from a sale, never picked).
export const STAGE_PICKS = ['undecided', 'available', 'keeping', 'health_hold'];
const OPEN_SALE = new Set(['deposit_pending', 'deposit_paid', 'paid_in_full']);
const LIVE_BOOKING = new Set(['arranged', 'in_progress']);
const CO_OWNERSHIP = new Set(['co_owned', 'leased_in', 'leased_out']);
// Contracts that are about a dog itself, not a sale or a stud service (§5.7 item 4).
export const DOG_CONTRACT_TYPES = new Set(['lease', 'co_own', 'foster', 'other']);
export const TEST_EVENT_TYPES = new Set(['genetic_test', 'ofa_pennhip', 'breed_specific_test']);

const ymd = (v) => /^\d{4}-\d{2}-\d{2}$/.test(v || '');
const fmt = (iso, opt = { month: 'short', day: 'numeric', year: 'numeric' }) => (ymd(iso) ? new Date(`${iso}T12:00:00`).toLocaleDateString('en-US', opt) : '');
const short = (iso) => fmt(iso, { month: 'short', day: 'numeric' });
export const dogName = (d) => (d ? d.call_name || d.registered_name || 'Unnamed dog' : '');
const enc = encodeURIComponent;

/** A dog that's hers to run (a lease she has in counts): not an outside or pedigree-only dog. */
export const isOwned = (d) => Boolean(d) && !d.pedigree_only && d.status !== 'external_reference' && d.ownership_type !== 'external';
/** One she could sell: hers, and not a dog she leases from someone. */
export const canSell = (d) => isOwned(d) && d.ownership_type !== 'leased_in' && d.status !== 'deceased';
export const isBreeding = (d) => ['active_breeding', 'retired_breeding'].includes(d?.status);

/** Where a section opens: the forest screen when built, else the old page's section. */
export function sectionHref(dogId, key) {
  if (key === 'profile') return `dog.html?id=${enc(dogId)}&s=profile`;
  if (key === 'stud') return `dog-stud.html?id=${enc(dogId)}`;
  if (key === 'pedigree') return `pedigree.html?id=${enc(dogId)}`;
  if (key === 'docs') return `documents.html?dog=${enc(dogId)}`;
  return `dog-legacy.html?id=${enc(dogId)}&s=${enc(key)}`;
}

/** The header card. */
export function hubHead(dog, { dogsById = new Map(), today }) {
  const parent = (id) => (id && dogsById.get(id) ? dogName(dogsById.get(id)) : 'Unknown');
  const pills = [];
  if (dog.pedigree_only) pills.push(['Pedigree only', 'gray']);
  else if (STATUS_PILL[dog.status]) pills.push(STATUS_PILL[dog.status]);
  if (dog.is_archived) pills.push(['Archived', 'gray']);
  const line = [
    ageText(dog.date_of_birth, today) + (dog.dob_is_estimated && dog.date_of_birth ? ' (est.)' : ''),
    dog.sire_id || dog.dam_id ? `${parent(dog.sire_id)} × ${parent(dog.dam_id)}` : '',
    dog.color_markings || ''
  ].filter(Boolean).join(' · ');
  return {
    name: dogName(dog),
    sex: dog.sex === 'male' ? 'm' : dog.sex === 'female' ? 'f' : '',
    pills,
    reg: dog.registered_name && dog.registered_name !== dog.call_name ? dog.registered_name : '',
    line
  };
}

/** A puppy's plan as a stage bar; Deceased as a gray one; null for every other dog. */
export function hubStage(dog, { sales = [], buyerName = () => '' } = {}) {
  if (dog.pedigree_only) return null;
  if (dog.status === 'deceased') return { tone: 'gray', label: 'Deceased', line: dog.date_of_death ? fmt(dog.date_of_death) : '', btns: [], picks: [] };
  if (dog.status !== 'puppy') return null;
  const disp = dog.disposition || 'undecided';
  const sale = sales.find((s) => s.dog_id === dog.id && OPEN_SALE.has(s.status))
    || sales.find((s) => s.dog_id === dog.id && s.status === 'delivered');
  const who = sale ? buyerName(sale.buyer_contact_id) : '';
  const line = sale
    ? [who, sale.status === 'delivered' ? 'went home' : sale.pickup_date ? `goes home ${short(sale.pickup_date)}` : 'go-home not set'].filter(Boolean).join(' · ')
    : DISP_LINE[disp] || '';
  const btns = disp === 'undecided' ? [{ label: 'Available', disp: 'available' }, { label: 'Keeping', disp: 'keeping' }]
    : disp === 'available' && !sale ? [{ label: 'Add sale', icon: 'plus', href: `sale.html?new=1&dog=${enc(dog.id)}` }] : [];
  const picks = STAGE_PICKS.map((k) => ({ disp: k, label: DISP_PILL[k][0], on: disp === k }));
  if (disp === 'placed') picks.push({ disp: 'placed', label: DISP_PILL.placed[0], on: true, locked: true });
  return {
    tone: DISP_TONE[disp] || 'gray',
    label: (DISP_PILL[disp] || DISP_PILL.undecided)[0],
    line,
    btns,
    picks,
    note: sale ? 'Placed comes from the sale. Ending the sale frees the puppy.' : 'Placed comes from a sale.'
  };
}

/**
 * What needs her about this dog: [{ icon, tone, title, sub, href }].
 *   overdue:  her to-dos past their date (eventRepo.getOverdue), any subject
 *   pairings: every pairing; planned ones with this dog are checked with `warnFor`
 *   warnFor:  (pairing) → [{ text }] from pairingWarnings, or [] (the page builds it)
 */
export function hubAttention(dog, { overdue = [], pairings = [], warnFor = () => [], nameOf = dogName, dogsById = new Map(), today }) {
  if (dog.pedigree_only) return [];
  const out = [];
  for (const p of pairings) {
    if (p.is_archived || p.status !== 'planned' || (p.sire_id !== dog.id && p.dam_id !== dog.id)) continue;
    const w = warnFor(p);
    if (!w.length) continue;
    out.push({ icon: 'triangle-alert', tone: 'red', title: `Planned: ${nameOf(dogsById.get(p.dam_id)) || 'Dam'} × ${nameOf(dogsById.get(p.sire_id)) || 'Sire'}`, sub: w.map((x) => x.text).join(' · '), href: `pairing.html?id=${enc(p.id)}` });
  }
  for (const e of overdue) {
    if (e.subject_type !== 'dog' || e.subject_id !== dog.id || e.is_archived) continue;
    const when = e.event_date || e.due_date || '';
    out.push({ icon: 'clock', tone: 'amber', title: e.title || 'To-do', sub: when && when < today ? `Was due ${fmt(when, { weekday: 'short', month: 'short', day: 'numeric' })}` : 'Due today', href: `dog-legacy.html?id=${enc(dog.id)}&s=history&openEvent=${enc(e.id)}` });
  }
  return out;
}

/**
 * The tiles: [{ key, icon, title, sub, href }].
 *   data: { events (this dog's), expenses (this dog's), litters, pairings, sales,
 *           studServices, contracts (naming this dog), documents (this dog's), buyerName,
 *           dogsById, flags (editionFlags), today }
 */
export function hubTiles(dog, data) {
  const { events = [], expenses = [], litters = [], pairings = [], sales = [], studServices = [], contracts = [], documents = [], buyerName = () => '', dogsById = new Map(), flags = {}, today } = data;
  const parent = (id) => (id && dogsById.get(id) ? dogName(dogsById.get(id)) : 'Unknown');
  const tile = (key, icon, title, sub) => ({ key, icon, title, sub, href: sectionHref(dog.id, key) });
  const details = `${dog.registration_number || dog.registry ? 'Registered' : dog.status === 'puppy' ? 'Not registered yet' : 'Not registered'}${dog.pedigree_only ? ' · pedigree only' : dog.microchip_id ? ' · microchipped' : ''}`;
  const pedigree = tile('pedigree', 'git-fork', 'Pedigree', `${parent(dog.sire_id)} × ${parent(dog.dam_id)}`);
  if (dog.pedigree_only) return [tile('profile', 'id-card', 'Details', details), pedigree];

  const live = (x) => !x.is_archived;
  const evs = events.filter(live).sort((a, b) => String(b.event_date || '').localeCompare(String(a.event_date || '')));
  const tests = evs.filter((e) => TEST_EVENT_TYPES.has(e.event_type));
  const planned = (dog.planned_tests || []).length;
  const out = [
    tile('profile', 'id-card', 'Details', details),
    tile('history', 'history', 'History', evs.length ? `${plural(evs.length, 'event')} · last ${short(evs[0].event_date)}` : 'Nothing logged yet'),
    tile('health', 'shield-check', 'Health tests', tests.length || planned ? [tests.length && `${tests.length} done`, planned && `${planned} planned`].filter(Boolean).join(' · ') : 'None yet')
  ];
  if (canSell(dog)) {
    const mine = sales.filter((s) => s.dog_id === dog.id && !s.is_archived);
    const sale = mine.find((s) => OPEN_SALE.has(s.status)) || mine.find((s) => s.status === 'delivered');
    const sub = sale ? [buyerName(sale.buyer_contact_id), sale.status === 'delivered' ? 'went home' : (sale.status === 'paid_in_full' ? 'paid in full' : sale.status === 'deposit_paid' ? 'deposit in' : 'deposit due')].filter(Boolean).join(' · ')
      : dog.status === 'puppy' ? (DISP_PILL[dog.disposition || 'undecided'] || DISP_PILL.undecided)[0] : 'Not for sale';
    out.push(tile('sale', 'tag', 'Sale', sub));
  }
  const ls = litters.filter((l) => live(l) && (l.sire_id === dog.id || l.dam_id === dog.id));
  const breeding = isBreeding(dog) && isOwned(dog);
  if (ls.length || breeding) {
    const pups = ls.reduce((n, l) => n + (Number(l.puppies_born_alive ?? l.puppies_born_total) || 0), 0);
    out.push(tile('litters', 'paw-print', 'Litters', ls.length ? `${ls.length}${pups ? ` · ${plural(pups, 'puppy', 'puppies')} so far` : ''}` : 'None yet'));
  }
  const ps = pairings.filter((p) => live(p) && (p.sire_id === dog.id || p.dam_id === dog.id));
  const books = dog.sex === 'female' ? studServices.filter((s) => live(s) && s.our_dog_id === dog.id) : [];
  if (ps.length || books.length || breeding) {
    const sub = [ps.length && plural(ps.length, 'pairing'), books.length && plural(books.length, 'stud booking')].filter(Boolean).join(' · ');
    out.push(tile('pairings', 'heart-handshake', 'Pairings', sub || 'None yet'));
  }
  if (flags.studServices && isOwned(dog) && dog.sex === 'male' && dog.status === 'active_breeding') {
    const offer = dog.at_stud?.offered ? dog.at_stud : null;
    const nb = studServices.filter((s) => live(s) && s.our_dog_id === dog.id && LIVE_BOOKING.has(s.status)).length;
    out.push(tile('stud', 'concierge-bell', 'At stud', offer ? `Offered${offer.fee ? ` · ${usd(offer.fee)}` : ''}${nb ? ` · ${plural(nb, 'booking')}` : ''}` : 'Not offered'));
  }
  if (flags.shows && !['puppy', 'external_reference'].includes(dog.status)) {
    const titles = (Array.isArray(dog.titles) ? dog.titles : []).map((t) => t?.abbr).filter(Boolean);
    out.push(tile('shows', 'trophy', 'Shows & titles', titles.length ? titles.join(' ') : 'No titles yet'));
  }
  const year = String(today || '').slice(0, 4);
  const spent = expenses.filter((x) => live(x) && String(x.date || x.expense_date || '').startsWith(year)).reduce((n, x) => n + (Number(x.amount) || 0), 0);
  out.push(tile('expenses', 'receipt', 'Expenses', spent ? `${usd(spent)} this year` : expenses.some(live) ? 'None this year' : 'None logged'));
  out.push(pedigree);
  const dogContracts = contracts.filter((c) => live(c) && DOG_CONTRACT_TYPES.has(c.contract_type));
  if (flags.contracts && (dogContracts.length || CO_OWNERSHIP.has(dog.ownership_type))) {
    out.push(tile('contracts', 'file-pen-line', 'Contracts', dogContracts.length ? plural(dogContracts.length, 'contract') : 'None yet'));
  }
  if (flags.documents) {
    const docs = documents.filter(live);
    out.push(tile('docs', 'file-text', 'Documents', docs.length ? plural(docs.length, 'document') : 'None yet'));
  }
  return out;
}

// The old page's sections each key opens (dog-legacy.html?s=), until its batch.
export const LEGACY_SECTIONS = {
  history: { title: 'History', ids: ['timeline-section'] },
  health: { title: 'Health tests', ids: ['planned-tests-section', 'health-tests-section'] },
  sale: { title: 'Sale', ids: ['sales-section'] },
  litters: { title: 'Litters', ids: ['litters-section'] },
  pairings: { title: 'Pairings', ids: ['pairings-section', 'stud-services-section'] },
  shows: { title: 'Shows & titles', ids: ['show-record-section'] },
  expenses: { title: 'Expenses', ids: ['expenses-section'] },
  contracts: { title: 'Contracts', ids: ['contracts-section'] },
  pedigree: { title: 'Pedigree', ids: ['pedigree-section'] }
};

/** Where an old dog.html address goes now: null to stay on the hub. */
export function oldAddressTarget(params, hash = '') {
  const get = (k) => params.get(k);
  if (get('new') || get('pick')) return `dog-edit.html?${params.toString()}`;
  const id = get('id');
  if (!id) return null;
  if (get('edit')) return `dog-edit.html?id=${enc(id)}`;
  if (get('openEvent') || get('logEvent')) {
    const p = new URLSearchParams(params);
    p.set('s', 'history');
    return `dog-legacy.html?${p.toString()}`;
  }
  if (hash === '#offspring') return `dog-legacy.html?id=${enc(id)}&s=pedigree#offspring`;
  const s = get('s');
  if (s && s !== 'profile' && LEGACY_SECTIONS[s]) return sectionHref(id, s);
  if (s === 'stud' || s === 'docs') return sectionHref(id, s);
  return null;
}
