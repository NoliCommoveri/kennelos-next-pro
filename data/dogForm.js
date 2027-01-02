// dogForm.js — Edit dog and Add dog, the rules without the screen (UI Redesign plan Phase 3,
// batch A, §5.8; the prototype's S.editdog and S.adddog; the old page's readForm and
// updateWarnings, carried over). The page (pages/dog-edit.js) keeps a draft shaped like a Dog
// and draws it in the prototype's groups; this module:
//   - blankDog / draftFrom: a draft to edit (arrays copied; an older record's import country
//     shown as its country of origin);
//   - KINDS / applyKind: Add dog's first question (a young dog she'll breed later, one of
//     breeding age, an outside dog, a pet or retired dog), which sets the status, plan and
//     ownership the rest starts from. A pup she bred is added on its litter, never here;
//   - ageMismatch / moveToKind: a birth date on the wrong side of her kennel's breeding age
//     for the kind picked, and the change when she says yes;
//   - statusMismatch / ageWords: on Edit, a young dog moved into Active breeding or a grown one
//     back to Puppy, asked before it happens (assets/statusAgeAsk.js, which Add dog's question uses too);
//   - dogProblems: every answer a Save still needs, for the notes beside the boxes;
//   - candidateFrom: what's saved (trimmed; a plan only on a puppy; the import country follows
//     Imported; Lives with only on a co-owned dog; a pedigree-only dog's ownership fixed
//     unless she's bringing it into use);
//   - formWarnings: what she's told as she types, never a block (a sire recorded as female,
//     a date of death without Deceased, the litter's whelp date, sire or dam
//     disagreeing with the dog's);
//   - kindChoices / statusChoices / ownershipChoices: what the edition offers.
// A missing owner is asked on Save, beside the Owner field (dogOwner.js).
// Pure: no repos, no DOM.
import { breederKennelFor, fosterOwnership } from './puppyDefaults.js';
import { monthsBetween } from './dateUtils.js';
import { SCOPED_OWNERSHIP } from './scopePredicates.js';
import { SEX, DOG_STATUS, DISPOSITION, ownershipOffered, REGISTRATION_TYPE, PARENT_TESTS_SHOWN } from './vocab.js';

export const OWNER_REQUIRED = ['external', 'leased_in'];
export const CO_OWNED = 'co_owned';

export const blankDog = () => ({
  call_name: '', registered_name: '', sex: '', date_of_birth: '', dob_is_estimated: false,
  date_of_death: '', breed: '', color_markings: '', registry: '', registration_number: '',
  microchip_id: '', url: '', photos_online: false, show_on_website: false, heats_online: false, waitlist_tests: '',
  sire_id: '', dam_id: '', ownership_type: '', owner_contact_id: '',
  co_owner_contact_ids: [], lives_with_contact_id: '', lives_with_reason: '', expected_home_date: '', litter_id: '', breeder_kennel_id: '', kennel_id: '', status: '', status_date: '', disposition: '', intended_registration: '', notes: '',
  planned_tests: [], additional_registrations: [], imported: false, import_country: '',
  titles: [], country_of_origin: ''
});

export const countryOfOrigin = (d) => String(d?.country_of_origin || '').trim() || (d?.imported ? String(d.import_country || '').trim() : '');

// Hers, or co-owned, and living with somebody else.
export const livesElsewhere = (d) => ['owned', CO_OWNED].includes(d?.ownership_type) && Boolean(d.lives_with_contact_id);

/** A draft of a saved dog; `bringIn` clears ownership and status to be chosen (§5.7 item 1). */
export function draftFrom(dog, { bringIn = false } = {}) {
  const d = {
    ...blankDog(), ...dog,
    co_owner_contact_ids: [...(dog.co_owner_contact_ids || [])],
    additional_registrations: (dog.additional_registrations || []).map((r) => ({ ...r })),
    titles: (Array.isArray(dog.titles) ? dog.titles : []).map((t) => ({ ...t })),
    country_of_origin: countryOfOrigin(dog)
  };
  for (const k of ['call_name', 'registered_name', 'date_of_birth', 'date_of_death', 'breed', 'color_markings', 'registry', 'registration_number', 'microchip_id', 'url', 'notes', 'sire_id', 'dam_id', 'litter_id', 'breeder_kennel_id', 'kennel_id', 'owner_contact_id', 'lives_with_contact_id', 'lives_with_reason', 'expected_home_date', 'disposition', 'intended_registration', 'waitlist_tests']) {
    if (d[k] == null) d[k] = '';
  }
  if (bringIn) Object.assign(d, { ownership_type: '', status: '' });
  return d;
}

// Add dog's first question: what kind of dog it is.
export const KINDS = [
  { key: 'young', label: 'Young/future breeding', status: 'puppy', disposition: 'keeping', ownership_type: 'owned' },
  { key: 'breeding', label: 'Current breeding age', status: 'active_breeding', ownership_type: 'owned' },
  { key: 'outside', label: 'Outside dog', status: 'external_reference', ownership_type: 'external' },
  { key: 'other', label: 'Pet / retired', status: '', ownership_type: 'owned' }
];
/** Pet / retired asks which: nothing is picked for her. */
export const OTHER_STATUSES = [['pet_home', 'Pet home'], ['retired_breeding', 'Retired']];
/** The kinds the edition offers: an outside dog only where other people's dogs are kept. */
export const kindChoices = (flags = {}) => KINDS.filter((k) => k.key !== 'outside' || flags.externalOwnership).map((k) => [k.key, k.label]);
/** The kind's status, plan and ownership on the draft (only what the kind decides). */
export function applyKind(draft, key) {
  const k = KINDS.find((x) => x.key === key);
  if (!k) return draft;
  draft.status = k.status;
  draft.disposition = k.disposition || '';
  draft.ownership_type = k.ownership_type;
  if (k.status !== 'puppy') draft.litter_id = '';
  return draft;
}
/** Which kind a draft reads as (for a draft prefilled another way, e.g. ?pick=). */
export function kindOf(draft) {
  if (draft.status === 'puppy') return 'young';
  if (draft.status === 'external_reference' || draft.ownership_type === 'external') return 'outside';
  if (draft.status === 'active_breeding') return 'breeding';
  return draft.status ? 'other' : '';
}
/** The age (months) her kennel starts breeding that sex: its promote age, or Settings' own defaults. */
export const breedingAge = (kennel, sex) => (sex === 'male' ? kennel?.promote_age_male_months ?? 6 : sex === 'female' ? kennel?.promote_age_female_months ?? 12 : null);
/** { to, months, limit } when the birth date says the other kind (young or breeding), else null. */
export function ageMismatch(draft, kind, { kennel = null, today = '' } = {}) {
  const k = KINDS.find((x) => x.key === kind);
  const born = draft.date_of_birth;
  if (!['young', 'breeding'].includes(kind) || draft.status !== k.status || !/^\d{4}-\d{2}-\d{2}$/.test(born || '') || born > today) return null;
  const limit = breedingAge(kennel, draft.sex);
  if (!limit) return null; // no sex yet, or an age of 0: nothing to hold her to
  const months = monthsBetween(born, today);
  const old = months >= limit;
  return old === (kind === 'breeding') ? null : { to: old ? 'breeding' : 'young', months, limit };
}
/** On Edit: the status she just picked against the dog's age. { to: 'breeding' | 'puppy', born,
 *  months, limit } when a dog short of breeding age is moved into Active breeding, or one past it
 *  back to Puppy; else null. Only a changed status, and only a dog of hers is held to her
 *  kennel's age. `was`: the saved status; `whelped`: its litter's birth date, for a dog with none. */
export function statusMismatch(draft, was, { kennel = null, whelped = '', today = '' } = {}) {
  if (draft.status === was || !SCOPED_OWNERSHIP.has(draft.ownership_type)) return null;
  const kind = { active_breeding: 'breeding', puppy: 'young' }[draft.status];
  const born = draft.date_of_birth || whelped || '';
  const m = kind ? ageMismatch({ ...draft, date_of_birth: born }, kind, { kennel, today }) : null;
  return m && { to: kind === 'breeding' ? 'breeding' : 'puppy', born, months: m.months, limit: m.limit };
}
/** "8 weeks", "7 months", "3 years": a dog's age as she'd say it. */
export function ageWords(born, today) {
  const n = (x, unit) => `${x} ${unit}${x === 1 ? '' : 's'}`;
  const days = Math.round((Date.parse(today) - Date.parse(born)) / 864e5), months = monthsBetween(born, today);
  return days < 14 ? n(days, 'day') : days < 120 ? n(Math.floor(days / 7), 'week') : months < 24 ? n(months, 'month') : n(Math.floor(months / 12), 'year');
}
/** Her yes to that: the other kind's status and plan; the ownership she chose stays. */
export function moveToKind(draft, key) {
  const k = KINDS.find((x) => x.key === key);
  return Object.assign(draft, { status: k.status, disposition: k.disposition || '' });
}
/** A kind she may have bought (the "Did you buy them?" question): hers, not bred here. */
export const canAskBought = (kind) => ['young', 'breeding', 'other'].includes(kind);

/** The statuses and ownerships the edition offers (the old page's rule). */
export function statusChoices(flags = {}, current = '') {
  const list = flags.fullDogStatuses ? DOG_STATUS : DOG_STATUS.filter((o) => ['puppy', 'active_breeding', 'retired_breeding', 'deceased'].includes(o.value) || o.value === current);
  return list.map((o) => [o.value, o.label]);
}
export function ownershipChoices(flags = {}, current = '') {
  return ownershipOffered(flags, current).map((o) => [o.value, o.label]);
}
// Female first, as the prototype asks.
export const sexChoices = () => SEX.filter((o) => o.value !== 'unknown').map((o) => [o.value, o.label]).reverse();
export const dispositionChoices = () => DISPOSITION.filter((o) => o.value !== 'placed').map((o) => [o.value, o.label]);
export const registrationChoices = () => [['', 'Not decided'], ...REGISTRATION_TYPE.map((o) => [o.value, o.label])];
export const testsShownChoices = () => [['', 'Follow Waitlist settings'], ...PARENT_TESTS_SHOWN.map((o) => [o.value, o.label])];

const trim = (v) => String(v ?? '').trim();
const orNull = (v) => (v === '' || v == null ? null : v);

/**
 * What a Save still needs, each [field, what to say]. dogRepo's own rules, asked beside the box.
 *   bringIn: her choosing an ownership and status; pedigreeOnly: editing a pedigree-only dog
 */
export function dogProblems(draft, { today = '', bringIn = false, pedigreeOnly = false } = {}) {
  const has = (k) => trim(draft[k]) !== '';
  const out = [];
  if (!has('call_name') && !(pedigreeOnly && has('registered_name'))) out.push(['call_name', pedigreeOnly ? 'Add a call name or a registered name' : 'Add the call name']);
  if (!has('sex')) out.push(['sex', 'Pick the sex']);
  if (!has('breed')) out.push(['breed', 'Add the breed']);
  if (!pedigreeOnly && !has('ownership_type')) out.push(['ownership_type', 'Pick the ownership']);
  if (!has('status') && (bringIn || !pedigreeOnly)) out.push(['status', 'Pick the status']);
  if (today && draft.date_of_birth > today) out.push(['date_of_birth', 'That date hasn’t come yet']);
  if (draft.date_of_death && draft.date_of_birth && draft.date_of_death < draft.date_of_birth) out.push(['date_of_death', 'That’s before the birth date']);
  return out;
}

/**
 * What's saved from a draft.
 *   original:          the saved dog (null for Add dog)
 *   pedigreeOnlyEdit:  editing a pedigree-only dog without bringing it in: its ownership
 *                      stays as it was (external, no owner)
 */
export function candidateFrom(draft, { original = null, pedigreeOnlyEdit = false } = {}) {
  const country = trim(draft.country_of_origin).replace(/\s+/g, ' ');
  const puppy = draft.status === 'puppy';
  const out = {
    ...draft,
    call_name: trim(draft.call_name),
    registered_name: trim(draft.registered_name),
    breed: trim(draft.breed),
    color_markings: trim(draft.color_markings),
    registry: trim(draft.registry),
    registration_number: trim(draft.registration_number),
    microchip_id: trim(draft.microchip_id),
    url: trim(draft.url),
    notes: String(draft.notes ?? ''),
    dob_is_estimated: Boolean(draft.dob_is_estimated),
    imported: Boolean(draft.imported),
    country_of_origin: country,
    // While Imported is on the import country is the country of origin (D8).
    import_country: draft.imported ? country : '',
    additional_registrations: (draft.additional_registrations || []).map((r) => ({ registry: trim(r.registry), registration_number: trim(r.registration_number), registered_name: trim(r.registered_name) })),
    titles: (draft.titles || []).map((t) => ({ ...t, abbr: trim(t.abbr), organization: trim(t.organization) })),
    // A plan is a puppy's only (vocab.js): cleared past puppyhood, Undecided by default.
    disposition: puppy ? (draft.disposition || 'undecided') : null,
    intended_registration: orNull(draft.intended_registration),
    waitlist_tests: orNull(draft.waitlist_tests),
    sire_id: orNull(draft.sire_id),
    dam_id: orNull(draft.dam_id),
    litter_id: orNull(draft.litter_id),
    breeder_kennel_id: orNull(draft.breeder_kennel_id),
    owner_contact_id: orNull(draft.owner_contact_id),
    co_owner_contact_ids: [...(draft.co_owner_contact_ids || [])],
    // An owned or co-owned dog's only (dogRepo.livesWithFix clears what doesn't fit on save).
    lives_with_contact_id: livesElsewhere(draft) ? draft.lives_with_contact_id : null,
    lives_with_reason: livesElsewhere(draft) ? orNull(draft.lives_with_reason) || (draft.ownership_type === 'owned' ? 'not_home_yet' : null) : null,
    expected_home_date: livesElsewhere(draft) ? orNull(draft.expected_home_date) : null,
    kennel_id: orNull(draft.kennel_id),
    photos_online: Boolean(draft.photos_online),
    show_on_website: Boolean(draft.show_on_website),
    heats_online: Boolean(draft.heats_online) && draft.sex === 'female'
  };
  if (pedigreeOnlyEdit && original) {
    Object.assign(out, {
      ownership_type: original.ownership_type, status: original.status, owner_contact_id: original.owner_contact_id ?? null,
      co_owner_contact_ids: original.co_owner_contact_ids || [], lives_with_contact_id: null, kennel_id: original.kennel_id ?? null
    });
  }
  return out;
}

/**
 * What she's told as she types: { plain: [text], dob: { litter } | null, parents: [{ role, litter }] }.
 *   dogsById, littersById: Maps of her records
 */
export function formWarnings(draft, { dogsById = new Map(), littersById = new Map() } = {}) {
  const plain = [];
  const sire = dogsById.get(draft.sire_id);
  const dam = dogsById.get(draft.dam_id);
  if (sire && sire.sex === 'female') plain.push('The sire is recorded as female.');
  if (dam && dam.sex === 'male') plain.push('The dam is recorded as male.');
  if (draft.date_of_death && draft.status !== 'deceased') plain.push('A date of death is set but the status isn’t Deceased.');
  const litter = draft.litter_id ? littersById.get(draft.litter_id) : null;
  const dob = litter && litter.whelp_date && draft.date_of_birth && draft.date_of_birth !== litter.whelp_date ? { litter } : null;
  const parents = litter ? ['sire', 'dam'].filter((role) => litter[`${role}_id`] && draft[`${role}_id`] && draft[`${role}_id`] !== litter[`${role}_id`]).map((role) => ({ role, litter })) : [];
  return { plain, dob, parents };
}

/** A litter picked for a puppy fills what it knows, never over what she typed. A foster-in
 *  litter makes an Owned (or not yet chosen) pup Fostered, its owner the foster partner
 *  unless she chose another (`myContactId`: her own contact, which the partner replaces). */
export function fromLitter(draft, litter, dogsById = new Map(), myContactId = null) {
  if (!litter) return draft;
  if (litter.whelp_date && !draft.date_of_birth) draft.date_of_birth = litter.whelp_date;
  if (litter.sire_id && !draft.sire_id) draft.sire_id = litter.sire_id;
  if (litter.dam_id && !draft.dam_id) draft.dam_id = litter.dam_id;
  if (!draft.breeder_kennel_id) {
    // Her own dam's kennel, or on a foster-in litter the outside dam's (puppyDefaults).
    const bred = breederKennelFor(litter, litter.dam_id ? dogsById.get(litter.dam_id) : null);
    if (bred) draft.breeder_kennel_id = bred;
  }
  const foster = fosterOwnership(litter);
  if (foster && ['', 'owned'].includes(draft.ownership_type || '')) {
    draft.ownership_type = foster.ownership_type;
    if (!draft.owner_contact_id || draft.owner_contact_id === myContactId) draft.owner_contact_id = foster.owner_contact_id || '';
  }
  if (!draft.breed) {
    const d = litter.dam_id ? dogsById.get(litter.dam_id) : null;
    if (d?.breed) draft.breed = d.breed;
  }
  return draft;
}
