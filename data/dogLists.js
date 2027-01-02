// dogLists.js — the Dogs tab's count cards, rows and dog lists (UI Redesign plan Phase 3; the
// prototype's S.dogs and S.doglist, "The Dogs tab"). Pure: pages/dogs.js reads her records and
// passes them in; nothing here reads or writes.
//
// Cards and lists are lenses, not boxes: a co-owned stud counts under Breeding dogs, Co-owns &
// leases and At stud. Live's fields behind each:
//   - outside: status `external_reference`, or `pedigree_only` (an ancestor), unless a past pup;
//   - past pup: her pup whose sale is Delivered and who left her dogs (External after the
//     delivery prompt, goHome.deliveredOwnershipChanges). A pup kept Co-owned stays hers;
//   - in memory: status `deceased`;
//   - hers: everything else not archived;
//   - co-owns & leases: ownership Co-owned, Leased in or Leased out;
//   - coming home: hers and not home yet (vocab.isNotHomeYet): in Coming home and All my dogs,
//     never among the breeding dogs, next generation or pups;
//   - guardian home: hers and living with someone else (`lives_with_contact_id`), coming home aside;
//   - next generation: hers, kept (disposition Keeping) and not yet Active breeding; "you bred"
//     when it's from one of her litters, else from outside lines (an Acquisition event gives
//     where from and what it cost);
//   - pups (key `forsale`): her puppies Available, Undecided (or none set) or on Health hold; Placed ones
//     show as Sold · going home until delivered;
//     By plan or by litter; the ones she's keeping are in next generation;
//   - on your website: `show_on_website`, while a site is linked;
//   - at stud: her Active breeding males; `at_stud.offered` is the owner's At stud setting
//     (2026-11-25), and bookings are stud services on him Arranged or In progress.
import { isNotHomeYet } from './vocab.js';
import { addDaysToYMD } from './dateUtils.js';

export const SELLING = ['available', 'undecided', 'health_hold'];
export const STUD_HOW = [
  { value: 'natural', label: 'Natural' },
  { value: 'chilled', label: 'Chilled' },
  { value: 'frozen', label: 'Frozen' }
];
export const STUD_OPEN_TO = [
  { value: 'any', label: 'Any breeder' },
  { value: 'approved', label: 'Approved breeders' }
];
// The prototype's pill tones for a dog's status, plan and a stud booking.
export const STATUS_PILL = {
  puppy: ['Puppy', 'blue'], active_breeding: ['Active breeding', 'green'], retired_breeding: ['Retired breeding', 'amber'],
  pet_home: ['Pet home', 'gray'], for_sale: ['For sale', 'amber'], external_reference: ['External', 'gray'], deceased: ['Deceased', 'gray']
};
export const DISP_PILL = { undecided: ['Undecided', 'gray'], keeping: ['Keeping', 'blue'], available: ['Available', 'green'], placed: ['Placed', 'gray'], health_hold: ['Health hold', 'amber'] };
export const STUD_PILL = { arranged: ['Booked', 'blue'], in_progress: ['In progress', 'amber'], completed: ['Completed', 'green'], failed: ['Missed', 'red'], cancelled: ['Cancelled', 'gray'] };
const LIVE_BOOKING = ['arranged', 'in_progress'];

// --- small words ----------------------------------------------------------------------------
export const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
export const andList = (a) => (a.length < 2 ? a.join('') : `${a.slice(0, -1).join(', ')} and ${a[a.length - 1]}`);
const ymd = (v) => /^\d{4}-\d{2}-\d{2}$/.test(v || '');
const daysBetween = (a, b) => Math.round((Date.parse(`${b}T12:00:00Z`) - Date.parse(`${a}T12:00:00Z`)) / 864e5);
// "9 wk" under 120 days, then months, then years (the prototype's age()).
export function ageText(born, today) {
  if (!ymd(born)) return '';
  const d = daysBetween(born, today);
  if (d < 0) return '';
  if (d < 120) return `${Math.floor(d / 7)} wk`;
  const y = Math.floor(d / 365.25);
  return y >= 1 ? `${y} yr` : `${Math.floor(d / 30.4)} mo`;
}
export const usd = (n) => `$${Number(n || 0).toLocaleString('en-US', { minimumFractionDigits: n % 1 ? 2 : 0, maximumFractionDigits: 2 })}`;
const fmtDate = (iso, opt = { month: 'short', day: 'numeric', year: 'numeric' }) => (ymd(iso) ? new Date(`${iso}T12:00:00`).toLocaleDateString('en-US', opt) : '');
const kShort = (k) => String(k || '').replace(/ Kennels?$/, '');
const num = (v) => (v === '' || v == null || Number.isNaN(Number(v)) ? null : Number(v));

// The At stud setting, read safely: { offered, fee, how[], open_to }.
export function studOffer(dog) {
  const s = dog?.at_stud;
  if (!s || !s.offered) return null;
  return { offered: true, fee: num(s.fee), how: (s.how || []).filter((h) => STUD_HOW.some((x) => x.value === h)), open_to: s.open_to === 'any' ? 'any' : 'approved' };
}
const howText = (o) => o.how.map((h) => STUD_HOW.find((x) => x.value === h).label);
const openText = (o) => STUD_OPEN_TO.find((x) => x.value === o.open_to).label;

// --- the model ------------------------------------------------------------------------------
// `data`: { dogs (in scope, archived too), litters, pairings, sales, studServices,
// acquisitions (acquisition events), testedIds (dogs with a genetic, breed-specific or
// screening test logged), contacts, today, websiteLinked, studServicesOn }.
export function dogModel(data) {
  const { dogs = [], litters = [], pairings = [], sales = [], studServices = [], acquisitions = [], testedIds = new Set(), contacts = [], kennels = [], today, websiteLinked = false, studServicesOn = true } = data;
  const byId = new Map(dogs.map((d) => [d.id, d]));
  const litterById = new Map(litters.filter((l) => !l.is_archived).map((l) => [l.id, l]));
  const contactName = (id) => contacts.find((c) => c.id === id)?.name || '';
  const liveSales = sales.filter((s) => !s.is_archived && !['cancelled', 'voided', 'returned'].includes(s.status));
  const saleOf = new Map(liveSales.map((s) => [s.dog_id, s]));
  const bought = new Map();
  acquisitions.filter((e) => !e.is_archived && e.subject_type === 'dog').forEach((e) => { if (!bought.has(e.subject_id)) bought.set(e.subject_id, e); });
  const name = (d) => d?.call_name || d?.registered_name || '';
  const parentsOf = (l) => `${name(byId.get(l.dam_id)) || '?'} × ${name(byId.get(l.sire_id)) || '?'}`;
  const litterName = (l) => (l ? l.nickname || parentsOf(l) : '');

  const isGone = (d) => !d.is_archived && saleOf.get(d.id)?.status === 'delivered' && litterById.has(d.litter_id)
    && (d.status === 'external_reference' || d.ownership_type === 'external');
  const isOut = (d) => !d.is_archived && (d.status === 'external_reference' || d.pedigree_only) && !isGone(d);
  const isMemory = (d) => !d.is_archived && d.status === 'deceased' && !d.pedigree_only;
  const isHers = (d) => !d.is_archived && !isOut(d) && !isMemory(d) && !isGone(d);
  const coKind = (d) => (d.ownership_type === 'co_owned' ? 'Co-own' : ['leased_in', 'leased_out'].includes(d.ownership_type) ? 'Lease' : '');
  const coWith = (d) => contactName((d.co_owner_contact_ids || [])[0]) || contactName(d.owner_contact_id);
  const guardianOf = (d) => (d.lives_with_contact_id && !isNotHomeYet(d) ? contactName(d.lives_with_contact_id) || 'a guardian home' : '');
  const fromHerLitter = (d) => litterById.has(d.litter_id);
  // Where a dog she's keeping came from, only when something on record says so: bought, bred by
  // another kennel or leased in ('outside'); her litter or her kennel ('mine'); else ''.
  const kennelById = new Map(kennels.map((k) => [k.id, k]));
  const originOf = (d) => {
    const k = kennelById.get(d.breeder_kennel_id);
    if (bought.has(d.id)) return 'outside';
    if (fromHerLitter(d) || k?.is_own_kennel) return 'mine';
    return k || d.ownership_type === 'leased_in' ? 'outside' : '';
  };
  const isComing = (d) => isHers(d) && isNotHomeYet(d);
  const isNextGen = (d) => isHers(d) && !isComing(d) && d.disposition === 'keeping' && d.status !== 'active_breeding';
  const isForSale = (d) => isHers(d) && !isComing(d) && d.status === 'puppy' && SELLING.includes(d.disposition || 'undecided');
  const isGoingHome = (d) => isHers(d) && !isComing(d) && d.status === 'puppy' && d.disposition === 'placed';
  const onSite = (d) => isHers(d) && Boolean(d.show_on_website);
  const canStud = (d) => isHers(d) && d.sex === 'male' && d.status === 'active_breeding';
  const bookingsOf = (d) => studServices.filter((s) => !s.is_archived && s.our_dog_id === d.id && LIVE_BOOKING.includes(s.status)).length;
  const siresUsed = new Set([...litterById.values(), ...pairings.filter((p) => !p.is_archived)].map((x) => x.sire_id).filter(Boolean));
  const outsideStuds = () => dogs.filter((d) => isOut(d) && d.sex === 'male' && siresUsed.has(d.id));
  // Females bred to her studs: stud services where her dog is the male.
  const studDams = () => studServices.filter((s) => !s.is_archived && byId.get(s.our_dog_id)?.sex === 'male');
  const ownLitters = (d) => [...litterById.values()].filter((l) => l.dam_id === d.id || l.sire_id === d.id);

  // A pup's asking price: its sale's, else its litter's for its sex (plus Full's surcharge).
  const priceOf = (d) => {
    const s = saleOf.get(d.id);
    if (s && num(s.price) != null) return num(s.price);
    const l = litterById.get(d.litter_id);
    if (!l) return null;
    const sx = d.sex === 'female' ? 'female' : 'male';
    const base = num(l[`expected_price_${sx}`]);
    if (base == null) return null;
    return base + (d.intended_registration === 'full' ? num(l[`full_reg_surcharge_${sx}`]) || 0 : 0);
  };

  const outsideKennel = (d) => contactName(d.owner_contact_id) || 'Outside kennel';
  const sexWord = (d) => (d.sex === 'male' ? 'Male' : d.sex === 'female' ? 'Female' : 'Unknown');
  const colorOf = (d) => d.color_markings || 'Color not set';

  // What a dog's row and tile say in list `k`: { sub, end, pill, facts }.
  // `byLitter`: under a litter's heading, a pup doesn't name its litter again.
  function say(d, k, { byLitter = false } = {}) {
    const lit = litterById.get(d.litter_id), s = saleOf.get(d.id), acq = bought.get(d.id);
    const a = ageText(d.date_of_birth, today);
    if (isGone(d)) {
      const fam = contactName(s?.buyer_contact_id) || contactName(d.owner_contact_id);
      return { sub: [fam, d.status_date && `home ${fmtDate(d.status_date)}`].filter(Boolean).join(' · '), end: null, pill: ['Placed', 'gray'],
        facts: [['Family', fam || '—'], ['Went home', fmtDate(d.status_date) || '—'], ['Litter', litterName(lit) || '—'], ['Sex', sexWord(d)]] };
    }
    if (isMemory(d)) {
      return { sub: [`${(d.date_of_birth || '').slice(0, 4)}–${(d.date_of_death || '').slice(0, 4)}`, d.registered_name].filter(Boolean).join(' · '), end: null, pill: STATUS_PILL.deceased,
        facts: [['Born', fmtDate(d.date_of_birth) || '—'], ['Died', fmtDate(d.date_of_death) || '—'], ['Litters', String(ownLitters(d).length)]] };
    }
    if (isOut(d)) {
      return { sub: [kShort(outsideKennel(d)), d.registered_name].filter(Boolean).join(' · '), end: null, pill: ['Outside', 'gray'], facts: [['Age', a || '—'], ['Color', colorOf(d)]] };
    }
    if (k === 'stud') {
      const o = studOffer(d), n = bookingsOf(d);
      return { sub: o ? [o.fee != null ? usd(o.fee) : '', howText(o).join(', ').toLowerCase()].filter(Boolean).join(' · ') || 'Offered' : 'Not offered', end: o ? plural(n, 'booking') : null, pill: o ? ['At stud', 'violet'] : null,
        facts: [['Fee', o && o.fee != null ? usd(o.fee) : '—'], ['How', o ? howText(o).join(', ') || '—' : '—'], ['Open to', o ? openText(o) : '—'], ['Bookings', String(n)]] };
    }
    if (isComing(d) && (k === 'cominghome' || k === 'all')) {
      const w = contactName(d.lives_with_contact_id), due = fmtDate(d.expected_home_date);
      return { sub: [w && `With ${w}`, due ? `expected ${due}` : 'no date yet'].filter(Boolean).join(' · '), end: null, pill: k === 'all' ? ['Not home yet', 'amber'] : null,
        facts: [['With', w || '—'], ['Expected', due || '—'], ['Age', a || '—'], ['Sex', sexWord(d)]] };
    }
    const kind = coKind(d);
    if (k === 'coowns' && kind) {
      const w = coWith(d);
      return { sub: [w ? `${kind} with ${w}` : kind, a].filter(Boolean).join(' · '), end: null, pill: [kind, kind === 'Lease' ? 'amber' : 'green'],
        facts: [['With', w || '—'], ['Ownership', kind === 'Lease' ? (d.ownership_type === 'leased_in' ? 'Leased in' : 'Leased out') : 'Co-owned'], ['Age', a || '—']] };
    }
    const g = guardianOf(d);
    if (k === 'guardian' && g) {
      return { sub: [`With ${g}`, a].filter(Boolean).join(' · '), end: null, pill: ['Guardian home', 'amber'], facts: [['Lives with', g], ['Age', a || '—']] };
    }
    if (isNextGen(d)) {
      const origin = originOf(d);
      const from = acq ? kShort(acq.details?.source || '') : origin === 'mine' ? litterName(lit) : origin ? kShort(kennelById.get(d.breeder_kennel_id)?.kennel_name || contactName(d.owner_contact_id)) : '';
      const cost = acq && num(acq.cost) != null ? num(acq.cost) : null;
      return { sub: [from && `From ${from}`, a].filter(Boolean).join(' · '), end: cost != null ? usd(cost) : null, pill: origin === 'mine' ? ['You bred', 'blue'] : origin ? ['Brought in', 'violet'] : null,
        facts: [['Age', a || '—'], ['From', from || '—'], cost != null ? ['Cost', usd(cost)] : ['Color', colorOf(d)], ['Litters', String(ownLitters(d).length)]] };
    }
    if (d.status === 'puppy') {
      const fam = s ? contactName(s.buyer_contact_id) : '';
      const p = priceOf(d), disp = DISP_PILL[d.disposition || 'undecided'];
      return { sub: s ? [fam, s.status === 'paid_in_full' ? 'paid in full' : s.status === 'deposit_paid' ? 'deposit paid' : 'deposit pending'].filter(Boolean).join(' · ') : [byLitter ? '' : litterName(lit), d.color_markings].filter(Boolean).join(' · '),
        end: p != null ? usd(p) : null, pill: disp,
        facts: [['Sex', sexWord(d)], ['Color', colorOf(d)], ['Price', p != null ? usd(p) : '—'], ...(s ? [['Family', fam || '—']] : byLitter ? [] : [['Litter', litterName(lit) || '—']])] };
    }
    const nl = ownLitters(d).length;
    return { sub: [d.registered_name, a].filter(Boolean).join(' · '),
      end: null,
      pill: kind ? [kind, kind === 'Lease' ? 'amber' : 'green'] : g ? ['Guardian home', 'amber'] : d.status === 'active_breeding' ? null : STATUS_PILL[d.status] || null,
      facts: [['Age', a || '—'], ['Litters', String(nl)], ['Sex', sexWord(d)], ['Color', colorOf(d)]] };
  }

  // The lists: title, icon, what's in it, its sections in order (each dog in the first that
  // takes it), and where Add dog starts.
  const LISTS = {
    breeding: { title: 'Breeding dogs', icon: 'heart', items: () => dogs.filter((d) => isHers(d) && !isComing(d) && d.status === 'active_breeding'), groups: [['Sires', (d) => d.sex === 'male'], ['Dams', () => true]] },
    nextgen: { title: 'Next generation', icon: 'sprout', items: () => dogs.filter(isNextGen), groups: [['You bred', (d) => originOf(d) === 'mine'], ['From outside lines', (d) => originOf(d) === 'outside'], ['No breeder entered', () => true]] },
    forsale: { title: 'Pups', icon: 'tag', litterSwitch: true, items: () => dogs.filter((d) => isForSale(d) || isGoingHome(d)), groups: [['Available', (d) => d.disposition === 'available'], ['Undecided', (d) => (d.disposition || 'undecided') === 'undecided'], ['Health hold', (d) => d.disposition === 'health_hold'], ['Sold · going home', () => true]] },
    coowns: { title: 'Co-owns & leases', icon: 'heart-handshake', items: () => dogs.filter((d) => isHers(d) && coKind(d)), groups: [['Co-owns', (d) => coKind(d) === 'Co-own'], ['Leases', () => true]] },
    website: { title: 'On your website', icon: 'globe', items: () => dogs.filter(onSite), groups: [['Breeding dogs', (d) => d.status === 'active_breeding'], ['Puppies', (d) => d.status === 'puppy'], ['Others', () => true]] },
    stud: { title: 'At stud', icon: 'concierge-bell', items: () => dogs.filter(canStud), groups: [['Offered', (d) => Boolean(studOffer(d))], ['Not offered', () => true]] },
    all: { title: 'All my dogs', icon: 'dog', archived: true, items: () => dogs.filter((d) => d.is_archived ? !d.pedigree_only : isHers(d)),
      groups: [['Coming home', isComing], ['Co-owns & leases', (d) => Boolean(coKind(d))], ['Sires', (d) => d.status === 'active_breeding' && d.sex === 'male' && !guardianOf(d)], ['Dams', (d) => d.status === 'active_breeding' && !guardianOf(d)], ['Next generation', isNextGen], ['Puppies', (d) => d.status === 'puppy'], ['Retired', (d) => d.status === 'retired_breeding'], ['Pet & guardian homes', () => true]], order: [2, 3, 4, 5, 6, 7, 1, 0] },
    pastpups: { title: 'Past pups', icon: 'house', items: () => dogs.filter(isGone), byLitter: true },
    cominghome: { title: 'Coming home', icon: 'house-plus', items: () => dogs.filter(isComing).sort((a, b) => (a.expected_home_date || '9999').localeCompare(b.expected_home_date || '9999')), groups: [['', () => true]] },
    guardian: { title: 'Guardian homes', icon: 'hand-heart', items: () => dogs.filter((d) => isHers(d) && guardianOf(d)), groups: [['', () => true]] },
    outside: { title: 'Outside studs & dams', icon: 'building-2', items: () => dogs.filter(isOut), groups: [['Studs you’ve used', (d) => siresUsed.has(d.id) && d.sex === 'male'], ['In pedigrees only', () => true]], extra: true },
    memory: { title: 'In memory', icon: 'flower-2', items: () => dogs.filter(isMemory), groups: [['', () => true]] }
  };
  if (!studServicesOn) delete LISTS.stud;

  // A list's sections, in order, empty ones left out: [[label, dogs]].
  // `byLitter`: Pups by litter instead of by plan (her switch over the list).
  function groupsOf(k, list, { byLitter = false } = {}) {
    const L = LISTS[k];
    if (L.byLitter || (byLitter && L.litterSwitch)) {
      const ids = [...new Set(list.map((d) => d.litter_id || ''))];
      ids.sort((a, b) => (litterById.get(b)?.whelp_date || '').localeCompare(litterById.get(a)?.whelp_date || ''));
      return ids.map((id) => { const l = litterById.get(id); return [l ? [l.nickname, parentsOf(l), fmtDate(l.whelp_date, { month: 'short', year: 'numeric' })].filter(Boolean).join(' · ') : 'Not from a litter here', list.filter((d) => (d.litter_id || '') === id)]; }).filter(([, g]) => g.length);
    }
    const left = [...list];
    const out = L.groups.map(([label, test]) => { const g = left.filter(test); g.forEach((d) => left.splice(left.indexOf(d), 1)); return [label, g]; });
    return (L.order ? L.order.map((i) => out[i]) : out).filter(([, g]) => g.length);
  }

  // The lede over a list, where the prototype has one.
  function lede(k) {
    if (k === 'nextgen') {
      const base = LISTS.nextgen.items();
      const young = base.filter((d) => ymd(d.date_of_birth) && daysBetween(d.date_of_birth, today) < 365).length;
      const tested = base.filter((d) => testedIds.has(d.id)).length;
      return `${young} under a year old · ${tested} of ${base.length} with health tests done.`;
    }
    if (k === 'website') return 'What your KennelPort site shows. Switch a dog off on its Details.';
    if (k === 'stud') return 'Only dogs you offer can be shared, listed on your profile and booked.';
    return '';
  }

  // Outside studs & dams' extra card: females bred to her studs.
  function damsBredToHers() {
    return studDams().map((s) => {
      const her = byId.get(s.partner_dog_id), ours = byId.get(s.our_dog_id);
      return { id: s.id, title: name(her) || 'Female', pill: STUD_PILL[s.status] || null, sub: [contactName(s.partner_contact_id), ours ? `bred to ${name(ours)}` : ''].filter(Boolean).join(' · ') };
    });
  }

  // The hub: count cards (only those with dogs) and the rows under them.
  function hub() {
    const br = LISTS.breeding.items(), ng = LISTS.nextgen.items(), fs = dogs.filter(isForSale), gh = dogs.filter(isGoingHome), co = LISTS.coowns.items(), web = LISTS.website.items();
    const st = LISTS.stud ? LISTS.stud.items().filter((d) => studOffer(d)) : [];
    const dams = br.filter((d) => d.sex === 'female').length, sires = br.length - dams;
    const bred = ng.filter((d) => originOf(d) === 'mine').length, outside = ng.filter((d) => originOf(d) === 'outside').length;
    const fsBy = SELLING.map((v) => [fs.filter((d) => (d.disposition || 'undecided') === v).length, { available: 'available', undecided: 'undecided', health_hold: 'on hold' }[v]]).filter(([n]) => n).map(([n, l]) => `${n} ${l}`);
    const leases = co.filter((d) => coKind(d) === 'Lease').length;
    const webLitters = [...litterById.values()].filter((l) => ['expected', 'whelped', 'weaning', 'ready'].includes(l.status)).length;
    const cards = [
      br.length && { key: 'breeding', icon: 'heart', title: 'Breeding dogs', n: br.length, sub: `${plural(dams, 'dam')} · ${plural(sires, 'sire')}` },
      ng.length && { key: 'nextgen', icon: 'sprout', title: 'Next generation', n: ng.length, sub: [bred && `${bred} you bred`, outside && `${outside} from outside lines`, ng.length - bred - outside && `${ng.length - bred - outside} with no breeder entered`].filter(Boolean).join(' · ') },
      (fs.length || gh.length) && { key: 'forsale', icon: 'tag', title: 'Pups', n: fs.length + gh.length, sub: [...fsBy, gh.length && `${gh.length} going home`].filter(Boolean).join(' · ') },
      co.length && { key: 'coowns', icon: 'heart-handshake', title: 'Co-owns & leases', n: co.length, sub: [co.length - leases && plural(co.length - leases, 'co-own'), leases && plural(leases, 'lease')].filter(Boolean).join(' · ') },
      websiteLinked && web.length && { key: 'website', icon: 'globe', title: 'On your website', n: web.length, sub: webLitters ? `${plural(webLitters, 'litter')} too` : 'Dogs shown on your site' },
      st.length && { key: 'stud', icon: 'concierge-bell', title: 'At stud', n: st.length, sub: `${andList(st.map(name))} · ${plural(st.reduce((n, d) => n + bookingsOf(d), 0), 'booking')}` }
    ].filter(Boolean);
    const all = LISTS.all.items().filter((d) => !d.is_archived), past = LISTS.pastpups.items(), gu = LISTS.guardian.items(), coming = LISTS.cominghome.items(), out = LISTS.outside.items(), mem = LISTS.memory.items();
    const used = outsideStuds().length, damsN = studDams().length;
    const rows = [
      { key: 'all', icon: 'dog', title: 'All my dogs', sub: `${plural(all.length, 'dog')}${co.length ? ' · co-owns and leases kept separate' : ''}` },
      coming.length && { key: 'cominghome', icon: 'house-plus', title: 'Coming home', sub: coming.map((d) => `${name(d)}${contactName(d.lives_with_contact_id) ? ` with ${contactName(d.lives_with_contact_id)}` : ''}`).join(' · ') },
      { key: 'pastpups', icon: 'house', title: 'Past pups', sub: past.length ? `${past.length} placed from ${plural(new Set(past.map((d) => d.litter_id)).size, 'litter')}` : 'Pups who’ve gone home land here' },
      gu.length && { key: 'guardian', icon: 'hand-heart', title: 'Guardian homes', sub: gu.map((d) => `${name(d)} with ${guardianOf(d)}`).join(' · ') },
      { key: 'outside', icon: 'building-2', title: 'Outside studs & dams', sub: [used && `${plural(used, 'stud')} used`, damsN && `${plural(damsN, 'female')} bred to yours`, out.length - used && `${out.length - used} in pedigrees`].filter(Boolean).join(' · ') || 'Dogs from other kennels' },
      { key: 'familytree', icon: 'git-fork', title: 'Family tree', sub: 'Your whole program, generation by generation', href: 'pedigree.html?view=kennel' },
      mem.length && { key: 'memory', icon: 'flower-2', title: 'In memory', sub: mem.map(name).join(', ') }
    ].filter(Boolean);
    return { cards, rows };
  }

  return { LISTS, groupsOf, say, lede, hub, damsBredToHers, name, isArchived: (d) => Boolean(d.is_archived), litterName: (id) => litterName(litterById.get(id)) };
}

// What an empty list says.
export const EMPTY_LIST = {
  breeding: 'Your sires and dams show here.', nextgen: 'Dogs you’re keeping to breed show here.', forsale: 'Pups you’re placing show here.',
  coowns: 'Dogs you co-own or lease show here.', website: 'Dogs on your website show here.', stud: 'Males you offer at stud show here.',
  all: 'Your dogs show here.', pastpups: 'Pups who’ve gone home show here.', guardian: 'Dogs in guardian homes show here.', cominghome: 'Dogs still on their way to you show here.',
  outside: 'Studs and dams from other kennels show here.', memory: 'Dogs you’ve lost are remembered here.'
};

// Live's old Dogs addresses (Kels, the Today page, other pages' links): bucket → list.
export const BUCKET_LIST = { puppies: 'forsale', breeding: 'breeding', not_breeding: 'all', external: 'outside', coming_home: 'cominghome' };
export const listFromAddress = (params) => {
  const l = params.get('list');
  if (l) return l === 'pups' ? 'forsale' : l; // the old Current puppies list
  if (params.get('disposition') === 'available') return 'forsale';
  return BUCKET_LIST[params.get('bucket')] || null;
};

// --- the filter sheet's dogs groups (the prototype's FDEF.dogs) ------------------------------
// The dog lists' orders (live's old Dogs table sorted by these columns, owner 2026-12-01); each
// list keeps its sections, sorted within them.
const byName = (a, b) => (a.call_name || a.registered_name || '').localeCompare(b.call_name || b.registered_name || '');
const blankLast = (k) => (a, b) => (a[k] || '\uffff').localeCompare(b[k] || '\uffff') || byName(a, b);
const STATUS_ORDER = Object.keys(STATUS_PILL);
export function dogSorts({ websiteLinked = false } = {}) {
  return [
    ['name', 'Name A–Z', byName],
    ['reg', 'Registered name', blankLast('registered_name')],
    ['breed', 'Breed', blankLast('breed')],
    ['old', 'Oldest first', blankLast('date_of_birth')],
    ['young', 'Youngest first', (a, b) => (b.date_of_birth || '').localeCompare(a.date_of_birth || '') || byName(a, b)],
    ['status', 'Status', (a, b) => STATUS_ORDER.indexOf(a.status) - STATUS_ORDER.indexOf(b.status) || byName(a, b)],
    ['disp', 'Disposition', blankLast('disposition')],
    ...(websiteLinked ? [['site', 'On your website first', (a, b) => Number(Boolean(b.show_on_website)) - Number(Boolean(a.show_on_website)) || byName(a, b)]] : [])
  ];
}
const OWNERSHIP_WORD = { owned: 'Owned', co_owned: 'Co-owned', fostered: 'Fostered', external: 'External', leased_in: 'Leased in', leased_out: 'Leased out' };

export function dogFilterDef(model, { dogsById, today, websiteLinked = false }) {
  const parentName = (id) => (id ? model.name(dogsById.get(id)) || 'Not entered' : 'Not entered');
  return {
    date: 'Born',
    dd: ['Dam', 'Sire', 'Breed'],
    sorts: dogSorts({ websiteLinked }),
    get: {
      Ownership: (d) => OWNERSHIP_WORD[d.ownership_type] || 'None',
      Breed: (d) => d.breed || 'Not entered',
      Show: (d) => (d.is_archived ? 'Archived' : 'Current'),
      date: (d) => d.date_of_birth || '',
      Status: (d) => (STATUS_PILL[d.status] || [d.status || 'None'])[0],
      Sex: (d) => (d.sex === 'male' ? 'Male' : d.sex === 'female' ? 'Female' : 'Unknown'),
      Disposition: (d) => (d.disposition ? DISP_PILL[d.disposition]?.[0] || 'None' : 'None'),
      Dam: (d) => parentName(d.dam_id),
      Sire: (d) => parentName(d.sire_id)
    },
    text: (d) => `${d.call_name || ''} ${d.registered_name || ''}`,
    today
  };
}

// The date range a filter's range choice covers: [from, to] (either null).
export function rangeOf(f, today) {
  if (!f || f.range === 'all') return [null, null];
  if (f.range === 'custom') return [f.from || null, f.to || null];
  const y = Number(today.slice(0, 4));
  if (f.range === 'year') return [`${y}-01-01`, `${y}-12-31`];
  if (f.range === 'last') return [`${y - 1}-01-01`, `${y - 1}-12-31`];
  return [addDaysToYMD(today, -Number(f.range)), today];
}
