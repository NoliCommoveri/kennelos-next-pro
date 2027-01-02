// waitlist-add.js — Add family in the forest look (UI Redesign plan Phase 5, §5.10 batch A; the
// prototype's S.addfamily). waitlist-add.html?kennel=<id>: a family she types in herself (or
// someone she already has), what they're waiting for, their program and fee, straight onto the
// list. &contact=<id> starts with that person. As she types, someone she already has with the
// same email, phone or name is offered, and her Do not sell list is checked. Saving is one
// action (waitlistActions.addTypedFamily): the application, its approval and the fee. The words
// and record are data/waitlistTab.js. The Demo shows the form and saves nothing.
import { loadWaitlistTab } from '../data/waitlistNeeds.js';
import { resolveWaitlistKennel } from '../data/waitlistKennel.js';
import * as W from '../data/waitlistTab.js';
import { addTypedFamily } from '../data/waitlistActions.js';
import { contactMatches, contactMatchReason, feeForEntry, kennelBreeds, listenParentChoices, resolveBreed } from '../data/waitlistRules.js';
import { pairingRepo } from '../data/pairingRepo.js';
import { contactRepo } from '../data/contactRepo.js';
import { doNotSellRepo } from '../data/doNotSellRepo.js';
import { doNotSellMatches, doNotSellWarning } from '../data/doNotSell.js';
import { WAITLIST_READY_TIMING, WAITLIST_OPEN_STATUSES } from '../data/vocab.js';
import { isReadOnly, readOnlyWhy } from '../data/demoMode.js';
import { offerEmails } from '../assets/waitlistEmailUI.js';
import { esc, param } from '../assets/ui.js';
import { repaint } from '../assets/forestPaint.js';
import { icon } from '../assets/icon.js';
import { empty } from '../assets/forestRows.js';
import { formKit, wireForm, settleForms, touch } from '../assets/forestForm.js';
import { toast, toastNext } from '../assets/forestToast.js';
import { redrawAppbar, shellBack } from '../nav.js';

const screen = document.getElementById('screen');
const errorBox = document.getElementById('page-error');
const enc = encodeURIComponent;
let ctx = null, listings = [], parents = { dams: [], sires: [] }, breeds = [];
let form = W.emptyFamily('');
const ui = { selOpen: null };
let kit = formKit(form, ui);

const paint = (html) => repaint(screen, html);
const contactOf = (id) => ctx.contactsById.get(id) || null;
const openEntry = (contactId) => ctx.entries.find((e) => !e.is_archived && e.contact_id === contactId && WAITLIST_OPEN_STATUSES.includes(e.status)) || null;
const typed = () => ({ name: form.name, email: form.email, phone: form.phone });
const match = () => (form.pick || form.who === 'new' || !form.name.trim() && !form.email.trim() && !form.phone.trim() ? null : contactMatches(typed(), ctx.contacts)[0] || null);
const program = () => ctx.programs.get(form.program) || null;

// Under the contact card: who this may be. Redrawn as she types, on its own, so the box she's
// typing in is never replaced.
function noteHtml() {
  const c = form.pick ? contactOf(form.pick) : match()?.contact || null;
  const on = c && openEntry(c.id);
  let out = '';
  if (on) {
    const no = W.listRows(ctx).find((r) => r.entry.id === on.id)?.no;
    out = `<div class="stub-note warn">${icon('triangle-alert')}<span>${esc(c.name)} is already on the waitlist${no ? ` (#${no})` : ''}. <button type="button" class="link" data-href="${esc(W.familyHref(on))}">View</button>${form.pick ? '' : ' · <button type="button" class="link" data-new>Someone else</button>'}</span></div>`;
  } else if (!form.pick && match()) {
    const m = match(), arch = c.is_archived ? ' (archived)' : '';
    out = m.strength === 'certain'
      ? `<div class="match-card"><div class="stub-note warn">${icon('triangle-alert')}<span>${esc(contactMatchReason(m))} as ${esc(c.name)}${arch}.</span></div><div class="actions-2"><button type="button" class="btn-2" data-new>Create new</button><button type="button" class="primary-btn" data-use="${esc(c.id)}">${icon('check')}Use ${esc(c.name)}</button></div></div>`
      : `<div class="stub-note">${icon('user-round')}<span>Possible match: ${esc(c.name)}${arch}. <button type="button" class="link" data-use="${esc(c.id)}">Use this contact</button> · <button type="button" class="link" data-new>Create new</button></span></div>`;
  }
  const dns = doNotSellMatches(form.pick && c ? c : typed(), listings, { contactId: form.pick || null });
  if (dns.length) out += `<div class="stub-note warn">${icon('ban')}<span>${esc(doNotSellWarning(dns))} <button type="button" class="link" data-href="do-not-sell.html">View</button></span></div>`;
  return out;
}
const taken = () => { const c = form.pick || match()?.contact.id; return Boolean(c && openEntry(c)); };

function draw() {
  const c = form.pick ? contactOf(form.pick) : null;
  const who = c
    ? `<section class="card hub-head"><div class="hub-pills"><b class="ped-root">${esc(c.name)}</b></div>${c.email ? `<div class="hub-line">${icon('mail')}${esc(c.email)}</div>` : ''}${c.phone ? `<div class="hub-line">${icon('phone')}${esc(c.phone)}</div>` : ''}<button type="button" class="set-link" data-change>${icon('arrow-left-right')}Change contact</button></section>`
    : kit.formCard('Contact', `${kit.fIn('name', 'Name', { required: true })}${kit.fIn('email', 'Email', { type: 'email' })}${kit.fIn('phone', 'Phone', { type: 'tel' })}${kit.fIn('address', 'Address')}`);
  const p = program(), fee = feeForEntry(ctx.config, p), joins = !fee || form.fee === 'paid';
  const at = joins ? W.placeIfJoined(ctx, { programId: form.program, date: fee ? form.paid || ctx.today : ctx.today }) : null;
  const due = ctx.config.fee_due_days;
  const card = (inner) => `<section class="card app-card">${inner}</section>`;
  const rest = `${card(`${kit.fChips('sex', 'Sex', [['female', 'Female'], ['male', 'Male'], ['any', 'Either']])}
      ${breeds.length > 1 ? `<div class="form-stack">${kit.fSel('breed', 'Breed', [['', 'Any'], ...breeds])}</div>` : ''}
      ${kit.fChips('use', 'Purpose', Object.entries(W.USE), { multi: true })}${kit.fChips('ready', 'Timing', WAITLIST_READY_TIMING.map((t) => [t.value, t.label]), { toggle: true })}`)}
    ${card(`${kit.fChips('listen', 'Litters', [['all', 'Any'], ['some', 'Specific dams or sires']])}
      ${form.listen === 'some' ? `<div class="form-stack">${kit.fSel('dam', 'Dam', [['', 'Any dam'], ...parents.dams.map((d) => [d.id, d.call_name || 'Unnamed'])])}${kit.fSel('sire', 'Sire', [['', 'Any sire'], ...parents.sires.map((d) => [d.id, d.call_name || 'Unnamed'])])}</div>` : ''}`)}
    ${card(`${ctx.programs.size ? kit.fChips('program', 'Program', [['', 'None'], ...[...ctx.programs.values()].filter((x) => !x.is_archived).map((x) => [x.id, x.name])]) : ''}
      ${!fee ? (p && fee === 0 ? `<p class="f-hint">Fee waived (${esc(p.name)})</p>` : '')
        : `${kit.fChips('fee', `Fee (${W.money(fee)})`, [['paid', 'Paid'], ['due', due ? `Request (due in ${due} days)` : 'Request']])}${form.fee === 'paid' ? `<div class="form-stack">${kit.fIn('paid', 'Paid on', { type: 'date', max: ctx.today, hint: 'Their place starts this day' })}</div>` : ''}`}
      <p class="f-hint">${at ? `Position: #${at}${p?.priority === 'ahead' ? ' (priority)' : ''}` : 'Position assigned on payment'}</p>`)}
    ${kit.formCard('', `${kit.fIn('from', 'Referral source')}${kit.fText('notes', 'Notes')}`)}
    ${kit.saveBar('Add to waitlist')}`;
  const note = noteHtml();
  paint(`${who}<div id="who-note" class="stack"${note ? '' : ' style="display:none"'}>${note}</div><div id="rest" class="stack"${taken() ? ' style="display:none"' : ''}>${rest}</div>
    <button type="button" class="set-link" data-href="waitlist-import.html?kennel=${enc(ctx.kennel.id)}">${icon('sheet')}Bringing a list over? Import a spreadsheet</button>
    <button type="button" class="set-link" data-type>${icon('file-pen-line')}Type in their whole application</button>`);
}

// Someone already on the list has nothing to fill in below; no note takes no room.
function showParts() {
  const box = document.getElementById('who-note');
  box.style.display = box.innerHTML ? '' : 'none';
  document.getElementById('rest').style.display = taken() ? 'none' : '';
}

let saving = false;
async function save() {
  if (saving) return;
  if (isReadOnly()) { toast(`${readOnlyWhy()}: nothing is saved`); return; }
  if (kit.missing(() => W.familyProblems(form, { today: ctx.today }))) return;
  const m = match();
  if (m) { toast(`Is this ${m.contact.name}? Use them, or Create new.`); document.getElementById('who-note').scrollIntoView({ block: 'center' }); return; }
  saving = true;
  try {
    const contact = form.pick ? contactOf(form.pick) : null;
    if (contact?.is_archived) await contactRepo.unarchive(contact.id);
    const fee = feeForEntry(ctx.config, program());
    const saved = await addTypedFamily(W.familyRecord(form, { contact, kennelId: ctx.kennel.id, today: ctx.today }), { paidOn: fee && form.fee === 'paid' ? form.paid || ctx.today : null, date: ctx.today });
    settleForms();
    const no = saved.status === 'active' ? W.listRows(await loadWaitlistTab(ctx.kennel)).find((r) => r.entry.id === saved.id)?.no : null;
    await offerEmails([{ entryId: saved.id, kind: saved.status === 'active' ? 'on_list' : 'approved', extra: {} }]);
    toastNext(no ? `Added at #${no}` : 'Added; fee requested');
    location.replace(W.familyHref(saved));
  } catch (e) { saving = false; toast(e.message || String(e)); }
}

// Their whole application instead, with who they are carried over. What's typed goes after the #,
// which a browser never sends anywhere.
function typeWhole() {
  const who = form.pick ? '' : new URLSearchParams(['name', 'email', 'phone', 'address'].filter((k) => form[k].trim()).map((k) => [k, form[k].trim()])).toString();
  settleForms();
  location.replace(`waitlist-application.html?new=1&kennel=${enc(ctx.kennel.id)}${form.pick ? `&contact=${enc(form.pick)}` : ''}${who ? `#${who}` : ''}`);
}

const redrawNote = () => { document.getElementById('who-note').innerHTML = noteHtml(); showParts(); };
function wire() {
  wireForm(screen, kit, {
    redraw: draw,
    onDate: () => {},
    onChange: (k, { typing } = {}) => {
      if (!typing) return;
      if (['name', 'email', 'phone'].includes(k)) { form.who = ''; redrawNote(); }
    }
  });
  screen.addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b || !screen.contains(b)) return;
    if (b.dataset.href) location.href = b.dataset.href;
    else if (b.dataset.use) { touch(form, 'pick'); form.pick = b.dataset.use; draw(); }
    else if ('new' in b.dataset) { form.who = 'new'; redrawNote(); }
    else if ('change' in b.dataset) { touch(form, 'pick'); form.pick = ''; draw(); }
    else if ('type' in b.dataset) typeWhole();
    else if (b.hasAttribute('data-save')) save();
    else if (b.hasAttribute('data-cancel')) shellBack(`waitlist.html?kennel=${enc(ctx.kennel.id)}`);
  });
}

async function main() {
  const { kennel, own } = await resolveWaitlistKennel(param('kennel'));
  if (!kennel) { paint(empty('house', 'Set up your kennel first.')); return; }
  const [data, dns, pairings] = await Promise.all([loadWaitlistTab(kennel), doNotSellRepo.getAll(), pairingRepo.getAll()]);
  ctx = data;
  listings = dns;
  breeds = kennelBreeds(kennel, ctx.dogs);
  parents = listenParentChoices(kennel, { dogs: ctx.dogs, litters: ctx.litters, pairings });
  form = W.emptyFamily(ctx.today);
  if (breeds.length === 1) form.breed = resolveBreed(breeds[0], breeds) || '';
  if (param('contact') && contactOf(param('contact'))) form.pick = param('contact');
  kit = formKit(form, ui);
  if (own.length > 1) { screen.dataset.shellSub = kennel.kennel_name; redrawAppbar(); }
  wire();
  draw();
}
main().catch((e) => {
  errorBox.hidden = false;
  errorBox.innerHTML = `<div class="stub-note warn">${icon('circle-alert')}<span>${esc(e.message || String(e))}</span></div>`;
});
