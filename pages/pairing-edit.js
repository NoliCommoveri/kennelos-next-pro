// pairing-edit.js — Edit pairing in the forest look (UI Redesign plan Phase 4, batch C, §5.9,
// §5.7 item 30; the prototype's S.pairingedit; what it saves is data/pairingHub.js):
//   - pairing-edit.html?id=: Who (locked once it has its litter: they're changed there), When
//     or Breeding with the due date (filled in 63 days on until she sets her own), method,
//     website, notes, then Archive and "Entered by mistake? Delete it". The stage is changed
//     on the hub; Planned / Actual follows it. A parent not in KennelOS yet is added in place
//     (assets/newParentForm.js) and saved with the pairing.
//   - ?new=1[&stud_service=][&dam=][&sire=]: a new pairing from a stud service (which then
//     points at it), a heat or a dog, with the stage it's at. Add breeding is the way in for
//     the rest.
// Warnings never stop a save; a pairing of a dog with itself does.
import { pairingRepo } from '../data/pairingRepo.js';
import { litterRepo } from '../data/litterRepo.js';
import { dogRepo, dogName } from '../data/dogRepo.js';
import { studServiceRepo } from '../data/studServiceRepo.js';
import { ourStudPairingIds, studParents } from '../data/studRules.js';
import { editionFlags } from '../data/editionConfig.js';
import { resolveKennelIdForWrite, dogInScope } from '../data/kennelScope.js';
import { isReadOnly, readOnlyWhy } from '../data/demoMode.js';
import { websiteLinkOffered } from '../data/kennelportApi.js';
import { CapExceededError, blockerList } from '../data/repoBase.js';
import { todayYMD } from '../data/dateUtils.js';
import { createKinship } from '../data/kinship.js';
import { pairingWarnings } from '../data/pairingWarnings.js';
import { litterName } from '../data/litterHub.js';
import { movePairing } from '../data/pairingStage.js';
import { PAIRING_METHOD, PAIRING_STATUS } from '../data/vocab.js';
import * as P from '../data/pairingHub.js';
import { saveWithParents, withNew } from '../data/newParent.js';
import { esc, param } from '../assets/ui.js';
import { repaint } from '../assets/forestPaint.js';
import { icon } from '../assets/icon.js';
import { formKit, wireForm, settleForms } from '../assets/forestForm.js';
import { row } from '../assets/forestRows.js';
import { toast, toastNext } from '../assets/forestToast.js';
import { ask } from '../assets/forestAsk.js';
import { newParentForm } from '../assets/newParentForm.js';
import { renderUpgradeNudge } from '../assets/upgradeNudge.js';
import { redrawAppbar, shellBack } from '../nav.js';

const screen = document.getElementById('screen');
const errorBox = document.getElementById('page-error');
const enc = encodeURIComponent;
const ELIGIBLE = ['active_breeding', 'external_reference'];
const LIST = 'breeding.html?tab=pairings';

function showError(msg) {
  errorBox.hidden = false;
  errorBox.innerHTML = `<div class="stub-note warn">${icon('circle-alert')}<span>${esc(msg)}</span></div>`;
}
const paint = (html) => repaint(screen, html);

const ctx = { original: null, litter: null, dogs: [], dogsById: new Map(), service: null, wide: false, kin: null, webTouched: false, lastD: '' };
const ui = { selOpen: null };
let draft = null, kit = null, np = null; // np: + New dam, + New sire
const nameOf = (id) => (ctx.dogsById.has(id) ? dogName(ctx.dogsById.get(id)) : '');
const goBack = () => shellBack(ctx.original ? `pairing.html?id=${enc(ctx.original.id)}` : LIST);

// Her kennel's breeding dogs of the sex, the one picked always among them; the switch below
// brings in the rest of her kennels and the archived ones.
function dogOpts(sex, current, none) {
  const list = ctx.dogs.filter((d) => d.id === current || (ELIGIBLE.includes(d.status) && !d.pedigree_only && (d.sex === sex || d.sex === 'unknown') && (ctx.wide || (!d.is_archived && dogInScope(d)))));
  return [['', none], ...list.sort((a, b) => dogName(a).localeCompare(dogName(b))).map((d) => [d.id, `${dogName(d)}${d.is_archived ? ' (archived)' : ''}`])];
}
function warnings() {
  const out = P.pairingWarn(draft, { dogsById: ctx.dogsById, nameOf, today: todayYMD() });
  const damId = np.dogId('dam'), sireId = np.dogId('sire');
  if (damId && sireId) {
    ctx.kin ||= createKinship(ctx.dogs);
    const p = ctx.original;
    const same = p && p.sire_id === sireId && p.dam_id === damId;
    out.push(...pairingWarnings(ctx.kin, sireId, damId, { recordedCoi: same ? p.recorded_coi : null, nameOf }).map((w) => w.text));
  }
  return out;
}

function draw() {
  const p = ctx.original, l = ctx.litter, planned = draft.status === 'planned';
  const warn = warnings();
  const who = l
    ? `<section class="card"><dl class="facts"><div class="fact"><dt>Dam</dt><dd>${esc(nameOf(p.dam_id))}</dd></div><div class="fact"><dt>Sire</dt><dd>${esc(nameOf(p.sire_id))}</dd></div></dl><div class="rows">${row({ icon: 'paw-print', title: `Change them on ${litterName(l, nameOf)}`, sub: 'A pairing with its litter follows it: parents, status and due date', href: `litter-edit.html?id=${enc(l.id)}` })}</div></section>`
    : kit.formCard('Who', `${kit.fSel('dam_id', 'Dam', [...dogOpts('female', draft.dam_id, 'Pick her'), np.option('dam')], { required: true })}${np.box('dam')}${kit.fSel('sire_id', 'Sire', [...dogOpts('male', draft.sire_id, 'Pick him'), np.option('sire')], { required: true })}${np.box('sire')}<button type="button" class="set-link" data-wide aria-pressed="${ctx.wide}">${icon('folder')}${ctx.wide ? 'Only this kennel’s active dogs' : 'Show archived and all my kennels'}</button>`);
  const dates = `${kit.fIn('d', planned ? 'Planned for' : 'First breeding', { type: 'date' })}${planned ? '' : kit.fIn('d2', 'Again on', { type: 'date' })}${l ? '' : kit.fIn('due', 'Due', { type: 'date' })}`;
  paint(`${p ? '' : kit.formCard('', kit.fChips('status', 'Where it is', PAIRING_STATUS.map((x) => [x.value, x.label])))}
    ${who}
    ${kit.formCard(planned ? 'When' : 'Breeding', `<div class="dates">${dates}</div>${l ? '' : '<p class="f-hint">Due fills in 63 days after the first breeding. Change it any time.</p>'}${kit.fChips('method', 'Method', PAIRING_METHOD.map((x) => [x.value, P.methodLabel(x.value)]), { toggle: true })}`)}
    ${websiteLinkOffered() ? `<section class="card app-card">${kit.fChips('web', 'List on website as upcoming litter', [['true', 'Yes'], ['false', 'Not yet']])}</section>` : ''}
    ${kit.formCard('', kit.fText('notes', 'Notes'))}
    ${warn.length ? `<div class="stub-note warn">${icon('triangle-alert')}<span>${warn.map(esc).join('<br>')}</span></div>` : ''}
    ${kit.saveBar(p ? 'Save' : 'Save pairing')}
    ${p && editionFlags.manualDogArchive ? `<section class="card big-rows danger"><div class="rows">${row({ icon: 'folder', tone: p.is_archived ? 'gray' : 'red', title: p.is_archived ? 'Bring back' : 'Archive this pairing', sub: p.is_archived ? 'Back in Breedings' : 'Hidden from Pairings; its dates, litter and costs stay', attr: 'data-archive' })}</div></section>` : ''}
    ${p ? `<button type="button" class="set-link" data-delete>${icon('trash-2')}Entered by mistake? Delete it</button>` : ''}`);
}

// --- saving --------------------------------------------------------------------------------------
let saving = false;
async function save() {
  if (saving) return;
  if (isReadOnly()) { toast(`${readOnlyWhy()}: nothing is saved`); return; }
  if (!ctx.litter && kit.missing(() => [...P.pairingProblems(draft), ...np.problems()])) return;
  if (!ctx.litter && np.asks()) return;
  saving = true;
  errorBox.hidden = true;
  try { await doSave(); } catch (e) {
    if (e instanceof CapExceededError) { errorBox.hidden = false; renderUpgradeNudge(errorBox, e); errorBox.scrollIntoView({ block: 'nearest' }); } else toast(e.message || String(e));
  } finally { saving = false; }
}
async function doSave() {
  const p = ctx.original;
  const data = P.candidateFrom(draft, p, { locked: Boolean(ctx.litter), website: websiteLinkOffered() });
  const parents = ctx.litter ? {} : np.parents();
  const inheritFrom = [ctx.dogsById.get(draft.dam_id), ctx.dogsById.get(draft.sire_id)];
  const withIds = (ids) => ({ ...data, ...(ids.dam ? { dam_id: ids.dam } : {}), ...(ids.sire ? { sire_id: ids.sire } : {}) });
  if (p) {
    const { names } = await saveWithParents(parents, (ids) => pairingRepo.update(p.id, withIds(ids)), { inheritFrom });
    settleForms();
    toastNext(ctx.litter ? `Saved · ${litterName(ctx.litter, nameOf)} too` : withNew('Saved', names));
    goBack();
    return;
  }
  // The kennel of whichever parent is hers, the dam first; else the active one.
  const { result: saved, names } = await saveWithParents(parents, async (ids, made) => {
    const row = withIds(ids), dogOf = (id) => made[id] || ctx.dogsById.get(id);
    row.kennel_id = await resolveKennelIdForWrite({ inheritFrom: [dogOf(row.dam_id), dogOf(row.sire_id)] });
    return pairingRepo.create(row);
  }, { inheritFrom });
  if (names.length) {
    ctx.dogs = await dogRepo.getAll({ includeArchived: true, includePedigreeOnly: true });
    ctx.dogsById = new Map(ctx.dogs.map((d) => [d.id, d]));
    Object.assign(draft, { dam_id: saved.dam_id, sire_id: saved.sire_id });
  }
  // A stud service holds the link to its pairing.
  if (ctx.service) await studServiceRepo.update(ctx.service.id, { pairing_id: saved.id });
  const hub = `pairing.html?id=${enc(saved.id)}`;
  // Saved past Planned, it does what the stage bar does: Confirmed pregnant adds the litter,
  // Whelped asks when they were born.
  const ourStud = ourStudPairingIds(await studServiceRepo.getByPairing(saved.id), ctx.dogsById).has(saved.id);
  let said = 'Pairing added';
  if (saved.status === 'confirmed_pregnant' && !ourStud) {
    try { await movePairing(saved, 'confirmed_pregnant', { ourStud }); said = 'Pairing and expected litter added'; } catch (e) {
      if (!(e instanceof CapExceededError)) throw e;
      settleForms();
      ctx.original = saved; // saved: a second Save changes it, never adds another
      errorBox.hidden = false; renderUpgradeNudge(errorBox, e); errorBox.scrollIntoView({ block: 'nearest' });
      toast('Pairing added, without its litter');
      draw();
      return;
    }
  }
  settleForms();
  toastNext(withNew(said, names));
  location.replace(saved.status === 'whelped' && !ourStud ? `${hub}&born=1` : hub);
}

// --- archive, delete --------------------------------------------------------------------------------
async function archive() {
  const p = ctx.original, name = P.pairingName(p, nameOf);
  if (!p.is_archived && !(await ask({ title: `Archive ${name}?`, text: 'It leaves your lists. Its dates, litter and costs stay, and you can bring it back any time.', ok: 'Archive' }))) return;
  if (p.is_archived) await pairingRepo.unarchive(p.id); else await pairingRepo.archive(p.id);
  settleForms();
  toastNext(p.is_archived ? `${name} is back` : `${name} archived`);
  location.replace(p.is_archived ? `pairing.html?id=${enc(p.id)}` : LIST);
}
async function del() {
  const p = ctx.original, name = P.pairingName(p, nameOf);
  const blockers = await pairingRepo.getDeleteBlockers(p.id);
  if (blockers.length) {
    if (await ask({ title: `${name} can’t be deleted alone`, text: [`It’s still in use: ${blockerList(blockers)}.`, ...(editionFlags.manualDogArchive ? ['Archive it instead: everything stays.'] : []), 'All a mistake or a test? Delete it with its linked records.'], ok: 'Delete with linked records…', no: 'Keep it' })) {
      const { openLinkedDelete } = await import('../assets/linkedDeleteUI.js');
      openLinkedDelete('pairings', p.id, { onDone: () => { settleForms(); location.replace(LIST); } });
    }
    return;
  }
  if (!(await ask({ title: `Delete ${name}?`, text: 'This can’t be undone.', ok: 'Delete' }))) return;
  await pairingRepo.hardDelete(p.id);
  settleForms();
  toastNext(`${name} deleted`);
  location.replace(LIST);
}

// --- wiring ----------------------------------------------------------------------------------------
function changed(k) {
  np.changed(k);
  if (k === 'd' && draft.d !== ctx.lastD) {
    draft.due = P.dueFollows({ d: ctx.lastD, due: draft.due }, draft.d);
    ctx.lastD = draft.d;
  }
  if (k === 'web') ctx.webTouched = true;
  // A new pairing starts on her website when its dam is, until she says.
  if (k === 'dam_id' && !ctx.original && !ctx.webTouched) draft.web = ctx.dogsById.get(draft.dam_id)?.show_on_website === true;
}
function wire() {
  wireForm(screen, kit, { redraw: () => { if (!saving) draw(); }, onChange: (k, { typing } = {}) => { if (!typing) changed(k); }, onDate: changed, onLeave: (k) => np.left(k) });
  screen.addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b || !screen.contains(b)) return;
    if (np.click(b)) return;
    if (b.dataset.href) location.href = b.dataset.href;
    else if (b.hasAttribute('data-save')) save();
    else if (b.hasAttribute('data-cancel')) goBack();
    else if (b.hasAttribute('data-wide')) { ctx.wide = !ctx.wide; draw(); }
    else {
      const act = b.hasAttribute('data-archive') ? archive : b.hasAttribute('data-delete') ? del : null;
      if (!act) return;
      if (isReadOnly()) toast(`${readOnlyWhy()}: nothing is changed`);
      else act().catch((err) => toast(err.message || String(err)));
    }
  });
}

async function main() {
  const id = param('id');
  ctx.dogs = await dogRepo.getAll({ includeArchived: true, includePedigreeOnly: true });
  ctx.dogsById = new Map(ctx.dogs.map((d) => [d.id, d]));
  if (id) {
    const p = await pairingRepo.getById(id);
    if (!p) { showError('That pairing isn’t in your records. It may have been deleted.'); return; }
    ctx.original = p;
    ctx.litter = P.liveLitter(await litterRepo.getAllForPairing(id));
    draft = P.draftFrom(p);
    Object.assign(screen.dataset, { shellTitle: 'Edit pairing', shellSub: P.pairingName(p, nameOf) });
  } else {
    draft = P.blankPairing();
    ctx.service = param('stud_service') ? await studServiceRepo.getById(param('stud_service')) : null;
    const parents = ctx.service ? studParents(ctx.service, ctx.dogsById) : null;
    if (parents) Object.assign(draft, { sire_id: parents.sireId || '', dam_id: parents.damId || '' });
    if (ctx.dogsById.has(param('dam'))) draft.dam_id = param('dam');
    if (ctx.dogsById.has(param('sire'))) draft.sire_id = param('sire');
    draft.web = ctx.dogsById.get(draft.dam_id)?.show_on_website === true;
    document.title = 'New pairing — KennelOS';
    Object.assign(screen.dataset, { shellTitle: 'New pairing', shellSub: ctx.service ? 'From a stud service' : '' });
  }
  ctx.lastD = draft.d;
  kit = formKit(draft, ui, { bools: ['web'] });
  np = await newParentForm({ form: draft, kit: () => kit, keys: { dam: 'dam_id', sire: 'sire_id' }, dogs: ctx.dogs, screen, redraw: draw });
  redrawAppbar();
  wire();
  draw();
}
main().catch((e) => showError(e.message || String(e)));
