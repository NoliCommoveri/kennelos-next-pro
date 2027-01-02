// waitlist-application.js — a waitlist application changed by the breeder, or typed in whole, in
// the forest look (UI Redesign plan Phase 5, §5.10 batch B; the prototype's S.appedit):
//   - waitlist-application.html?id=: Edit application, from a family's Application;
//   - ?new=1&kennel=: Type in an application, from Add family, which hands over what was typed
//     there in the address's # (never sent anywhere) or a contact as &contact=.
// It asks the breeder's own form questions, those its answers ask for. Asking for less, for a
// family on the list, is confirmed first. The rules are data/applicationForm.js. Pro and Demo
// (proPages.js); the Demo shows the form and saves nothing.
import { loadWaitlistTab } from '../data/waitlistNeeds.js';
import { resolveWaitlistKennel } from '../data/waitlistKennel.js';
import { waitlistEntryRepo } from '../data/waitlistEntryRepo.js';
import { kennelRepo } from '../data/kennelRepo.js';
import { pairingRepo } from '../data/pairingRepo.js';
import { doNotSellRepo } from '../data/doNotSellRepo.js';
import { colorRepo } from '../data/colorRepo.js';
import { saveEntryEdits } from '../data/waitlistActions.js';
import * as W from '../data/waitlistTab.js';
import * as A from '../data/applicationForm.js';
import { applicationHref } from '../data/familyHub.js';
import { contactMatches, contactMatchReason, contactForEmail, kennelBreeds, listenParentChoices, resolveBreed } from '../data/waitlistRules.js';
import { doNotSellMatches, entryDoNotSellMatches, doNotSellWarning } from '../data/doNotSell.js';
import { WAITLIST_OPEN_STATUSES } from '../data/vocab.js';
import { isReadOnly, readOnlyWhy } from '../data/demoMode.js';
import { esc, param } from '../assets/ui.js';
import { repaint } from '../assets/forestPaint.js';
import { icon } from '../assets/icon.js';
import { empty } from '../assets/forestRows.js';
import { formKit, wireForm, settleForms, touch } from '../assets/forestForm.js';
import { ask } from '../assets/forestAsk.js';
import { toast, toastNext } from '../assets/forestToast.js';
import { redrawAppbar, shellBack } from '../nav.js';

const screen = document.getElementById('screen');
const errorBox = document.getElementById('page-error');
const isNew = Boolean(param('new'));
const ui = { selOpen: null };
const paint = (html) => repaint(screen, html);
let ctx = null, entry = null, listings = [], breeds = [], colors = [], parents = { dams: [], sires: [] }, questions = [], form = null, kit = null;

// --- who a new application is from ----------------------------------------------------------
const contactOf = (id) => ctx.contactsById.get(id) || null;
const typed = () => ({ name: form.name, email: form.email, phone: form.phone });
const match = () => (form.pick || form.who === 'new' ? null : contactMatches(typed(), ctx.contacts)[0] || null);
// The same email is them, as on the online form; a phone or a name only may be.
const person = () => (form.pick ? contactOf(form.pick) : form.who === 'new' ? null : contactForEmail(form.email, ctx.contacts));
const openEntry = (c) => (c && ctx.entries.find((e) => !e.is_archived && e.contact_id === c.id && WAITLIST_OPEN_STATUSES.includes(e.status))) || null;
function noteHtml() {
  const c = person(), on = openEntry(c), maybe = !c && match();
  const other = ' <button type="button" class="link" data-new>Someone else</button>';
  let out = '';
  if (on) out = `<div class="stub-note warn">${icon('triangle-alert')}<span>${esc(c.name)} is already on your waitlist. <button type="button" class="link" data-href="${esc(W.familyHref(on))}">View</button> ·${other}</span></div>`;
  else if (c) out = `<div class="stub-note">${icon('user-round')}<span>This joins ${esc(c.name)}, already in your contacts.${other}</span></div>`;
  else if (maybe) out = `<div class="stub-note">${icon('user-round')}<span>Possible match: ${esc(maybe.contact.name)} (${esc(contactMatchReason(maybe).toLowerCase())}). <button type="button" class="link" data-use="${esc(maybe.contact.id)}">Use this contact</button> ·${other}</span></div>`;
  return out + dnsHtml(doNotSellMatches(form.pick && c ? c : typed(), listings, { contactId: c?.id || null }));
}
const dnsHtml = (hits) => (hits.length ? `<div class="stub-note warn">${icon('ban')}<span>${esc(doNotSellWarning(hits))} <button type="button" class="link" data-href="do-not-sell.html">View</button></span></div>` : '');
function whoHtml() {
  const c = form.pick ? contactOf(form.pick) : null, note = noteHtml();
  return `${c ? `<section class="card hub-head"><div class="hub-pills"><b class="ped-root">${esc(c.name)}</b></div>${c.email ? `<div class="hub-line">${icon('mail')}${esc(c.email)}</div>` : ''}${c.phone ? `<div class="hub-line">${icon('phone')}${esc(c.phone)}</div>` : ''}</section>`
    : kit.formCard('Who they are', `${kit.fIn('name', 'Name', { required: true })}${kit.fIn('email', 'Email', { type: 'email' })}${kit.fIn('phone', 'Phone', { type: 'tel' })}${kit.fIn('address', 'Address')}`)}
    <div id="who-note" class="stack"${note ? '' : ' style="display:none"'}>${note}</div>`;
}

// --- the form -------------------------------------------------------------------------------
function questionHtml({ q, key, label, options }) {
  if (q.type === 'yes_no') return kit.fChips(key, label, [['yes', 'Yes'], ['no', 'No'], ['', 'Not asked']]);
  if (q.type === 'single_choice') return kit.fChips(key, label, options.map((o, i) => [String(i), o]), { toggle: true });
  if (q.type === 'checkboxes') return kit.fChips(key, label, options.map((o, i) => [String(i), o]), { multi: true });
  if (q.type === 'long_text') return kit.fText(key, label);
  return kit.fIn(key, label, { type: { number: 'number', date: 'date', email: 'email' }[q.type] || 'text' });
}
function draw() {
  const { still, rest } = A.hereQuestions(ctx, entry, form, questions);
  const moves = entry && A.newPlace(ctx, entry, form.program);
  const known = !form.breed || resolveBreed(form.breed, breeds);
  const names = [...parents.dams, ...parents.sires].map((d) => [d.id, `${d.call_name || 'Unnamed'}${d.is_archived ? ' (archived)' : ''}`]);
  const programs = [...ctx.programs.values()].filter((p) => !p.is_archived || p.id === form.program);
  paint(`${isNew ? whoHtml() : dnsHtml(entryDoNotSellMatches(entry, listings))}
    ${still.length ? `<section class="card app-card"><div class="f-head"><h2>Still to answer</h2><span class="pill amber">${still.length}</span></div><div class="form-stack">${still.map(questionHtml).join('')}</div></section>` : ''}
    ${kit.formCard('What they want', `${kit.fChips('sex', 'Sex', [['female', 'Female'], ['male', 'Male'], ['any', 'Either']])}
      ${breeds.length > 1 || !known ? kit.fSel('breed', 'Breed', [['', 'Any'], ...breeds, ...(known ? [] : [[form.breed, `${form.breed} (matches no pup)`]])]) : ''}
      ${kit.fChips('use', 'Purpose', Object.entries(W.USE), { multi: true })}
      ${colors.length ? kit.fChips('colors', 'Colors', colors.map((c, i) => [String(i), c]), { multi: true }) : ''}${kit.fIn('color', colors.length ? 'Another color' : 'Colors', { ph: 'e.g. brindle, seal' })}
      ${kit.fChips('ready', 'Ready for a puppy', A.READY)}${form.ready && form.ready !== 'asap' ? '<p class="f-hint">No turns until then. They keep their place.</p>' : ''}`)}
    ${kit.formCard('Which litters', `${kit.fChips('listen', '', [['all', 'Any'], ['selected', 'Only from'], ['except', 'All except']])}
      ${form.listen !== 'all' ? `${kit.fChips('parents', 'Dams and sires', names, { multi: true })}<p class="f-hint">Any litter with one of these ${form.listen === 'selected' ? 'counts' : 'is skipped'}.</p>` : ''}`)}
    ${rest.length ? kit.formCard('Their answers', rest.map(questionHtml).join('')) : ''}
    ${kit.formCard('For you', `${programs.length ? kit.fSel('program', 'Program', [['', 'None'], ...programs.map((p) => [p.id, p.name])]) : ''}${moves ? `<p class="f-hint">Moves them from #${moves[0]} to #${moves[1]}.</p>` : ''}${kit.fIn('applied', 'Applied', { type: 'date', max: ctx.today })}${kit.fText('notes', 'Your notes')}`)}
    ${kit.saveBar(isNew ? 'Add application' : 'Save')}`);
}
// The colors chosen are kept by name; on the form they're numbers, as every free-text choice is.
const formRecord = () => ({ ...form, colors: form.colors.map((i) => colors[Number(i)]).filter(Boolean) });

// --- saving ---------------------------------------------------------------------------------
async function confirmed(now, changes) {
  const n = A.narrowing({ ...ctx, entries: ctx.entries.map((e) => (e.id === now.id ? now : e)) }, now, changes);
  if (!n) return true;
  return ask({ title: `Narrow what ${W.nameOf(ctx, entry)} asked for?`, ok: 'Save anyway', text: [
    `Narrower: ${n.words.join(', ')}.`,
    ...n.skipped.map((l) => `They’re next for ${W.litterName(ctx, l)}. This skips them there, with no pass counted.`),
    `${n.turnOpen ? 'Their turn stays open, and passing on it still counts. ' : ''}Make sure it’s a real change and not a way around a pass.${n.words.some((w) => w !== 'Litters') ? ' It goes in their History.' : ''}`
  ] });
}
let saving = false;
async function save() {
  if (saving) return;
  if (isReadOnly()) { toast(`${readOnlyWhy()}: nothing is saved`); return; }
  if (kit.missing(() => A.problemsOf(form, { isNew, parents }))) return;
  saving = true;
  try {
    if (isNew) {
      const c = person();
      if (openEntry(c)) { toast(`${c.name} is already on your waitlist`); document.getElementById('who-note').scrollIntoView({ block: 'center' }); return; }
      const saved = await waitlistEntryRepo.create(A.recordOf(ctx, formRecord(), questions, { parents, breeds, contact: c }));
      settleForms();
      toastNext('Application added');
      location.replace(W.familyHref(saved));
      return;
    }
    const now = await waitlistEntryRepo.getById(entry.id);
    if (!now) throw new Error('That family isn’t in your records any more.');
    const changes = A.recordOf(ctx, formRecord(), questions, { entry, now, parents, breeds });
    if (!(await confirmed(now, changes))) return;
    if (Object.keys(changes).length) await saveEntryEdits(entry.id, changes);
    settleForms();
    toastNext('Saved');
    shellBack(applicationHref(entry));
  } catch (e) { toast(e.message || String(e)); } finally { saving = false; }
}

// --- wiring ---------------------------------------------------------------------------------
function redrawNote() {
  const box = document.getElementById('who-note');
  box.innerHTML = noteHtml();
  box.style.display = box.innerHTML ? '' : 'none';
}
function wire() {
  wireForm(screen, kit, {
    redraw: draw,
    onDate: () => {},
    onChange: (k, { typing } = {}) => { if (typing && isNew && ['name', 'email', 'phone'].includes(k)) { form.who = ''; redrawNote(); } }
  });
  screen.addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b || !screen.contains(b)) return;
    if (b.dataset.href) location.href = b.dataset.href;
    else if (b.dataset.use) { touch(form, 'pick'); form.pick = b.dataset.use; draw(); }
    else if ('new' in b.dataset) { touch(form, 'pick'); form.pick = ''; form.who = 'new'; draw(); }
    else if (b.hasAttribute('data-save')) save();
    else if (b.hasAttribute('data-cancel')) shellBack(isNew ? `waitlist.html?kennel=${encodeURIComponent(ctx.kennel.id)}` : applicationHref(entry));
  });
}

// What was typed on Add family, taken off the address once it's read.
function handedOver() {
  const from = new URLSearchParams(location.hash.slice(1));
  if (location.hash) history.replaceState(history.state, '', location.pathname + location.search);
  return Object.fromEntries(['name', 'email', 'phone', 'address'].filter((k) => from.get(k)).map((k) => [k, from.get(k)]));
}

async function main() {
  entry = isNew ? null : await waitlistEntryRepo.getById(param('id'));
  const kennel = isNew ? (await resolveWaitlistKennel(param('kennel'))).kennel : entry && await kennelRepo.getById(entry.kennel_id);
  if (!kennel) { paint(empty(isNew ? 'house' : 'user-round', isNew ? 'Set up your kennel first.' : 'That family isn’t in your records. They may have been deleted.')); return; }
  const [data, dns, pairings, list] = await Promise.all([loadWaitlistTab(kennel), doNotSellRepo.getAll(), pairingRepo.getAll(), colorRepo.list('color')]);
  ctx = data;
  listings = dns;
  breeds = kennelBreeds(kennel, ctx.dogs);
  parents = listenParentChoices(kennel, { dogs: ctx.dogs, litters: ctx.litters, pairings, selectedSires: entry?.listen_sire_ids || [], selectedDams: entry?.listen_dam_ids || [] });
  questions = A.questionsFor(ctx, entry);
  form = A.draftOf(ctx, entry, questions, { breeds, preset: isNew ? handedOver() : {} });
  if (isNew && param('contact') && contactOf(param('contact'))) form.pick = param('contact');
  // The color list's colors, and any this family named that isn't on it.
  colors = list.map((c) => c.name);
  for (const c of form.colors) if (!colors.some((x) => x.toLowerCase() === c.toLowerCase())) colors.push(c);
  form.colors = form.colors.map((c) => String(colors.findIndex((x) => x.toLowerCase() === c.toLowerCase())));
  kit = formKit(form, ui);
  Object.assign(screen.dataset, { shellTitle: isNew ? 'Type in an application' : 'Edit application', shellSub: isNew ? 'Your form’s questions' : W.nameOf(ctx, entry) });
  document.title = `${screen.dataset.shellTitle} — KennelOS`;
  redrawAppbar();
  wire();
  draw();
}
main().catch((e) => {
  errorBox.hidden = false;
  errorBox.innerHTML = `<div class="stub-note warn">${icon('circle-alert')}<span>${esc(e.message || String(e))}</span></div>`;
});
