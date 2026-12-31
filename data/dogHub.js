// dogHub.js — what a dog's hub shows, worked out without the screen (UI Redesign plan Phase 3,
// batch A, §5.8; the prototype's S.dog, dogStage, dogSectionsBase and the §5.7 doors):
//   - head:  the name, its pills (sex; status, or Pedigree only; Archived), the registered
//            name, and one line: age · sire × dam · color;
//   - stage: a puppy's plan (Undecided, Available, Keeping, Placed, Health hold) as a stage bar,
//            with the quick moves it offers; Deceased as a gray bar; adults have none;
//   - attention: what needs her about this dog (to-dos past their date, planned pairings
//            her warnings flag);
//   - tiles: one per section, each with a line, in the prototype's rules: a pedigree-only
//            ancestor shows only Details and Pedigree (Bring into use first); Relatives where
//            the edition has line management; every dog she could sell has Sale; Breedings
//            (its pairings and litters, a female's outside-stud bookings) on any dog that has
//            one and always on her breeding dogs; Contracts on every dog she owns (Pro) and any
//            a contract names; At stud on her Active breeding males; Shows & titles past
//            puppyhood; Documents where the edition keeps them; Dog card on a sold or placed
//            dog (§5.7 items 14–20, batch C).
// Pure: the page reads the records and passes them in. A tile's `href` is where it opens.
// The section rules themselves are data/dogSections.js.
import { goHomeText } from './goHome.js';
import { ageText, plural, usd, STATUS_PILL, DISP_PILL } from './dogLists.js';
import { breedingGroups, breedingsLine, contractGroups, saleParts, dogCardLine, showParts, showsLine } from './dogSections.js';

export const DISP_TONE = { undecided: 'amber', available: 'blue', keeping: 'green', placed: 'green', health_hold: 'amber' };
const DISP_LINE = {
  available: 'For sale, not sold yet',
  keeping: 'Staying in your program',
  health_hold: 'Not for sale until the health question is settled',
  undecided: 'Not decided yet'
};
// The plans a stage bar's chips change to (Placed comes from a sale, never picked).
export const STAGE_PICKS = ['undecided', 'available', 'keeping', 'health_hold'];
const OPEN_SALE = new Set(['deposit_pending', 'deposit_paid', 'paid_in_full']);
const LIVE_BOOKING = new Set(['arranged', 'in_progress']);
const CO_OWNERSHIP = new Set(['co_owned', 'leased_in', 'leased_out']);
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

/** The hub's sections drawn on dog.html itself (&s=). */
export const FOREST_SECTIONS = ['profile', 'history', 'health', 'pedigree', 'sale', 'breedings', 'contracts', 'shows', 'expenses', 'relatives'];
// Old section keys that land on a new one: Litters and Pairings are one Breedings (§5.7 item 20).
export const SECTION_ALIASES = { litters: 'breedings', pairings: 'breedings' };

/** Where a section opens. */
export function sectionHref(dogId, key) {
  const k = SECTION_ALIASES[key] || key;
  if (k === 'stud') return `dog-stud.html?id=${enc(dogId)}`;
  if (k === 'docs') return `documents.html?dog=${enc(dogId)}`;
  return `dog.html?id=${enc(dogId)}&s=${enc(FOREST_SECTIONS.includes(k) ? k : 'profile')}`;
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
export function hubStage(dog, { sales = [], buyerName = () => '', events = [], litter = null, today = '' } = {}) {
  if (dog.pedigree_only) return null;
  if (dog.status === 'deceased') return { tone: 'gray', label: 'Deceased', line: dog.date_of_death ? fmt(dog.date_of_death) : '', btns: [], picks: [] };
  if (dog.status !== 'puppy') return null;
  const disp = dog.disposition || 'undecided';
  const sale = sales.find((s) => s.dog_id === dog.id && OPEN_SALE.has(s.status))
    || sales.find((s) => s.dog_id === dog.id && s.status === 'delivered');
  const who = sale ? buyerName(sale.buyer_contact_id) : '';
  const line = sale
    ? [who, goHomeText({ sale, events, litter, today, fmt: short })].filter(Boolean).join(' · ')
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
export function hubAttention(dog, { overdue = [], pairings = [], warnFor = () => [], nameOf = dogName, dogsById = new Map(), today, toSign = [], signerName = () => '' }) {
  if (dog.pedigree_only) return [];
  const out = [];
  // Contracts sent and waiting on a signature (§5.7 item 14).
  for (const c of toSign) {
    out.push({ icon: 'file-pen-line', tone: 'amber', title: `${c.title || 'Contract'} · waiting on ${signerName(c) || 'a signature'}`, sub: c.updated_at ? `Sent ${short(String(c.updated_at).slice(0, 10))}` : 'Sent', href: `contract.html?id=${enc(c.id)}` });
  }
  for (const p of pairings) {
    if (p.is_archived || p.status !== 'planned' || (p.sire_id !== dog.id && p.dam_id !== dog.id)) continue;
    const w = warnFor(p);
    if (!w.length) continue;
    out.push({ icon: 'triangle-alert', tone: 'red', title: `Planned: ${nameOf(dogsById.get(p.dam_id)) || 'Dam'} × ${nameOf(dogsById.get(p.sire_id)) || 'Sire'}`, sub: w.map((x) => x.text).join(' · '), href: `pairing.html?id=${enc(p.id)}` });
  }
  for (const e of overdue) {
    if (e.subject_type !== 'dog' || e.subject_id !== dog.id || e.is_archived) continue;
    const when = e.event_date || e.due_date || '';
    out.push({ icon: 'clock', tone: 'amber', title: e.title || 'To-do', sub: when && when < today ? `Was due ${fmt(when, { weekday: 'short', month: 'short', day: 'numeric' })}` : 'Due today', href: `dog-event.html?dog=${enc(dog.id)}&id=${enc(e.id)}` });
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
  const { events = [], expenses = [], litters = [], pairings = [], sales = [], studServices = [], contracts = [], documents = [], buyerName = () => '', dogsById = new Map(), flags = {}, today, relatives = '' } = data;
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
  if (flags.lineManagement) out.push(tile('relatives', 'users', 'Relatives', relatives || 'Relationships across your program'));
  if (canSell(dog)) {
    const sale = saleParts(dog, sales).current;
    const sub = sale ? [buyerName(sale.buyer_contact_id), sale.status === 'delivered' ? 'went home' : (sale.status === 'paid_in_full' ? 'paid in full' : sale.status === 'deposit_paid' ? 'deposit in' : 'deposit due')].filter(Boolean).join(' · ')
      : dog.status === 'puppy' ? (DISP_PILL[dog.disposition || 'undecided'] || DISP_PILL.undecided)[0] : 'Not for sale';
    out.push(tile('sale', 'tag', 'Sale', sub));
  }
  const bg = breedingGroups(dog, { litters, pairings, studServices });
  const breeding = isBreeding(dog) && isOwned(dog);
  if (bg.count || breeding) out.push(tile('breedings', 'paw-print', 'Breedings', breedingsLine(bg, { plural, short }) || 'None yet'));
  // Contracts on every dog she owns (§5.7 item 14), and any dog a contract names.
  const cg = contractGroups(dog, { contracts, sales, studServices });
  const co = CO_OWNERSHIP.has(dog.ownership_type);
  if (flags.contracts && (isOwned(dog) || cg.all.length)) {
    const coLine = co && dog.ownership_type === 'co_owned' ? 'Co-owned' : co ? 'Leased' : '';
    const n = cg.all.length;
    out.push(tile('contracts', 'file-pen-line', 'Contracts', n || coLine ? [coLine, n && plural(n, 'contract'), cg.toSign.length && `${cg.toSign.length} to sign`].filter(Boolean).join(' · ') : 'None yet'));
  }
  if (flags.studServices && isOwned(dog) && dog.sex === 'male' && dog.status === 'active_breeding') {
    const offer = dog.at_stud?.offered ? dog.at_stud : null;
    const nb = studServices.filter((s) => live(s) && s.our_dog_id === dog.id && LIVE_BOOKING.has(s.status)).length;
    out.push(tile('stud', 'concierge-bell', 'At stud', offer ? `Offered${offer.fee ? ` · ${usd(offer.fee)}` : ''}${nb ? ` · ${plural(nb, 'booking')}` : ''}` : 'Not offered'));
  }
  if (flags.shows && !['puppy', 'external_reference'].includes(dog.status)) {
    out.push(tile('shows', 'trophy', 'Shows & titles', showsLine(showParts(dog, events, { today }), { short }) || 'No shows or titles yet'));
  }
  const year = String(today || '').slice(0, 4);
  const spent = expenses.filter((x) => live(x) && String(x.date || x.expense_date || '').startsWith(year)).reduce((n, x) => n + (Number(x.amount) || 0), 0);
  out.push(tile('expenses', 'receipt', 'Expenses', spent ? `${usd(spent)} this year` : expenses.some(live) ? 'None this year' : 'None logged'));
  out.push(pedigree);
  if (flags.documents) {
    const docs = documents.filter(live);
    out.push(tile('docs', 'file-text', 'Documents', docs.length ? plural(docs.length, 'document') : 'None yet'));
  }
  // Print record (Pro): the dog's record to print or share as a PDF, the same print as a
  // pup's Puppy Record (pages/puppy-record.js; an adult's reads Dog Record). Back returns here.
  if (flags.puppyRecord) out.push({ key: 'record', icon: 'printer', title: dog.status === 'puppy' ? 'Puppy record' : 'Dog record', sub: 'Print or share as PDF', href: `puppy-record.html?dogs=${enc(dog.id)}&back=dog` });
  // A sold or placed dog's Dog card, before one is sent (§5.7 item 16).
  const card = flags.dogCards && canSell(dog) ? dogCardLine(dog, sales) : null;
  if (card) out.push({ key: 'dogcard', icon: 'send', title: 'Dog card', sub: card, href: `dog-cards.html?dog=${enc(dog.id)}` });
  return out;
}

/** Where an old dog.html address goes now: null to stay on the hub. */
export function oldAddressTarget(params, hash = '') {
  const get = (k) => params.get(k);
  if (get('new') || get('pick')) return `dog-edit.html?${params.toString()}`;
  const id = get('id');
  if (!id) return null;
  if (get('edit')) return `dog-edit.html?id=${enc(id)}`;
  if (get('openEvent')) return `dog-event.html?dog=${enc(id)}&id=${enc(get('openEvent'))}`;
  if (get('logEvent')) {
    const p = new URLSearchParams(params);
    p.delete('id');
    p.delete('s');
    return `dog-event.html?dog=${enc(id)}&${p.toString()}`;
  }
  if (hash === '#offspring') return `dog.html?id=${enc(id)}&s=pedigree#offspring`;
  const s = get('s');
  if (SECTION_ALIASES[s] || s === 'stud' || s === 'docs') return sectionHref(id, s);
  return null;
}
