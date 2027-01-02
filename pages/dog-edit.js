// dog-edit.js — Edit dog and Add dog in the forest look (UI Redesign plan Phase 3, batch A,
// §5.8; the prototype's S.editdog and S.adddog; the rules are data/dogForm.js, carried over
// from the old page's form):
//   - dog-edit.html?id=: the record in the prototype's groups (Who, Parents, Papers, In your
//     program, Online), with every field live keeps (§5.7 item 8: notes and Birth date
//     estimated in Who; other registrations and the breeder kennel in Papers; co-owners in In
//     your program; the photos link, health tests on family pages and a female's heats on
//     your website in Online; intended registration with the puppy's plan), the titles where
//     the edition has no Shows & titles (Lite; elsewhere they're on Shows & titles, batch C),
//     then Save. At the foot: Archive (Lite: Remove from
//     program, live's departure, asked plainly first; §5.7 item 2), then "Entered by mistake?
//     Delete it", which a dog anything points to can't do (it says what).
//   - ?id=&bringin=1: Bring into use (§5.7 item 1): ownership and status start empty, to be
//     chosen; saving makes the pedigree-only dog one of hers.
//   - ?new=1: Add dog: what kind of dog first (it sets the status, plan and ownership), then
//     Who and Parents (an outside dog starts from whose it is: the
//     owner, needed, and their kennel, each picked or added there, data/dogOwner.js); "More fields" opens the rest. A dog
//     she bought asks who from, when and the price (an acquisition event, its price an
//     expense, as Kels's Add dogs records it). ?pick=<stud service> prefills the pick puppy
//     (studRules.pickPupDefaults) and marks the pick claimed once saved. Lite's cap shows its
//     count, and a blocked save the upgrade note. A pup she bred isn't added here: "Need to
//     add pups?" goes to Add breeding (?pups=1), then the litter's Births. A birth date on
//     the wrong side of her kennel's breeding age for that sex asks which kind it is.
// Edit asks the same of a status: a young dog moved into Active breeding, or a grown one back to
// Puppy, is confirmed first (assets/statusAgeAsk.js). No puts the status back, the plan untouched.
// The save keeps the old page's prompts: a date of death offers Deceased; leaving Deceased
// asks; joining the breeding program asks about her website; a changed intended
// registration offers to change an open sale; Keeping offers her planned tests; Deceased
// offers to tidy what the dog leaves open. A saved form goes to the dog's hub.
import { dogRepo, ReferenceBlockedError, dogName as nameOf, showsCollar, pickerGroups } from '../data/dogRepo.js';
import { CapExceededError, blockerList } from '../data/repoBase.js';
import { contactRepo } from '../data/contactRepo.js';
import { litterRepo } from '../data/litterRepo.js';
import { moveLitterPups } from '../data/pedigreeEdit.js';
import { pairingRepo } from '../data/pairingRepo.js';
import { saleRepo } from '../data/saleRepo.js';
import { kennelRepo, seedTestsKennel } from '../data/kennelRepo.js';
import { breedChoices } from '../data/dogSearch.js';
import { eventRepo } from '../data/eventRepo.js';
import { studServiceRepo } from '../data/studServiceRepo.js';
import { pickPupDefaults } from '../data/studRules.js';
import { getMyContactId } from '../data/kennelSetup.js';
import { editionFlags, dogCapStatus } from '../data/editionConfig.js';
import { websiteLinkOffered, goesWithLitters } from '../data/kennelportApi.js';
import { isWaitlistOnlineOffered } from '../data/cloud/cloudConfig.js';
import { getActiveKennelId, resolveKennelIdForWrite, SCOPED_OWNERSHIP } from '../data/kennelScope.js';
import { isReadOnly, readOnlyWhy } from '../data/demoMode.js';
import { todayYMD } from '../data/dateUtils.js';
import { REGISTRATION_TYPE, COLLAR_COLOR, descriptor, LIVES_WITH_REASON } from '../data/vocab.js';
import { formTitleChips, splitTitleInput, titleSuggestions, MAX_ABBR } from '../data/dogTitles.js';
import { collarLabel } from '../data/collarColor.js';
import { priceForRegistrationChange, depositForRegistrationChange } from '../data/saleDefaults.js';
import {
  blankDog, draftFrom, kindChoices, applyKind, kindOf, ageMismatch, moveToKind, statusMismatch, canAskBought, statusChoices, ownershipChoices, sexChoices,
  dispositionChoices, registrationChoices, testsShownChoices, candidateFrom, formWarnings, fromLitter, OWNER_REQUIRED, OTHER_STATUSES, dogProblems
} from '../data/dogForm.js';
import { NEW, kennelOfOwner, ownerProblems, ownerQuestions, saveDogWithOwner } from '../data/dogOwner.js';
import { esc, param, fmtMoney, confirmModal } from '../assets/ui.js';
import { repaint } from '../assets/forestPaint.js';
import { icon } from '../assets/icon.js';
import { formKit, wireForm, settleForms, touch, guardLeave } from '../assets/forestForm.js';
import { ask } from '../assets/forestAsk.js';
import { askStatusAge } from '../assets/statusAgeAsk.js';
import { toast, toastNext } from '../assets/forestToast.js';
import { renderUpgradeNudge } from '../assets/upgradeNudge.js';
import { askRegistrationPrice } from '../assets/salePrompts.js';
import { redrawAppbar, shellBack } from '../nav.js';

const screen = document.getElementById('screen');
const errorBox = document.getElementById('page-error');
const chev = `<span class="chev">${icon('chevron-right')}</span>`;
const fmt = (iso) => (/^\d{4}-\d{2}-\d{2}$/.test(iso || '') ? new Date(`${iso}T12:00:00`).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }) : '');
const enc = encodeURIComponent;
const REGISTRIES = ['AKC', 'UKC', 'CKC', 'FCI', 'KC'];

function showError(msg) {
  errorBox.hidden = false;
  errorBox.innerHTML = `<div class="stub-note warn">${icon('circle-alert')}<span>${esc(msg)}</span></div>`;
  errorBox.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
}
function clearError() { errorBox.hidden = true; errorBox.innerHTML = ''; }
const paint = (html) => repaint(screen, html);

const ctx = {
  mode: 'edit',          // 'new' | 'edit'
  bringIn: false,
  original: null,
  pickServiceId: null,
  dogs: [], contacts: [], litters: [], kennels: [], breeds: [], titleEvents: [],
  dogsById: new Map(), contactsById: new Map(), littersById: new Map(), kennelsById: new Map(),
  cap: null,
  mates: []              // a pup's littermates, for the collar clash
};
let draft = blankDog();
const ui = { selOpen: null, more: false, bought: false, buy: { from: '', date: '', price: '' }, titleAdd: '',
  // A new owner and kennel as she types them; what Save asked; the names she said are new; and
  // the kennel the owner filled in (hers to change, and to follow the next owner she picks).
  typed: { name: '', phone: '', email: '', kennel: '' }, asks: {}, notSame: {}, filledKennel: '' };
const kit = formKit(new Proxy({}, {
  get: (_, k) => (k === '_kind' ? ui.kind : k.startsWith('buy.') ? ui.buy[k.slice(4)] : k.startsWith('typed.') ? ui.typed[k.slice(6)] : draft[k]),
  set: (_, k, v) => { if (k === '_kind') ui.kind = v; else if (k.startsWith('buy.')) ui.buy[k.slice(4)] = v; else if (k.startsWith('typed.')) ui.typed[k.slice(6)] = v; else draft[k] = v; return true; }
}), ui, { bools: ['dob_is_estimated', 'imported', 'photos_online', 'show_on_website', 'heats_online', '_bought'] });
const { fIn, fText, fSel, fChips, fSwitch, formCard } = kit;

const isPedigreeOnlyEdit = () => Boolean(ctx.original?.pedigree_only) && !ctx.bringIn;
const nameOfId = (id) => nameOf(ctx.dogsById.get(id));

// --- loading ------------------------------------------------------------------------------
async function loadRefs() {
  const [dogs, contacts, litters, kennels, breedPool] = await Promise.all([
    dogRepo.getAll({ includeArchived: true, includePedigreeOnly: true }),
    contactRepo.getAll({ includeArchived: true }),
    litterRepo.getAll({ includeArchived: true }),
    kennelRepo.getAll({ includeArchived: true }),
    kennelRepo.getBreedVocabulary()
  ]);
  Object.assign(ctx, {
    dogs, contacts, litters, kennels,
    breeds: breedChoices({ dogs, pool: breedPool }),
    dogsById: new Map(dogs.map((d) => [d.id, d])),
    contactsById: new Map(contacts.map((c) => [c.id, c])),
    littersById: new Map(litters.map((l) => [l.id, l])),
    kennelsById: new Map(kennels.map((k) => [k.id, k]))
  });
}
// The kennel a dog she owns goes in: the active scope, else her only kennel (the old rule).
function preferredOwnKennelId() {
  const own = ctx.kennels.filter((k) => k.is_own_kennel && !k.is_archived);
  const active = getActiveKennelId();
  if (active && own.some((k) => k.id === active)) return active;
  return own.length === 1 ? own[0].id : null;
}

// --- choices ------------------------------------------------------------------------------
function dogChoices(sex, current) {
  const me = ctx.original?.id;
  const dogs = ctx.dogs.filter((d) => d.id !== me && (!d.is_archived || d.id === current) && (d.id === current || d.sex === sex || d.sex === 'unknown'));
  const label = (d) => `${nameOf(d)}${d.call_name && d.registered_name && d.registered_name !== d.call_name ? ` · ${d.registered_name}` : ''}`;
  return [['', 'Not entered'], ...pickerGroups(dogs).map((g) => ({ group: g.label, opts: g.dogs.map((d) => [d.id, label(d)]) }))];
}
const contactChoices = (current, none = 'None') => [['', none], ...ctx.contacts.filter((c) => !c.is_archived || c.id === current).sort((a, b) => String(a.name).localeCompare(String(b.name))).map((c) => [c.id, c.name || 'Unnamed'])];
function litterChoices() {
  const n = (id) => nameOfId(id) || '—';
  return [['', 'Not from a litter here'], ...ctx.litters.filter((l) => !l.is_archived || l.id === draft.litter_id)
    .sort((a, b) => String(b.whelp_date || '').localeCompare(String(a.whelp_date || '')))
    .map((l) => [l.id, `${n(l.dam_id)} × ${n(l.sire_id)}${l.whelp_date ? ` · ${fmt(l.whelp_date)}` : ''}`])];
}
const kennelChoices = (ownOnly, none) => [['', none], ...ctx.kennels.filter((k) => (!ownOnly || k.is_own_kennel) && (!k.is_archived || k.id === draft.kennel_id || k.id === draft.breeder_kennel_id)).map((k) => [k.id, `${k.kennel_name}${k.is_own_kennel ? ' · your kennel' : ''}`])];

// The dates Who asks: a death date is with Status, but a pedigree-only dog has no Status.
const whoDates = () => (ctx.mode === 'edit' && isPedigreeOnlyEdit() ? ['date_of_birth', 'date_of_death'] : ['date_of_birth']);

// --- the groups ---------------------------------------------------------------------------
function whoCard() {
  const req = !isPedigreeOnlyEdit();
  const collar = showsCollar(draft);
  const clash = collar && draft.collar_color ? ctx.mates.find((m) => m.collar_color === draft.collar_color && m.id !== ctx.original?.id && (!draft.litter_id || m.litter_id === draft.litter_id)) : null;
  return formCard('Who', `
    ${fIn('call_name', 'Call name', { required: req, hint: req ? '' : 'Optional for a pedigree-only dog: its registered name shows instead.' })}
    ${fIn('registered_name', 'Registered name')}
    <div class="f-group"><div class="group-label">Sex <span class="req" aria-label="required">*</span></div>${kit.fSeg('sex', sexChoices(), 'Sex')}${kit.note('sex')}</div>
    <div class="dates">${fIn('date_of_birth', 'Date of birth', { type: 'date', max: todayYMD() })}${ctx.mode === 'edit' && isPedigreeOnlyEdit() ? fIn('date_of_death', 'Date of death', { type: 'date' }) : ''}</div>
    ${whoDates().some((k) => draft[k]) ? `<span>${whoDates().filter((k) => draft[k]).map((k) => `<button type="button" class="link" data-clear-date="${k}">Clear ${k === 'date_of_birth' ? 'birth date' : 'date of death'}</button>`).join(' · ')}</span>` : ''}
    ${fChips('dob_is_estimated', '', [['true', 'Birth date estimated']], { toggle: true })}
    ${fIn('color_markings', 'Color / markings')}
    ${collar ? `${fChips('collar_color', 'Collar', COLLAR_COLOR.map((c) => [c.value, c.label]), { toggle: true })}${clash ? `<p class="f-note">${icon('info')}<span>${esc(nameOf(clash))} already wears ${esc(collarLabel(draft.collar_color))}.</span></p>` : ''}` : ''}
    ${fIn('breed', 'Breed', { required: true, attrs: 'list="breed-list"' })}<datalist id="breed-list">${ctx.breeds.map((b) => `<option value="${esc(b)}"></option>`).join('')}</datalist>
    ${ctx.mode === 'edit' || ui.more ? fText('notes', 'Notes') : ''}`);
}

function titlesCard() {
  const { field, event, name } = formTitleChips(draft, ctx.titleEvents);
  const rows = field.map((t, i) => `<div class="dates" data-title-row="${i}">
      <label>Title<input data-arr="titles|${i}|abbr" value="${esc(t.abbr)}" maxlength="${MAX_ABBR}" list="title-suggestions" autocomplete="off"></label>
      <label>Organization<input data-arr="titles|${i}|organization" value="${esc(t.organization || '')}" autocomplete="off"></label>
      <label>Earned<input type="date" data-arr="titles|${i}|earned_on" value="${esc(t.earned_on || '')}" max="${todayYMD()}"></label>
    </div><button type="button" class="set-link" data-title-remove="${i}">${icon('x')}Remove ${esc(t.abbr || 'this title')}</button>`).join('');
  const fixed = [...event.map((t) => `${esc(t.abbr)} <small>logged${t.earned_on ? ` · ${esc(fmt(t.earned_on))}` : ''}</small>`), ...name.map((t) => `${esc(t.abbr)} <small>in the registered name</small>`)];
  return formCard('Titles', `
    ${rows}
    ${fixed.length ? `<p class="f-hint">${fixed.join(' · ')}</p>` : ''}
    <div class="dates"><label>Add a title<input data-title-input value="${esc(ui.titleAdd)}" placeholder="CH, GCH, CGC…" list="title-suggestions" autocomplete="off"></label></div>
    <button type="button" class="set-link" data-title-add>${icon('plus')}Add title</button>
    <datalist id="title-suggestions">${titleSuggestions().map((a) => `<option value="${esc(a)}"></option>`).join('')}</datalist>`, 'Several at once: “GCH CH”');
}

function parentsCard() {
  const puppy = draft.status === 'puppy';
  const lit = puppy && draft.litter_id ? ctx.littersById.get(draft.litter_id) : null;
  return formCard('Parents', `
    ${ctx.mode === 'edit' && (puppy || draft.litter_id) ? fSel('litter_id', 'Litter', litterChoices()) : ''}
    ${lit ? `<p class="f-note">${icon('info')}<span>Sire, dam and birth date come from the litter.</span></p>` : ''}
    ${fSel('sire_id', 'Sire', dogChoices('male', draft.sire_id))}
    ${fSel('dam_id', 'Dam', dogChoices('female', draft.dam_id))}`);
}

function warningsHtml() {
  const w = formWarnings(draft, ctx);
  const parts = [];
  if (w.plain.length) parts.push(`<div class="stub-note warn">${icon('triangle-alert')}<span>${w.plain.map(esc).join('<br>')}</span></div>`);
  if (w.dob) parts.push(`<div class="stub-note warn">${icon('triangle-alert')}<span>The birth date (${esc(fmt(draft.date_of_birth))}) isn’t the litter’s whelp date (${esc(fmt(w.dob.litter.whelp_date))}).<br>
    <button type="button" class="link" data-dob="dog">Use the litter’s date</button> · <button type="button" class="link" data-dob="litter">Change the litter’s date</button> · <button type="button" class="link" data-dob="none">Change litter</button></span></div>`);
  for (const p of w.parents) {
    const was = nameOfId(p.litter[`${p.role}_id`]) || 'another dog';
    parts.push(`<div class="stub-note warn">${icon('triangle-alert')}<span>${p.role === 'sire' ? 'Sire' : 'Dam'} (${esc(nameOfId(draft[`${p.role}_id`]) || 'another dog')}) isn’t this litter’s ${p.role} (${esc(was)}). Saving keeps it for this dog only, as in a split litter.<br>
      <button type="button" class="link" data-par-litter="${p.role}">Use the litter’s ${p.role}</button> · <button type="button" class="link" data-par-dog="${p.role}">Change the litter’s ${p.role} (every pup on ${esc(was)})</button></span></div>`);
  }
  return parts.join('');
}

function papersCard() {
  const regs = (draft.additional_registrations || []).map((r, i) => `<div class="dates">
      <label>Other registry<input data-arr="additional_registrations|${i}|registry" value="${esc(r.registry || '')}" placeholder="UKC, CKC…" autocomplete="off"></label>
      <label>Number<input data-arr="additional_registrations|${i}|registration_number" value="${esc(r.registration_number || '')}" autocomplete="off"></label>
      <label>Registered as<input data-arr="additional_registrations|${i}|registered_name" value="${esc(r.registered_name || '')}" placeholder="If different" autocomplete="off"></label>
    </div><button type="button" class="set-link" data-reg-remove="${i}">${icon('x')}Remove this registration</button>`).join('');
  return formCard('Papers', `
    <div class="dates">${fIn('registry', 'Registry', { attrs: 'list="registry-list"' })}${fIn('registration_number', 'Registration number')}</div>
    <datalist id="registry-list">${REGISTRIES.map((r) => `<option value="${r}"></option>`).join('')}</datalist>
    ${regs}
    <button type="button" class="set-link" data-reg-add>${icon('plus')}Add another registration</button>
    ${fSel('breeder_kennel_id', 'Breeder kennel', kennelChoices(false, 'Not set'), { hint: 'Who bred this dog: your kennel for a litter of yours, or the outside kennel you got it from.' })}
    ${fIn('microchip_id', 'Microchip', { ph: '15 digits' })}
    ${fSwitch('imported', 'Imported from another country')}
    ${fIn('country_of_origin', 'Country of origin', { hint: draft.imported ? 'Also the country it was imported from.' : '' })}`);
}

// Whose dog it is. The two fields stand in one place at a time: the card Add dog opens an
// outside dog with, or In your program.
const asksWhoseFirst = () => ctx.mode === 'new' && ui.kind === 'outside' && OWNER_REQUIRED.includes(draft.ownership_type);
function askNote(which, use, other) {
  const q = ui.asks[which];
  if (!q) return '';
  return `<div class="stub-note" role="alert" data-ask="${which}">${icon(which === 'owner' ? 'user-round' : 'building-2')}<span>${esc(q.text)} <button type="button" class="link" data-ask-use="${which}">${use}</button> · <button type="button" class="link" data-ask-new="${which}">${other}</button></span></div>`;
}
function ownerFields() {
  const needed = OWNER_REQUIRED.includes(draft.ownership_type);
  const canAdd = needed || draft.ownership_type === 'leased_out';
  if (!canAdd && !draft.owner_contact_id) return '';
  const opts = contactChoices(draft.owner_contact_id, needed ? 'Choose the owner' : 'None');
  return `${fSel('owner_contact_id', 'Owner', canAdd ? [...opts, [NEW, '+ New contact']] : opts, { required: needed })}
    ${draft.owner_contact_id === NEW ? `${fIn('typed.name', 'Owner’s name', { required: true })}<div class="dates">${fIn('typed.phone', 'Phone', { type: 'tel' })}${fIn('typed.email', 'Email', { type: 'email' })}</div>` : ''}
    ${askNote('owner', 'Use this contact', 'Someone new')}`;
}
function kennelFields() {
  if (!editionFlags.multiKennel || !draft.ownership_type) return '';
  if (SCOPED_OWNERSHIP.has(draft.ownership_type)) return fSel('kennel_id', 'Kennel', kennelChoices(true, 'Choose your kennel'), { required: true });
  // An outside dog's is the owner's, never one of hers (one already on the dog still shows).
  const opts = kennelChoices(false, 'None').filter(([id]) => draft.ownership_type !== 'external' || id === draft.kennel_id || !ctx.kennelsById.get(id)?.is_own_kennel);
  return `${fSel('kennel_id', 'Kennel', [...opts, [NEW, '+ New kennel']])}
    ${draft.kennel_id === NEW ? fIn('typed.kennel', 'Kennel name') : ''}
    ${askNote('kennel', 'Use this kennel', 'A different one')}`;
}
const whoseCard = () => (asksWhoseFirst() ? formCard('Whose dog is this?', `${ownerFields()}${kennelFields()}`) : '');

// Who the dog lives with: a co-owned dog, one of its co-owners; an owned one, anyone else. With
// someone else, why: an owned dog always says (Not home yet to start with), a co-owned one
// only when it's still to come home.
function livesWithFields(co, offered) {
  if (!co && draft.ownership_type !== 'owned') return '';
  const who = co ? [['', 'You'], ...offered.map((id) => [id, ctx.contactsById.get(id)?.name || 'A co-owner'])]
    : contactChoices(draft.lives_with_contact_id, 'You').filter(([id]) => id !== getMyContactId());
  const notHome = (co ? [['', 'It lives there']] : []).concat(LIVES_WITH_REASON.filter((r) => !co || r.value === 'not_home_yet').map((r) => [r.value, r.label]));
  return `${fSel('lives_with_contact_id', 'Lives with', who, co ? {} : { hint: 'Still with the breeder, a trainer or a handler? Choose them.' })}
    ${draft.lives_with_contact_id ? fChips('lives_with_reason', 'Why there', notHome) : ''}
    ${draft.lives_with_contact_id && draft.lives_with_reason === 'not_home_yet' ? `<div class="dates">${fIn('expected_home_date', 'Expected home', { type: 'date' })}</div>` : ''}`;
}

function programCard() {
  if (isPedigreeOnlyEdit()) return '';
  const puppy = draft.status === 'puppy';
  const co = draft.ownership_type === 'co_owned';
  const coChips = (draft.co_owner_contact_ids || []).map((id) => `<button type="button" class="chip" data-co-remove="${esc(id)}" aria-pressed="true">${esc(ctx.contactsById.get(id)?.name || 'A contact')} ${icon('x')}</button>`).join('');
  const offered = (draft.co_owner_contact_ids || []);
  return formCard('In your program', `
    ${ctx.mode === 'edit' || ctx.bringIn || (ui.more && ui.kind !== 'other') ? fChips('status', 'Status', statusChoices(editionFlags, draft.status)) : ''}
    ${ctx.mode === 'edit' && (draft.status === 'deceased' || draft.date_of_death) ? `<div class="dates">${fIn('date_of_death', 'Date of death', { type: 'date' })}</div>${draft.date_of_death ? '<span><button type="button" class="link" data-clear-date="date_of_death">Clear date of death</button></span>' : ''}` : ''}
    ${puppy ? fChips('disposition', 'Plan', dispositionChoices()) : ''}
    ${puppy && draft.disposition !== 'keeping' ? fChips('intended_registration', 'Intended registration', registrationChoices().slice(1), { toggle: true }) : ''}
    ${fChips('ownership_type', 'Ownership', ownershipChoices(editionFlags, draft.ownership_type))}
    ${draft.ownership_type === 'fostered' ? `<p class="f-note">${icon('info')}<span>A pup from a foster litter, yours to sell. It goes on this litter’s kennel, its waitlist and its website. The foster partner is the owner.</span></p>` : ''}
    ${asksWhoseFirst() ? '' : ownerFields()}
    ${co || draft.ownership_type?.startsWith('leased') || offered.length ? `<div class="f-group"><div class="group-label">Co-owners</div>${coChips ? `<div class="chips wrap">${coChips}</div>` : ''}${fSel('_coadd', '', contactChoices('', 'Add a co-owner').filter(([id]) => !offered.includes(id)), { aria: 'Add a co-owner' })}</div>` : ''}
    ${livesWithFields(co, offered)}
    ${asksWhoseFirst() ? '' : kennelFields()}`);
}

function onlineCard() {
  if (isPedigreeOnlyEdit()) return '';
  const withLitters = websiteLinkOffered() && goesWithLitters(draft, ctx.kennelsById);
  const site = websiteLinkOffered() && !withLitters;
  const wl = editionFlags.waitlist;
  const tests = wl && isWaitlistOnlineOffered() && draft.status !== 'puppy';
  const inner = `
    ${fIn('url', 'Photos link', { type: 'url', ph: 'https://', hint: 'A link to this dog’s photos: an album or a gallery page.' })}
    ${wl && String(draft.url || '').trim() ? fSwitch('photos_online', 'Photos on family pages') : ''}
    ${tests ? fChips('waitlist_tests', 'Health tests on family pages', testsShownChoices()) : ''}
    ${withLitters ? `<p class="f-note">${icon('info')}<span>On your website with the litters and pairings you show. Archive this dog to leave it off.</span></p>` : ''}
    ${site ? fSwitch('show_on_website', 'On your website') : ''}
    ${site && draft.sex === 'female' && draft.show_on_website ? fSwitch('heats_online', 'Her coming heats on your website (the month only)') : ''}`;
  return formCard('Online', inner);
}

function boughtCard() {
  if (ctx.mode !== 'new' || !canAskBought(ui.kind)) return '';
  return formCard('', `${fSwitch('_bought', 'Did you buy them?')}${ui.bought ? `${fIn('buy.from', 'From', { ph: 'The kennel or breeder' })}<div class="dates">${fIn('buy.date', 'Date bought', { type: 'date', max: todayYMD(), required: true, hint: 'A rough date is fine' })}${fIn('buy.price', 'Price', { type: 'number', hint: 'Goes in your expenses' })}</div>` : ''}`);
}

function footHtml() {
  if (ctx.mode !== 'edit' || ctx.bringIn) return '';
  const d = ctx.original;
  const him = d.sex === 'male' ? 'him' : 'her';
  let arch = '';
  if (editionFlags.manualDogArchive) {
    arch = `<button type="button" class="row" data-archive><span class="row-ic">${icon('folder')}</span><span class="row-main"><span class="row-t">${d.is_archived ? `Bring ${esc(nameOf(d))} back` : `Archive ${esc(nameOf(d))}`}</span><span class="row-s">${d.is_archived ? 'Back in your lists' : 'Hidden from lists; kept in pedigrees'}</span></span><span class="row-end">${chev}</span></button>`;
  } else if (!d.is_archived && !d.pedigree_only) {
    arch = `<button type="button" class="row" data-depart><span class="row-ic">${icon('folder')}</span><span class="row-main"><span class="row-t">Remove from program</span><span class="row-s">For good: ${esc(nameOf(d))} leaves your dogs and stays in pedigrees</span></span><span class="row-end">${chev}</span></button>`;
  }
  return `${arch ? `<section class="card big-rows danger"><div class="rows">${arch}</div></section>` : ''}
    <button type="button" class="set-link" data-delete>${icon('trash-2')}Entered by mistake? Delete ${esc(him)}</button>`;
}

function draw() {
  const isNew = ctx.mode === 'new';
  let body = '';
  if (isNew && ctx.cap) body += `<div class="stub-note">${icon('dog')}<span>${esc(`${ctx.cap.current} of ${ctx.cap.cap} dogs in your plan`)}</span></div>`;
  if (ctx.bringIn) body += `<div class="stub-note">${icon('house-plus')}<span>Choose an ownership and status to make ${esc(nameOf(ctx.original))} one of your dogs.</span></div>`;
  if (isNew) body += `<section class="card app-card">${fChips('_kind', 'Type', kindChoices(editionFlags))}${ui.kind === 'other' ? fChips('status', 'Which?', OTHER_STATUSES) : ''}${ctx.pickServiceId ? '' : `<button type="button" class="set-link" data-href="breeding-add.html?pups=1">${icon('baby')}Need to add pups?</button>`}</section>`;
  if (!isNew || ui.kind) {
    body += whoseCard() + boughtCard() + whoCard() + parentsCard();
    body += warningsHtml();
    if (!isNew || ui.more) body += papersCard() + (editionFlags.shows ? '' : titlesCard()) + programCard() + onlineCard();
    else body += `<button type="button" class="set-link more-link" data-more>${icon('plus')}More fields</button>`;
    body += kit.saveBar(ctx.bringIn ? 'Bring into use' : isNew ? 'Save dog' : 'Save');
    body += footHtml();
  }
  paint(body);
}

// --- changes that fill other fields ---------------------------------------------------------
function onChange(k, { typing } = {}) {
  if (!typing && ['_kind', 'sex', 'kennel_id'].includes(k)) askAgeSoon();
  if (k === '_kind') {
    applyKind(draft, ui.kind);
    ui.asks = {};
    dropNew();
    // Her kennel doesn't stay on somebody else's dog, nor their kennel or name on hers.
    if (draft.kennel_id && SCOPED_OWNERSHIP.has(draft.ownership_type) !== Boolean(ctx.kennelsById.get(draft.kennel_id)?.is_own_kennel)) draft.kennel_id = '';
    if (!OWNER_REQUIRED.includes(draft.ownership_type)) draft.owner_contact_id = '';
    if (SCOPED_OWNERSHIP.has(draft.ownership_type) && !draft.kennel_id) draft.kennel_id = preferredOwnKennelId() || '';
    return;
  }
  if (k === '_bought') { ui.bought = kit.state._bought === true || kit.state._bought === 'true'; return; }
  if (k === '_coadd') {
    const id = draft._coadd;
    touch(kit.state, 'co_owner_contact_ids');
    delete draft._coadd;
    if (id && !draft.co_owner_contact_ids.includes(id)) draft.co_owner_contact_ids = [...draft.co_owner_contact_ids, id];
    return;
  }
  if (typing) {
    // Answering what Save asked takes the question away.
    const asked = { 'typed.name': 'owner', 'typed.kennel': 'kennel' }[k];
    if (asked && ui.asks[asked]) { delete ui.asks[asked]; screen.querySelector(`[data-ask="${asked}"]`)?.remove(); }
    // The warnings follow the dates as she types, without redrawing the inputs.
    if (['date_of_birth', 'date_of_death'].includes(k)) redrawWarnings();
    return;
  }
  if (k === 'owner_contact_id') { delete ui.asks.owner; fillOwnersKennel(); if (draft.owner_contact_id === NEW) focusSoon('typed.name'); }
  if (k === 'kennel_id') { delete ui.asks.kennel; ui.filledKennel = ''; if (draft.kennel_id === NEW) focusSoon('typed.kennel'); }
  if (k === 'lives_with_contact_id') {
    if (!draft.lives_with_contact_id) Object.assign(draft, { lives_with_reason: '', expected_home_date: '' });
    else if (draft.ownership_type === 'owned' && !draft.lives_with_reason) draft.lives_with_reason = 'not_home_yet';
  }
  if (k === 'ownership_type') {
    Object.assign(draft, { lives_with_contact_id: '', lives_with_reason: '', expected_home_date: '' });
    ui.asks = {};
    dropNew();
    const v = draft.ownership_type;
    // Owned: her own contact as the owner, if none is chosen (or it was the foster
    // partner). Fostered: the litter's foster partner, if none is chosen (or it was her).
    const me = getMyContactId();
    const partner = ctx.littersById.get(draft.litter_id)?.foster_partner_contact_id || null;
    if (v === 'owned' && (!draft.owner_contact_id || (partner && draft.owner_contact_id === partner))) {
      draft.owner_contact_id = me && ctx.contactsById.has(me) ? me : '';
    }
    if (v === 'fostered' && partner && (!draft.owner_contact_id || draft.owner_contact_id === me)) draft.owner_contact_id = partner;
    // A dog she owns goes in one of her kennels: never an outside one.
    if (ctx.mode === 'new' && v === 'external' && ctx.kennelsById.get(draft.kennel_id)?.is_own_kennel) draft.kennel_id = '';
    if (SCOPED_OWNERSHIP.has(v) && (!draft.kennel_id || !ctx.kennelsById.get(draft.kennel_id)?.is_own_kennel)) draft.kennel_id = preferredOwnKennelId() || '';
  }
  if (k === 'litter_id') fromLitter(draft, ctx.littersById.get(draft.litter_id), ctx.dogsById, getMyContactId());
  if (k === 'status' && draft.status === 'puppy' && !draft.disposition) draft.disposition = 'undecided';
  if (k === 'status') askAgeSoon();
}
// The owner's kennel fills in, never over one she chose; another owner takes it off again.
function fillOwnersKennel() {
  if (!editionFlags.multiKennel || draft.ownership_type !== 'external') return;
  if (draft.kennel_id && draft.kennel_id !== ui.filledKennel) return;
  ui.filledKennel = kennelOfOwner(ctx.contactsById.get(draft.owner_contact_id), ctx.kennelsById);
  draft.kennel_id = ui.filledKennel;
}
// A new owner or kennel is only offered on somebody else's dog, or one leased out.
function dropNew() {
  if (draft.owner_contact_id === NEW && !OWNER_REQUIRED.includes(draft.ownership_type) && draft.ownership_type !== 'leased_out') draft.owner_contact_id = '';
  if (draft.kennel_id === NEW && SCOPED_OWNERSHIP.has(draft.ownership_type)) draft.kennel_id = '';
}
// After the redraw, the cursor in the box she just opened.
const focusSoon = (key) => setTimeout(() => screen.querySelector(`[data-fv="${key}"]`)?.focus(), 0);
function answerAsk(which, isSame) {
  const { match } = ui.asks[which] || {};
  delete ui.asks[which];
  if (match && isSame) {
    if (which === 'owner') { draft.owner_contact_id = match.id; fillOwnersKennel(); } else { draft.kennel_id = match.id; ui.filledKennel = ''; }
  } else if (match) ui.notSame[which] = which === 'owner' ? ui.typed.name : ui.typed.kennel;
  draw();
}
function redrawWarnings() {
  // Re-draw only the warnings, between Parents and the next card.
  screen.querySelectorAll('.stub-note.warn:not([data-need])').forEach((n) => n.remove());
  const html = warningsHtml();
  if (!html) return;
  const anchor = [...screen.querySelectorAll('.app-card')].find((c) => c.querySelector('.f-head h2')?.textContent === 'Parents');
  anchor?.insertAdjacentHTML('afterend', html);
}

// A young dog past her kennel's breeding age for its sex, or a breeding dog short of it: asked
// once she's done with the date (or the sex, kind or kennel), and by Save if it hasn't been.
let ageAsk = null;      // the question while it's open
let ageAnswered = '';   // what she last answered about
const askAgeSoon = () => setTimeout(() => { if (!saving) checkAge(); }, 250);
function checkAge() {
  if (ageAsk) return ageAsk;
  if (ctx.mode !== 'new') return checkStatusAge();
  const kennel = agesKennel(), today = todayYMD();
  const m = ageMismatch(draft, ui.kind, { kennel, today });
  const key = m ? [ui.kind, draft.date_of_birth, draft.sex].join('|') : '';
  if (!m || key === ageAnswered) return null;
  ageAsk = askStatusAge({
    name: draft.call_name.trim() || 'This dog', sex: draft.sex, today, adding: true,
    mismatch: { ...m, to: ui.kind === 'breeding' ? 'breeding' : 'puppy', born: draft.date_of_birth }, ...savesAge(kennel)
  }).then((yes) => {
    ageAsk = null;
    if (yes) ageAnswered = key;
    else if (yes === false) { touch(kit.state, '_kind'); ui.kind = m.to; moveToKind(draft, m.to); }
    draw();
    return yes == null ? 'open' : '';
  });
  return ageAsk;
}
// The kennel whose breeding age counts, and the setting changed from the question itself.
const agesKennel = () => ctx.kennelsById.get(draft.kennel_id === NEW ? '' : draft.kennel_id) || ctx.kennelsById.get(preferredOwnKennelId()) || null;
const savesAge = (kennel) => (kennel?.is_own_kennel ? {
  kennel,
  saveAge: async ({ male, female }) => {
    if (isReadOnly()) throw new Error(`${readOnlyWhy()}: nothing is saved`);
    ctx.kennelsById.set(kennel.id, await kennelRepo.update(kennel.id, { promote_age_male_months: male, promote_age_female_months: female }));
  }
} : {});

// On Edit (and Bring into use): the status she picked against the dog's age. Her yes is asked for
// once; a no puts back the status it had, so asking again later is right.
function checkStatusAge() {
  if (isPedigreeOnlyEdit()) return null;
  const was = ctx.bringIn ? '' : ctx.original.status;
  const kennel = agesKennel(), today = todayYMD();
  const m = statusMismatch(draft, was, { kennel, whelped: ctx.littersById.get(draft.litter_id)?.whelp_date, today });
  const key = m ? [draft.status, m.born, draft.sex].join('|') : '';
  if (!m || key === ageAnswered) return null;
  ageAsk = askStatusAge({ name: draft.call_name.trim() || 'This dog', sex: draft.sex, mismatch: m, today, ...savesAge(kennel)
  }).then((yes) => {
    ageAsk = null;
    if (yes) ageAnswered = key;
    else draft.status = was;
    draw();
  });
  return ageAsk;
}

wireForm(screen, kit, { redraw: draw, onChange, onDate: (k) => { if (k === 'date_of_birth') askAgeSoon(); } });
guardLeave(() => ui.titleAdd.trim());
screen.addEventListener('input', (e) => {
  const a = e.target.dataset?.arr;
  if (a) {
    const [list, i, f] = a.split('|');
    touch(kit.state, list);
    draft[list][Number(i)][f] = e.target.value;
  } else if (e.target.hasAttribute('data-title-input')) ui.titleAdd = e.target.value;
});
screen.addEventListener('keydown', (e) => {
  if (e.key === 'Enter' && e.target.hasAttribute?.('data-title-input')) { e.preventDefault(); addTitles(); }
});
function addTitles() {
  const abbrs = splitTitleInput(ui.titleAdd);
  if (!abbrs.length) return;
  touch(kit.state, 'titles');
  draft.titles = [...draft.titles, ...abbrs.map((abbr) => ({ abbr: abbr.slice(0, MAX_ABBR), organization: '', earned_on: '' }))];
  ui.titleAdd = '';
  draw();
  screen.querySelector('[data-title-input]')?.focus();
}

screen.addEventListener('click', async (e) => {
  const b = e.target.closest('button');
  if (!b || !screen.contains(b)) return;
  const ds = b.dataset;
  if (ds.href) location.href = ds.href;
  else if (b.hasAttribute('data-save')) save();
  else if (b.hasAttribute('data-cancel')) cancel();
  else if (b.hasAttribute('data-more')) { ui.more = true; draw(); }
  // Some browsers (Safari on iPhone above all) can't empty a date once picked.
  else if (ds.clearDate) { touch(kit.state, ds.clearDate); draft[ds.clearDate] = ''; draw(); }
  else if (b.hasAttribute('data-reg-add')) { touch(kit.state, 'additional_registrations'); draft.additional_registrations = [...draft.additional_registrations, { registry: '', registration_number: '', registered_name: '' }]; draw(); }
  else if (ds.regRemove != null) { touch(kit.state, 'additional_registrations'); draft.additional_registrations = draft.additional_registrations.filter((_, j) => j !== Number(ds.regRemove)); draw(); }
  else if (b.hasAttribute('data-title-add')) addTitles();
  else if (ds.titleRemove != null) { touch(kit.state, 'titles'); draft.titles = draft.titles.filter((_, j) => j !== Number(ds.titleRemove)); draw(); }
  else if (ds.coRemove) {
    touch(kit.state, 'co_owner_contact_ids');
    draft.co_owner_contact_ids = draft.co_owner_contact_ids.filter((id) => id !== ds.coRemove);
    if (draft.lives_with_contact_id === ds.coRemove) draft.lives_with_contact_id = '';
    draw();
  } else if (ds.askUse) answerAsk(ds.askUse, true);
  else if (ds.askNew) answerAsk(ds.askNew, false);
  else if (ds.dob) dobFix(ds.dob);
  else if (ds.parLitter) { const f = `${ds.parLitter}_id`; touch(kit.state, f); draft[f] = ctx.littersById.get(draft.litter_id)[f]; draw(); }
  else if (ds.parDog) parentFix(ds.parDog);
  else if ((b.hasAttribute('data-archive') || b.hasAttribute('data-depart') || b.hasAttribute('data-delete')) && isReadOnly()) toast(`${readOnlyWhy()}: nothing is changed`);
  else if (b.hasAttribute('data-archive')) toggleArchive();
  else if (b.hasAttribute('data-depart')) departDog();
  else if (b.hasAttribute('data-delete')) doDelete();
});

async function dobFix(how) {
  const litter = ctx.littersById.get(draft.litter_id);
  if (!litter) return;
  touch(kit.state, how === 'none' ? 'litter_id' : 'date_of_birth');
  if (how === 'dog') draft.date_of_birth = litter.whelp_date;
  else if (how === 'none') draft.litter_id = '';
  else {
    try { ctx.littersById.set(litter.id, await litterRepo.update(litter.id, { whelp_date: draft.date_of_birth })); } catch (err) { showError(err.message || String(err)); return; }
    toast('Litter’s whelp date changed');
  }
  draw();
}
async function parentFix(role) {
  const litter = ctx.littersById.get(draft.litter_id);
  const f = `${role}_id`;
  if (!litter) return;
  try {
    // Every pup still on the old parent follows (this dog too, once saved).
    await moveLitterPups(litter.id, role, litter[f], draft[f]);
    ctx.littersById.set(litter.id, await litterRepo.update(litter.id, { [f]: draft[f] }));
  } catch (err) { showError(err.message || String(err)); return; }
  toast(`Litter’s ${role} changed`);
  draw();
}

// --- save ---------------------------------------------------------------------------------
let saving = false;
async function save() {
  if (saving) return; // a double tap never saves twice
  saving = true;
  try { await doSave(); } finally { saving = false; }
}

const hubOf = (id) => `dog.html?id=${enc(id)}`;
function cancel() {
  if (ctx.mode === 'new') shellBack('dogs.html');
  else shellBack(hubOf(ctx.original.id));
}

// Every answer Save still needs, by its box.
function stillNeeds() {
  const today = todayYMD();
  const out = [...dogProblems(draft, { today, bringIn: ctx.bringIn, pedigreeOnly: isPedigreeOnlyEdit() }), ...(isPedigreeOnlyEdit() ? [] : ownerProblems(draft, ui.typed))];
  // More than one kennel of hers and none chosen.
  if ((ctx.mode === 'new' || ctx.bringIn) && SCOPED_OWNERSHIP.has(draft.ownership_type) && !draft.kennel_id && editionFlags.multiKennel && !preferredOwnKennelId()) out.push(['kennel_id', 'Choose which of your kennels this dog is in']);
  if (ctx.mode === 'new' && ui.bought && canAskBought(ui.kind)) {
    if (!ui.buy.date) out.push(['buy.date', 'Add the date you bought them']);
    else if (ui.buy.date > today) out.push(['buy.date', 'That date hasn’t come yet']);
    if (String(ui.buy.price).trim() !== '' && !(Number(ui.buy.price) >= 0)) out.push(['buy.price', 'A price is a number, like 2500']);
  }
  return out;
}

async function doSave() {
  clearError();
  // The Demo and the tour show the form; nothing is saved.
  if (isReadOnly()) { toast(`${readOnlyWhy()}: nothing is saved`); return; }
  // A person or kennel that looks like one she has, asked beside the field.
  ui.asks = isPedigreeOnlyEdit() ? {} : ownerQuestions(draft, { typed: ui.typed, contacts: ctx.contacts, kennels: ctx.kennels, notSame: ui.notSame });
  if (stillNeeds().some(([k]) => ['kennel_id', 'ownership_type'].includes(k) || (k === 'status' && ui.kind !== 'other'))) ui.more = true;
  if (kit.missing(stillNeeds)) return;
  if (ui.asks.owner || ui.asks.kennel) {
    draw();
    screen.querySelector('[data-ask]')?.scrollIntoView({ block: 'center' });
    return;
  }
  // Closed without an answer on Add dog: the question still stands, so nothing is saved yet.
  if ((await checkAge()) === 'open') return;
  // A no while bringing a dog into use leaves the status to pick.
  if (kit.missing(stillNeeds)) return;
  const { _kind, _coadd, _bought, ...rest } = draft; // eslint-disable-line no-unused-vars
  const candidate = candidateFrom(rest, { original: ctx.original, pedigreeOnlyEdit: isPedigreeOnlyEdit() });
  // Bought: the day goes on their history and the price in her expenses, so it's hers to
  // give, never filled in with today.
  const bought = ctx.mode === 'new' && ui.bought && canAskBought(ui.kind)
    ? { name: nameOf(candidate) || 'them', date: ui.buy.date, source: ui.buy.from, price: ui.buy.price } : null;

  // status_date: stamped when the status changes. A new dog has none: the day she typed it in isn't since when.
  const statusChanged = Boolean(ctx.original) && ctx.original.status !== candidate.status;
  candidate.status_date = statusChanged ? todayYMD() : (ctx.original?.status_date || '');

  // A date of death suggests Deceased, never forces it.
  if (candidate.date_of_death && candidate.status !== 'deceased'
    && await ask({ title: 'A date of death is set. Mark the dog Deceased too?', ok: 'Mark Deceased', no: 'Keep the status' })) {
    candidate.status = 'deceased';
    candidate.status_date = todayYMD();
  }
  // Leaving Deceased asks first.
  if (ctx.original && ctx.original.status === 'deceased' && candidate.status !== 'deceased'
    && !(await ask({ title: 'Change the status from Deceased?', text: `${nameOf(ctx.original)} is marked Deceased.`, ok: 'Change it' }))) return;

  try {
    if (ctx.mode === 'new') {
      // Her kennel's planned tests for the breed, copied once (Test Planning Addendum §4).
      const seedKennel = seedTestsKennel(candidate, ctx.kennels);
      if (seedKennel) candidate.planned_tests = kennelRepo.testsForBreed(seedKennel, candidate.breed);
      if (SCOPED_OWNERSHIP.has(candidate.ownership_type) && !candidate.kennel_id) candidate.kennel_id = await resolveKennelIdForWrite();
      const saved = await saveDogWithOwner(candidate, ui.typed);
      if (ctx.pickServiceId) await studServiceRepo.update(ctx.pickServiceId, { pick_status: 'claimed' });
      if (bought) {
        const { saveAcquisitions } = await import('../data/guidedDogs.js');
        await saveAcquisitions([{ ...bought, dogId: saved.id }]);
      }
      settleForms();
      toastNext(`${nameOf(saved)} added`);
      location.replace(hubOf(saved.id));
      return;
    }
    if (ctx.bringIn) {
      candidate.pedigree_only = false;
      if (SCOPED_OWNERSHIP.has(candidate.ownership_type) && !candidate.kennel_id) candidate.kennel_id = await resolveKennelIdForWrite();
    }
    const prev = ctx.original;
    const becameKeeper = prev.disposition !== 'keeping' && candidate.disposition === 'keeping';
    const becameDeceased = prev.status !== 'deceased' && candidate.status === 'deceased';
    // Joining the breeding program: ask about her website, never tick it for her.
    if (websiteLinkOffered() && prev.status !== 'active_breeding' && candidate.status === 'active_breeding' && !candidate.show_on_website && SCOPED_OWNERSHIP.has(candidate.ownership_type)
      && await ask({ title: `Show ${candidate.call_name || 'this dog'} on your website?`, text: 'Your website gets a page for this dog at your next Update website.', ok: 'Show on website', no: 'Not now' })) {
      candidate.show_on_website = true;
    }
    let saved = await saveDogWithOwner(candidate, ui.typed, prev.id);
    settleForms();
    if (saved.status === 'puppy' && saved.intended_registration && saved.intended_registration !== (prev.intended_registration || null)) await promptSaleRegistration(saved);
    if (becameKeeper) {
      const { offerKeeperTests } = await import('../assets/keeperTests.js');
      await offerKeeperTests(saved);
    }
    if (becameDeceased) {
      await promptDeceasedFollowUps(saved, { wasPuppy: prev.status === 'puppy' });
      saved = await dogRepo.getById(saved.id);
      // Lite's departure leaves the dog's pages, as Remove from program does.
      if (saved.is_archived && !editionFlags.manualDogArchive) { location.replace('dogs.html'); return; }
    }
    toastNext(ctx.bringIn ? `${nameOf(saved)} is one of your dogs` : 'Saved');
    shellBack(hubOf(saved.id));
  } catch (e) {
    // Lite's cap: the upgrade note, not a raw error.
    if (e instanceof CapExceededError) {
      errorBox.hidden = false;
      renderUpgradeNudge(errorBox, e, ctx.mode === 'new' ? 'create' : 'mature');
      errorBox.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    } else showError(e.message || String(e));
  }
}

// The dog was just marked Deceased: what it leaves open (nudges.deceasedDogNudges, the list
// Home shows as the backstop), each with its action; Done closes. (The old page's prompt.)
async function promptDeceasedFollowUps(dog, { wasPuppy = false } = {}) {
  const [{ deceasedDogNudges }, pairings, sales, dogs] = await Promise.all([
    import('../data/nudges.js'), pairingRepo.getAll(), saleRepo.getByDog(dog.id), dogRepo.getAll({ includeArchived: true })
  ]);
  const items = deceasedDogNudges([dog], { pairings, sales, dogsById: new Map(dogs.map((d) => [d.id, d])), wasPuppy });
  if (!items.length) return false;
  let acted = false;
  await new Promise((resolve) => {
    const host = document.getElementById('app') || document.body;
    const box = document.createElement('div');
    box.innerHTML = `<div class="ask-back"><div class="ask" role="dialog" aria-modal="true" aria-labelledby="df-t"><h2 id="df-t">${esc(nameOf(dog))} is marked Deceased</h2><p>Tidy up what no longer applies, or leave any of it for later.</p>
      <div class="rows">${items.map((n, i) => `<div class="row" style="cursor:default"><span class="row-main"><span class="row-t">${esc(n.title)}</span>${n.detail ? `<span class="row-s">${esc(n.detail)}</span>` : ''}<span class="chips wrap" data-item="${i}" style="margin-top:6px">${n.actions.map((a, j) => `<button type="button" class="chip" data-action="${j}">${esc(a.label)}</button>`).join('')}</span></span></div>`).join('')}</div>
      <p data-df-error hidden></p><div class="actions-2"><span></span><button type="button" class="primary-btn" data-df-done>Done</button></div></div></div>`;
    host.appendChild(box);
    const close = () => { box.remove(); resolve(); };
    box.querySelector('[data-df-done]').addEventListener('click', close);
    box.querySelectorAll('[data-item]').forEach((holder) => {
      const item = items[Number(holder.dataset.item)];
      holder.querySelectorAll('[data-action]').forEach((btn) => btn.addEventListener('click', async () => {
        try {
          const action = item.actions[Number(btn.dataset.action)];
          if (action.confirm && !(await confirmModal(action.ask))) return;
          await action.run();
          acted = true;
          holder.innerHTML = '<span class="row-s">Done</span>';
        } catch (err) {
          const p = box.querySelector('[data-df-error]');
          p.hidden = false;
          p.textContent = err.message || String(err);
        }
      }));
    });
  });
  return acted;
}

// A puppy's intended registration changed while it has an open sale: offer to change the
// sale's registration to match, and its price with it (salePrompts.askRegistrationPrice).
async function promptSaleRegistration(dog) {
  const reg = dog.intended_registration;
  const sales = (await saleRepo.getByDog(dog.id)).filter((x) => saleRepo.isOpenSale(x) && x.registration_type !== reg);
  if (!sales.length) return;
  const litter = dog.litter_id ? await litterRepo.getById(dog.litter_id) : null;
  const label = (r) => (r ? descriptor(REGISTRATION_TYPE, r).label : 'no registration');
  for (const sale of sales) {
    const buyer = sale.buyer_contact_id ? await contactRepo.getById(sale.buyer_contact_id) : null;
    const ok = await ask({
      title: `Change ${buyer?.name ? `${buyer.name}’s` : 'the'} sale to ${label(reg)} too?`,
      text: `${nameOf(dog)} has an open sale${buyer?.name ? ` to ${buyer.name}` : ''} with ${label(sale.registration_type)} registration${sale.price != null && sale.price !== '' ? ` at ${fmtMoney(sale.price)}` : ''}.`,
      ok: 'Change the sale', no: 'Leave the sale'
    });
    if (!ok) continue;
    try {
      const change = litter ? priceForRegistrationChange(dog, litter, sale.price, sale.registration_type, reg) : null;
      const price = await askRegistrationPrice(change, sale.registration_type, reg);
      const deposit = litter ? depositForRegistrationChange(dog, litter, sale, sale.registration_type, reg) : null;
      await saleRepo.update(sale.id, { registration_type: reg, ...(price != null ? { price } : {}), ...(deposit != null ? { deposit_amount: deposit } : {}) });
    } catch (e) {
      toast(`The sale wasn’t changed: ${e.message || e} Change it on the sale.`);
    }
  }
}

// --- archive, remove, delete --------------------------------------------------------------
async function toggleArchive() {
  const d = ctx.original;
  const back = d.is_archived;
  const him = d.sex === 'male' ? 'him' : 'her';
  if (!back && !(await ask({ title: `Archive ${nameOf(d)}?`, text: [`${d.sex === 'male' ? 'He' : 'She'} drops out of your lists. ${d.sex === 'male' ? 'He' : 'She'} stays in pedigrees, litters and sales, and ${d.sex === 'male' ? 'his' : 'her'} costs still count in your reports.`, `You can bring ${him} back any time.`], ok: 'Archive' }))) return;
  try { ctx.original = back ? await dogRepo.unarchive(d.id) : await dogRepo.archive(d.id); } catch (e) { showError(e.message || String(e)); return; }
  settleForms();
  toastNext(back ? `${nameOf(d)} is back` : `${nameOf(d)} archived`);
  location.replace(back ? hubOf(d.id) : 'dogs.html');
}

// Lite's one way out (cap spec §5): permanent, so it asks plainly first.
async function departDog() {
  const d = ctx.original;
  const him = d.sex === 'male' ? 'him' : 'her';
  const ok = await ask({ title: `Remove ${nameOf(d)} from your program?`, text: `${nameOf(d)} leaves your dogs for good: you won’t be able to edit ${him} or bring ${him} back. ${d.sex === 'male' ? 'He' : 'She'} stays in your dogs’ pedigrees.`, ok: 'Remove for good' });
  if (!ok) return;
  try { await dogRepo.archive(d.id); } catch (e) { showError(e.message || String(e)); return; }
  settleForms();
  toastNext(`${nameOf(d)} removed`);
  location.replace('dogs.html');
}

async function doDelete() {
  const d = ctx.original;
  const blockers = await dogRepo.getDeleteBlockers(d.id);
  if (blockers.length) {
    const alt = editionFlags.manualDogArchive ? 'Archive it instead: everything stays.' : 'Remove it from your program instead: its history stays.';
    // All a mistake or a test: the Delete wizard takes it with its linked records.
    if (await ask({ title: `${nameOf(d)} can’t be deleted alone`, text: [`It’s still in use: ${blockerList(blockers)}.`, alt, 'All a mistake or a test? Delete it with its linked records.'], ok: 'Delete with linked records…', no: 'Keep it' })) {
      const { openLinkedDelete } = await import('../assets/linkedDeleteUI.js');
      openLinkedDelete('dogs', d.id, { onDone: () => { settleForms(); location.replace('dogs.html'); } });
    }
    return;
  }
  if (!(await ask({ title: `Delete ${nameOf(d)}?`, text: 'This can’t be undone.', ok: 'Delete' }))) return;
  try {
    await dogRepo.hardDelete(d.id);
  } catch (e) {
    showError(e instanceof ReferenceBlockedError ? e.message : (e.message || String(e)));
    return;
  }
  settleForms();
  toastNext(`${nameOf(d)} deleted`);
  location.replace('dogs.html');
}

// --- start --------------------------------------------------------------------------------
async function main() {
  await loadRefs();
  const id = param('id');
  if (param('new') || !id) {
    ctx.mode = 'new';
    draft = blankDog();
    // ?pick=<stud service>: the pick puppy from our stud's outside breeding, prefilled.
    const pick = param('pick') ? await studServiceRepo.getById(param('pick')) : null;
    if (pick) {
      ctx.pickServiceId = pick.id;
      Object.assign(draft, pickPupDefaults(pick, ctx.dogsById.get(pick.our_dog_id)));
      ui.kind = kindOf(draft);
      ui.more = true;
    }
    ctx.cap = await dogCapStatus();
    Object.assign(screen.dataset, { shellTitle: 'Add dog' });
  } else {
    const dog = await dogRepo.getById(id);
    if (!dog) { showError('That dog isn’t in your records. It may have been deleted.'); return; }
    ctx.original = dog;
    ctx.bringIn = Boolean(param('bringin')) && dog.pedigree_only && !dog.is_archived;
    draft = draftFrom(dog, { bringIn: ctx.bringIn });
    // A kennel that's its owner's follows the next owner she picks.
    if (draft.kennel_id && draft.kennel_id === kennelOfOwner(ctx.contactsById.get(draft.owner_contact_id), ctx.kennelsById)) ui.filledKennel = draft.kennel_id;
    Object.assign(screen.dataset, { shellTitle: ctx.bringIn ? 'Bring into use' : 'Edit', shellSub: nameOf(dog) });
    try { ctx.titleEvents = (await eventRepo.getForSubject('dog', dog.id)).filter((e) => e.event_type === 'title_earned' && !e.is_archived); } catch { /* none shown */ }
    if (dog.litter_id) ctx.mates = (await dogRepo.getByLitter(dog.litter_id)).filter((x) => !x.is_archived);
  }
  redrawAppbar();
  draw();
}

main().catch((e) => showError(e.message || String(e)));
