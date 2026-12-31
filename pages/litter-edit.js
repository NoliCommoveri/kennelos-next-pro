// litter-edit.js — Edit litter in the forest look (UI Redesign plan Phase 4, batch B, §5.9; the
// prototype's S.litteredit; what it saves is data/litterHub.js):
//   - litter-edit.html?id=: Parents (with the pairing it came from), Whelping or Expected,
//     Counts (typed only while Births holds no records), Papers with the photos link, On your
//     website, the foster arrangement, Nickname, Notes and the feeding schedule, then Move to
//     kennel…, Archive, and "Entered by mistake? Delete it" (§5.7 item 28). The stage is
//     changed on the hub, prices in Pricing.
//   - ?new=1&pairing=[&whelp=]: the same form for a pairing's litter, filled from it (Home's
//     nudges and the Pairing page send her here). Add breeding is the way in for the rest.
// A parent not in KennelOS yet is added in place (assets/newParentForm.js) and saved with it.
// Warnings never stop a save. What it does after one: the pups on an old sire or dam are
// offered the new one, foster pups follow the arrangement (data/fosteredPups.js), the
// breeding date goes to the pairing, and the repo carries the rest there (litterPairing.js).
import { litterRepo } from '../data/litterRepo.js';
import { pairingRepo } from '../data/pairingRepo.js';
import { dogRepo, dogName } from '../data/dogRepo.js';
import { contactRepo } from '../data/contactRepo.js';
import { kennelRepo } from '../data/kennelRepo.js';
import { editionFlags } from '../data/editionConfig.js';
import { resolveKennelIdForWrite, dogInScope } from '../data/kennelScope.js';
import { isReadOnly, readOnlyWhy } from '../data/demoMode.js';
import { websiteLinkOffered } from '../data/kennelportApi.js';
import { litterMarked } from '../data/siteExport.js';
import { litterPupsOnParent, moveLitterPups } from '../data/pedigreeEdit.js';
import { CapExceededError, blockerList } from '../data/repoBase.js';
import { todayYMD, addDaysToYMD } from '../data/dateUtils.js';
import { DUE_DAYS, sameParent } from '../data/litterPairing.js';
import { LITTER_STATUS, LITTER_DELIVERY_TYPE, FOSTER_COMP_MODEL } from '../data/vocab.js';
import { followsWhelp, moveBirthDates } from '../data/litterPups.js';
import * as H from '../data/litterHub.js';
import { saveWithParents, withNew } from '../data/newParent.js';
import { esc, param } from '../assets/ui.js';
import { icon } from '../assets/icon.js';
import { formKit, wireForm, settleForms } from '../assets/forestForm.js';
import { repaint } from '../assets/forestPaint.js';
import { row, shortDate } from '../assets/forestRows.js';
import { toast, toastNext } from '../assets/forestToast.js';
import { ask } from '../assets/forestAsk.js';
import { newParentForm } from '../assets/newParentForm.js';
import { renderUpgradeNudge } from '../assets/upgradeNudge.js';
import { redrawAppbar, shellBack } from '../nav.js';

const screen = document.getElementById('screen');
const errorBox = document.getElementById('page-error');
const enc = encodeURIComponent;
const FROM_LITTER = { fromLitter: true }; // her due date was just saved: nothing carries back
const ELIGIBLE = ['active_breeding', 'external_reference'];

function showError(msg) {
  errorBox.hidden = false;
  errorBox.innerHTML = `<div class="stub-note warn">${icon('circle-alert')}<span>${esc(msg)}</span></div>`;
}
const paint = (html) => repaint(screen, html);

const ctx = { original: null, dogs: [], dogsById: new Map(), pairings: [], pairingsById: new Map(), contacts: [], kennels: [], births: 0, wide: false };
const ui = { selOpen: null };
let draft = null, kit = null, np = null; // np: + New dam, + New sire
const nameOf = (id) => (ctx.dogsById.has(id) ? dogName(ctx.dogsById.get(id)) : '');
const pairingOf = () => ctx.pairingsById.get(draft?.pairing_id) || null;
const goBack = () => shellBack(ctx.original ? `litter.html?id=${enc(ctx.original.id)}` : 'breeding.html');
const ownKennels = () => ctx.kennels.filter((k) => k.is_own_kennel && !k.is_archived).sort((a, b) => String(a.kennel_name || '').localeCompare(String(b.kennel_name || '')));
const kennelName = (id) => ctx.kennels.find((k) => k.id === id)?.kennel_name || 'that kennel';

// Her kennel's breeding dogs of the sex, the one picked always among them; the switch below
// brings in the rest of her kennels and the archived ones.
function dogOpts(sex, current, none) {
  const list = ctx.dogs.filter((d) => d.id === current || (ELIGIBLE.includes(d.status) && !d.pedigree_only && (d.sex === sex || d.sex === 'unknown') && (ctx.wide || (!d.is_archived && dogInScope(d)))));
  return [['', none], ...list.sort((a, b) => dogName(a).localeCompare(dogName(b))).map((d) => [d.id, `${dogName(d)}${d.is_archived ? ' (archived)' : ''}`])];
}
function pairingOpts() {
  const label = (p) => `${nameOf(p.dam_id) || 'Unknown'} × ${nameOf(p.sire_id) || 'Unknown'}${H.bredOn(p) ? ` · ${shortDate(H.bredOn(p))} ${H.bredOn(p).slice(0, 4)}` : ''}`;
  return [['', 'None on record'], ...ctx.pairings.filter((p) => p.id === draft.pairing_id || ctx.wide || !p.is_archived)
    .sort((a, b) => String(H.bredOn(b)).localeCompare(String(H.bredOn(a)))).map((p) => [p.id, label(p)])];
}
const shown = () => ({ counts: !ctx.births, foster: editionFlags.fosterArrangement, feeding: editionFlags.feedingSchedule, website: websiteLinkOffered() });

function fosterCard() {
  const on = draft.foster_direction;
  const inn = on === 'foster_in';
  return `<section class="card app-card"><div class="form-stack">${kit.fChips('foster_direction', 'Foster arrangement', [['', 'None'], ['foster_in', 'Foster in'], ['foster_out', 'Foster out']])}
    ${on ? `<p class="f-hint">${inn ? 'An outside dam’s litter you raise and sell. Its pups are Fostered: yours to sell, the owner’s to own.' : 'Your dam’s litter, raised by someone else. Its pups stay yours.'}</p>
      ${kit.fSel('foster_partner_contact_id', inn ? 'Owner (the dam belongs to)' : 'Caretaker (raising the pups)', [['', 'Pick them'], ...ctx.contacts.filter((c) => !c.is_archived || c.id === draft.foster_partner_contact_id).map((c) => [c.id, c.name]), ['__new', '+ Add a person']])}
      ${draft.foster_partner_contact_id === '__new' ? kit.fIn('newPartner', 'Their name') : ''}
      ${kit.fChips('foster_comp_model', 'How you split the money', [...FOSTER_COMP_MODEL.map((m) => [m.value, m.value === 'flat_per_pup' ? 'A fee per pup' : 'A share of sales']), ['', 'Not settled']])}
      ${draft.foster_comp_model === 'income_split' ? `<div class="dates">${kit.fIn('foster_our_share_pct', 'Your share (%)', { type: 'number', ph: '60' })}</div>${kit.fChips('foster_split_basis', 'A share of', [['gross', 'All puppy income'], ['net', 'What’s left after expenses']], { toggle: true })}`
        : draft.foster_comp_model === 'flat_per_pup' ? `<div class="dates">${kit.fIn('foster_flat_fee_per_pup', 'Fee per pup ($)', { type: 'number', ph: '500' })}</div>` : ''}
      ${kit.fText('foster_split_notes', 'Terms in your words')}` : ''}</div></section>`;
}

function draw() {
  const l = ctx.original;
  const born = H.isBorn(draft);
  const s = shown();
  const p = pairingOf();
  const warn = H.litterWarnings(draft, { dogsById: ctx.dogsById, pairing: l ? p : null, nameOf, today: todayYMD(), foster: s.foster });
  const own = ownKennels();
  const others = l && editionFlags.multiKennel ? own.filter((k) => k.id !== l.kennel_id) : [];
  const askKennel = !l && editionFlags.multiKennel && own.length > 1;
  paint(`${l ? '' : kit.formCard('', kit.fChips('status', 'Where it is', LITTER_STATUS.map((x) => [x.value, x.label])))}
    ${kit.formCard('Parents', `${kit.fSel('dam_id', 'Dam', [...dogOpts('female', draft.dam_id, 'Pick her'), np.option('dam')], { required: true })}${np.box('dam')}${kit.fSel('sire_id', 'Sire', [...dogOpts('male', draft.sire_id, 'Pick him'), np.option('sire')], { required: true })}${np.box('sire')}${kit.fSel('pairing_id', 'The pairing it came from', pairingOpts())}
      ${p ? '<p class="f-hint">Its pairing changes with it.</p>' : ''}<button type="button" class="set-link" data-wide aria-pressed="${ctx.wide}">${icon('folder')}${ctx.wide ? 'Only this kennel’s active dogs' : 'Show archived and all my kennels'}</button>`)}
    ${born ? kit.formCard('Whelping', `<div class="dates">${kit.fIn('whelp_date', 'Whelp date', { type: 'date' })}${kit.fIn('estimated_ready_date', 'Ready to go home', { type: 'date' })}</div>
        ${kit.fChips('delivery_type', 'Delivery', LITTER_DELIVERY_TYPE.map((x) => [x.value, x.label]), { toggle: true })}
        ${s.counts ? `<div class="dates">${kit.fIn('puppies_born_total', 'Born in all', { type: 'number' })}${kit.fIn('puppies_born_alive', 'Alive', { type: 'number' })}${kit.fIn('puppies_born_deceased', 'Deceased', { type: 'number' })}${kit.fIn('puppies_born_abnormalities', 'With abnormalities', { type: 'number' })}</div>` : '<p class="f-hint">Counts come from Births.</p>'}`)
      : kit.formCard('Expected', `<div class="dates">${p ? kit.fIn('bred', 'Breeding date', { type: 'date' }) : ''}${kit.fIn('whelp_date', 'Due', { type: 'date' })}</div>`)}
    ${kit.formCard('Papers', `${kit.fIn('litter_registration_number', 'Litter registration', { ph: 'Not registered yet' })}${kit.fIn('photos_url', 'Photos link', { type: 'url', ph: 'https://…' })}<small class="f-hint">An album of the whole litter${editionFlags.waitlist ? '. Families see it on the litter’s card' : ''}.</small>`)}
    ${s.website ? `<section class="card app-card">${kit.fChips('show_on_website', 'On your website', [['true', 'Yes'], ['false', 'No']])}</section>` : ''}
    ${s.foster ? fosterCard() : ''}
    ${askKennel ? `<section class="card app-card">${kit.fChips('kennel', 'Which kennel is this litter for?', own.map((k) => [k.id, k.kennel_name]))}<p class="f-hint">Its puppies go on that kennel’s waitlist and website.</p></section>` : ''}
    ${kit.formCard('', `${kit.fIn('nickname', 'Nickname', { ph: 'Optional, like “Snow litter”', attrs: 'maxlength="80"' })}${kit.fText('notes', 'Notes')}${s.feeding ? kit.fText('feeding_schedule_override', 'Feeding schedule for this litter', 'Blank uses the breed’s schedule') : ''}`)}
    ${warn.length ? `<div class="stub-note warn">${icon('triangle-alert')}<span>${warn.map(esc).join('<br>')}</span></div>` : ''}
    ${kit.saveBar(l ? 'Save' : 'Save litter')}
    ${others.length ? `<section class="card"><div class="rows">${row({ icon: 'move', title: 'Move to kennel…', sub: `The litter, its pups, their sales, contracts and documents, and its pairing go to ${others.length === 1 ? others[0].kennel_name : 'the kennel you pick'}`, attr: 'data-move' })}</div></section>` : ''}
    ${l && editionFlags.manualDogArchive ? `<section class="card big-rows danger"><div class="rows">${row({ icon: 'folder', tone: l.is_archived ? 'gray' : 'red', title: l.is_archived ? 'Bring back' : `Archive ${H.litterName(l, nameOf)}`, sub: l.is_archived ? 'Back in Breedings' : 'Hidden from Litters; its puppies, sales and money still count', attr: 'data-archive' })}</div></section>` : ''}
    ${l ? `<button type="button" class="set-link" data-delete>${icon('trash-2')}Entered by mistake? Delete it</button>` : ''}`);
}

// --- saving ---------------------------------------------------------------------------------
let saving = false;
async function save() {
  if (saving) return;
  if (isReadOnly()) { toast(`${readOnlyWhy()}: nothing is saved`); return; }
  if (kit.missing(() => [['dam_id', 'Pick the dam'], ['sire_id', 'Pick the sire']].filter(([k]) => !draft[k]).concat(sameParent(draft.dam_id, draft.sire_id) ? [['sire_id', 'The dam and the sire must be different dogs']] : [], np.problems()))) return;
  if (np.asks()) return;
  saving = true;
  errorBox.hidden = true;
  try { await doSave(); } catch (e) {
    if (e instanceof CapExceededError) { errorBox.hidden = false; renderUpgradeNudge(errorBox, e); errorBox.scrollIntoView({ block: 'nearest' }); } else toast(e.message || String(e));
  } finally { saving = false; }
}
async function doSave() {
  if (draft.foster_partner_contact_id === '__new') {
    const name = String(draft.newPartner || '').trim();
    if (name) { const c = await contactRepo.create({ name, contact_type: [] }); ctx.contacts.push(c); draft.foster_partner_contact_id = c.id; } else draft.foster_partner_contact_id = '';
  }
  const before = ctx.original;
  const data = H.candidateFrom(draft, before, { shown: shown() });
  if (before) data.status = before.status;
  else if (shown().website === false) delete data.show_on_website;
  const pairing = pairingOf();
  const { result: saved, names } = await saveWithParents(np.parents(), async (ids, made) => {
    const row = { ...data, ...(ids.dam ? { dam_id: ids.dam } : {}), ...(ids.sire ? { sire_id: ids.sire } : {}) };
    Object.values(made).forEach((d) => ctx.dogsById.set(d.id, d));
    if (before) return litterRepo.update(before.id, row);
    row.kennel_id = draft.kennel || await resolveKennelIdForWrite({ inheritFrom: [ctx.dogsById.get(row.dam_id), ctx.dogsById.get(row.sire_id)] });
    return litterRepo.create(row);
  }, { inheritFrom: [before, ctx.dogsById.get(draft.dam_id), ctx.dogsById.get(draft.sire_id)].filter(Boolean) });
  // The breeding date is the pairing's own.
  if (pairing && draft.bred && !H.isBorn(saved) && draft.bred !== H.bredOn(pairing)) await pairingRepo.update(pairing.id, { planned_date: draft.bred }, FROM_LITTER);
  if (before) {
    if (H.isBorn(saved) && saved.whelp_date && saved.whelp_date !== before.whelp_date && saved.whelp_date <= todayYMD()) {
      // Pups with no birth date, or the litter's old one, are offered the new one.
      const pups = followsWhelp((await dogRepo.getByLitter(saved.id)).filter((d) => !d.is_archived), before.whelp_date, saved.whelp_date);
      if (pups.length && await ask({ title: 'Change the pups’ birth date too?', text: `${pups.map((d) => dogName(d)).join(', ')}: born ${shortDate(saved.whelp_date)}, like the litter.`, ok: 'Change it', no: 'Leave them' })) await moveBirthDates(pups, saved.whelp_date);
    }
    await movePups(before, saved);
    if (editionFlags.fosterArrangement && (before.foster_direction === 'foster_in' || saved.foster_direction === 'foster_in')) {
      await (await import('../data/fosteredPups.js')).syncLitterPups(before, saved);
    }
  }
  settleForms();
  toastNext(withNew(before ? 'Saved' : 'Litter added', names));
  if (before) goBack(); else location.replace(`litter.html?id=${enc(saved.id)}`);
}
// A litter's sire or dam corrected: the pups still on the old one are offered the new one.
async function movePups(before, after) {
  for (const role of ['sire', 'dam']) {
    const f = `${role}_id`;
    if (!before[f] || !after[f] || before[f] === after[f]) continue;
    const pups = await litterPupsOnParent(after.id, role, before[f]);
    if (!pups.length) continue;
    const them = pups.length === 1 ? 'it' : 'them';
    if (await ask({
      title: `Change the pups’ ${role} too?`,
      text: `${pups.length === 1 ? 'One pup still has' : `${pups.length} pups still have`} ${nameOf(before[f]) || 'the old dog'} as ${role}: ${pups.map((d) => dogName(d) || 'a pup').join(', ')}. Change ${them} to ${nameOf(after[f]) || 'the new one'}, so their pedigrees match the litter?`,
      ok: `Change ${them}`, no: 'Leave them'
    })) await moveLitterPups(after.id, role, before[f], after[f]);
  }
}

// --- move, archive, delete --------------------------------------------------------------------
async function move() {
  const { moveLitterToKennel } = await import('../assets/litterMoveUI.js');
  const l = ctx.original;
  const moved = await moveLitterToKennel({ litter: l, others: ownKennels().filter((k) => k.id !== l.kennel_id), kennelName, pairing: ctx.pairingsById.get(l.pairing_id) || null });
  if (!moved) return;
  settleForms();
  toastNext('Litter moved');
  location.replace(`litter.html?id=${enc(l.id)}`);
}
async function archive() {
  const l = ctx.original, name = H.litterName(l, nameOf);
  if (!l.is_archived && !(await ask({ title: `Archive ${name}?`, text: 'It leaves your lists. Its puppies, sales and money still count, and you can bring it back any time.', ok: 'Archive' }))) return;
  if (l.is_archived) await litterRepo.unarchive(l.id); else await litterRepo.archive(l.id);
  settleForms();
  toastNext(l.is_archived ? `${name} is back` : `${name} archived`);
  location.replace(l.is_archived ? `litter.html?id=${enc(l.id)}` : 'breeding.html');
}
async function del() {
  const l = ctx.original, name = H.litterName(l, nameOf);
  const blockers = await litterRepo.getDeleteBlockers(l.id);
  if (blockers.length) {
    if (await ask({ title: `${name} can’t be deleted alone`, text: [`It’s still in use: ${blockerList(blockers)}.`, ...(editionFlags.manualDogArchive ? ['Archive it instead: everything stays.'] : []), 'All a mistake or a test? Delete it with its linked records.'], ok: 'Delete with linked records…', no: 'Keep it' })) {
      const { openLinkedDelete } = await import('../assets/linkedDeleteUI.js');
      openLinkedDelete('litters', l.id, { onDone: () => { settleForms(); location.replace('breeding.html'); } });
    }
    return;
  }
  if (!(await ask({ title: `Delete ${name}?`, text: 'This can’t be undone.', ok: 'Delete' }))) return;
  await litterRepo.hardDelete(l.id);
  settleForms();
  toastNext(`${name} deleted`);
  location.replace('breeding.html');
}

// --- wiring -----------------------------------------------------------------------------------
let lastWhelp = '';
function changed(k) {
  np.changed(k);
  if (k === 'pairing_id') {
    // A pairing picked fills only the parents still empty.
    const p = pairingOf();
    if (p) { draft.dam_id ||= p.dam_id || ''; draft.sire_id ||= p.sire_id || ''; }
    draft.bred = H.bredOn(p);
  }
  if (k === 'whelp_date') {
    // The ready date follows while it was the 56-day one.
    draft.estimated_ready_date = H.readyFollows({ whelp_date: lastWhelp, estimated_ready_date: draft.estimated_ready_date }, draft.whelp_date);
    lastWhelp = draft.whelp_date;
  }
  if (k === 'bred' && draft.bred) {
    const was = H.bredOn(pairingOf());
    if (!draft.whelp_date || (was && draft.whelp_date === addDaysToYMD(was, DUE_DAYS))) { draft.whelp_date = addDaysToYMD(draft.bred, DUE_DAYS); changed('whelp_date'); }
  }
}
function wire() {
  wireForm(screen, kit, {
    redraw: () => { if (!saving) draw(); },
    onChange: (k, { typing } = {}) => { if (!typing) changed(k); },
    onDate: changed,
    onLeave: (k) => np.left(k) || ['puppies_born_total', 'puppies_born_alive', 'puppies_born_deceased'].includes(k) // their warnings
  });
  screen.addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b || !screen.contains(b)) return;
    if (np.click(b)) return;
    if (b.hasAttribute('data-save')) save();
    else if (b.hasAttribute('data-cancel')) goBack();
    else if (b.hasAttribute('data-wide')) { ctx.wide = !ctx.wide; draw(); }
    else {
      const act = b.hasAttribute('data-move') ? move : b.hasAttribute('data-archive') ? archive : b.hasAttribute('data-delete') ? del : null;
      if (!act) return;
      if (isReadOnly()) toast(`${readOnlyWhy()}: nothing is changed`);
      else act().catch((err) => toast(err.message || String(err)));
    }
  });
}

async function main() {
  const id = param('id');
  const [dogs, pairings, contacts, kennels] = await Promise.all([
    dogRepo.getAll({ includeArchived: true, includePedigreeOnly: true }), pairingRepo.getAll({ includeArchived: true }),
    contactRepo.getAll({ includeArchived: true }), kennelRepo.getAll({ includeArchived: true })
  ]);
  Object.assign(ctx, { dogs, pairings, kennels, contacts: contacts.sort((a, b) => String(a.name || '').localeCompare(String(b.name || ''))), dogsById: new Map(dogs.map((d) => [d.id, d])), pairingsById: new Map(pairings.map((p) => [p.id, p])) });
  if (id) {
    const l = await litterRepo.getById(id);
    if (!l) { showError('That litter isn’t in your records. It may have been deleted.'); return; }
    ctx.original = l;
    if (editionFlags.lineManagement) ctx.births = (await (await import('../data/birthRecordRepo.js')).birthRecordRepo.forLitter(id)).length;
    draft = H.draftFrom(l, { pairing: ctx.pairingsById.get(l.pairing_id) || null, marked: litterMarked(l, ctx.pairingsById) });
    Object.assign(screen.dataset, { shellTitle: 'Edit litter', shellSub: H.litterName(l, nameOf) });
  } else {
    draft = H.blankLitter();
    const p = ctx.pairingsById.get(param('pairing'));
    const whelp = param('whelp') || '';
    if (p) {
      Object.assign(draft, { pairing_id: p.id, dam_id: p.dam_id || '', sire_id: p.sire_id || '', bred: H.bredOn(p), whelp_date: H.dueOf({}, p) });
      // It starts as its pairing is on her website; else as its dam is.
      draft.show_on_website = Boolean(p.show_on_website ?? ctx.dogsById.get(p.dam_id)?.show_on_website);
    }
    if (whelp) Object.assign(draft, { status: 'whelped', whelp_date: whelp });
    draft.estimated_ready_date = draft.whelp_date ? addDaysToYMD(draft.whelp_date, H.READY_DAYS) : '';
    draft.kennel = p?.kennel_id || '';
    Object.assign(screen.dataset, { shellTitle: 'Add litter' });
  }
  lastWhelp = draft.whelp_date;
  kit = formKit(draft, ui, { bools: ['show_on_website'] });
  np = await newParentForm({ form: draft, kit: () => kit, keys: { dam: 'dam_id', sire: 'sire_id' }, dogs: ctx.dogs, screen, redraw: draw });
  redrawAppbar();
  wire();
  draw();
}
main().catch((e) => showError(e.message || String(e)));
