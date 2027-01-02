// waitlist-details.js — a waitlist family's details in the forest look (UI Redesign plan Phase 5,
// §5.10 batch B; the prototype's S.personedit, S.samefam, S.dnsadd and the merge card of S.dupes):
//   - waitlist-details.html?id=: name, email, phone and address, changed here for everything that
//     uses them; at its foot, the same family twice, Do not sell, Archive, and Delete;
//   - &s=same: pick the other application; &with=<id>: the pair side by side, Not the same or
//     Merge; &merge=1 goes straight to what to keep;
//   - &s=dns: add them to Do not sell, with the reason.
// Rules are data/familyMerge.js; the merge is waitlistActions.mergeApplications, the same one the
// older dialog (assets/applicationMergeUI.js) runs. Pro and Demo (proPages.js); the Demo saves nothing.
import { waitlistEntryRepo } from '../data/waitlistEntryRepo.js';
import { kennelRepo } from '../data/kennelRepo.js';
import { doNotSellRepo } from '../data/doNotSellRepo.js';
import { loadWaitlistTab } from '../data/waitlistNeeds.js';
import * as W from '../data/waitlistTab.js';
import * as F from '../data/familyHub.js';
import * as M from '../data/familyMerge.js';
import * as actions from '../data/waitlistActions.js';
import { familyDetails } from '../data/waitlistRules.js';
import { formQuestions, entryQuestions } from '../data/waitlistForm.js';
import { applicationMatches, applicationMergeBlocker, entriesMatch, isLiveEntry, matchReasonText, suggestKeepEntry } from '../data/applicationDuplicates.js';
import { mergeConflicts, mergeBlocker } from '../data/recordMerge.js';
import { doNotSellMatches, entryDoNotSellMatches } from '../data/doNotSell.js';
import { blockerList } from '../data/repoBase.js';
import { isWaitlistOnlineOffered } from '../data/cloud/cloudConfig.js';
import { isReadOnly, readOnlyWhy } from '../data/demoMode.js';
import { esc, param, fmtDate, fmtMoney } from '../assets/ui.js';
import { repaint } from '../assets/forestPaint.js';
import { icon } from '../assets/icon.js';
import { row, rows, pill, empty } from '../assets/forestRows.js';
import { formKit, wireForm, settleForms } from '../assets/forestForm.js';
import { ask } from '../assets/forestAsk.js';
import { toast, toastNext } from '../assets/forestToast.js';
import { redrawAppbar, shellBack } from '../nav.js';

const screen = document.getElementById('screen');
const errorBox = document.getElementById('page-error');
const section = ['same', 'dns'].includes(param('s')) ? param('s') : null;
const paint = (html) => repaint(screen, html);
const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
const ui = { selOpen: null };
let ctx = null, entry = null, contact = null, form = null, kit = null;
let pair = null; // the two applications side by side: { a, b, match, suggested, … }

const nameOf = (e) => W.nameOf(ctx, e);
function header(title, sub = nameOf(entry)) {
  Object.assign(screen.dataset, { shellTitle: title, shellSub: sub });
  document.title = `${title} — KennelOS`;
  redrawAppbar();
}

// --- Their details ------------------------------------------------------------------------------
// On the list for certain: the same person, email or phone. A like name only may be them, so
// adding them stays offered (the family's page shows that warning).
const listed = () => [...doNotSellMatches(familyDetails(entry, contact), ctx.doNotSell, { contactId: entry.contact_id }), ...entryDoNotSellMatches(entry, ctx.doNotSell)].find((m) => m.strength === 'certain') || null;
function footHtml() {
  const e = entry, on = listed(), name = nameOf(e);
  const online = Boolean(e.status_token && ctx.config.online && isWaitlistOnlineOffered());
  const archive = e.is_archived ? row({ icon: 'folder', tone: 'gray', title: 'Bring back', sub: 'Back in your waitlist records', attr: 'data-archive' })
    : M.canArchive(e) ? row({ icon: 'folder', title: `Archive ${name}`, sub: online ? 'Their status page goes away' : 'Hidden from your waitlist; kept in your records', attr: 'data-archive' }) : '';
  return `${rows([
    isLiveEntry(e) ? row({ icon: 'copy', title: 'Same family as another application', sub: 'Merge the two', href: F.sameHref(e) }) : '',
    on ? row({ icon: 'ban', tone: 'red', title: 'On your Do not sell list', sub: on.listing.reason || 'No reason given', href: 'do-not-sell.html' })
      : row({ icon: 'ban', title: 'Add to Do not sell', sub: 'With your reason', href: F.dnsHref(e) })
  ].filter(Boolean))}
  ${archive ? `<section class="card big-rows danger"><div class="rows">${archive}</div></section>` : `<p class="f-hint">To archive ${esc(name)}, take them off the waitlist first (Offers &amp; passes › Remove from list).</p>`}
  ${M.canDelete(e) ? `<button type="button" class="set-link" data-delete>${icon('trash-2')}Entered by mistake? Delete it</button>` : ''}`;
}
function drawDetails() {
  paint(`<section class="card app-card"><div class="form-stack">
      ${kit.fIn('name', 'Name', { required: true })}${kit.fIn('email', 'Email', { type: 'email' })}${kit.fIn('phone', 'Phone', { type: 'tel' })}${kit.fText('address', 'Address')}</div>
    <p class="fcount" style="margin:0">Offers, fee requests, sign-in codes and contracts go to this email from now on.</p>
    ${kit.saveBar()}</section>
    ${footHtml()}`);
}
async function saveDetails() {
  if (kit.missing(() => M.detailsProblems(form))) return;
  const now = await waitlistEntryRepo.getById(entry.id);
  if (!now) throw new Error('That family isn’t in your records any more.');
  const was = familyDetails(now, contact), save = M.detailsSave(now, contact, form);
  if (save) await actions.saveEntryEdits(now.id, save.changes, save.details);
  const email = form.email.trim();
  settleForms();
  toastNext(was.email && email && was.email !== email ? `Saved. Everything for ${form.name.trim()} now goes to ${email}.` : 'Saved');
  shellBack(W.familyHref(entry));
}
async function archive() {
  const e = entry, name = nameOf(e);
  if (e.is_archived) {
    await waitlistEntryRepo.unarchive(e.id);
  } else {
    const text = [e.status === 'applied' ? 'Their application leaves Applications.' : '', e.status_token && ctx.config.online ? 'Their status page goes away.' : '', 'Everything stays in your records, and you can bring them back any time.'];
    if (!(await ask({ title: `Archive ${name}?`, text, ok: 'Archive' }))) return;
    await actions.archiveEntry(e.id);
  }
  settleForms();
  toastNext(e.is_archived ? `${name} is back` : `${name} archived`);
  location.replace(e.is_archived ? W.familyHref(e) : listHref());
}
const listHref = () => `waitlist.html?kennel=${encodeURIComponent(ctx.kennel.id)}`;
async function remove() {
  const e = entry, name = nameOf(e);
  const blockers = await waitlistEntryRepo.getDeleteBlockers(e.id);
  if (blockers.length) {
    await ask({ title: 'This application can’t be deleted', text: `It’s still in use: ${blockerList(blockers)}. ${M.canArchive(e) ? 'Archive them instead' : 'Take them off the list instead'}: everything stays.`, ok: 'OK', no: '' });
    return;
  }
  if (!(await ask({ title: `Delete ${name}’s application?`, text: 'For one entered by mistake. This can’t be undone.', ok: 'Delete' }))) return;
  await waitlistEntryRepo.hardDelete(e.id);
  // An online application also leaves the server, so a new device can't bring it back.
  if (e.source === 'online_form') await import('../data/cloud/cloudWaitlist.js').then((m) => m.forgetApplication(e)).catch(() => {});
  settleForms();
  toastNext('Application deleted');
  location.replace(listHref());
}

// --- Add to Do not sell -------------------------------------------------------------------------
function drawDns() {
  const who = familyDetails(entry, contact);
  paint(`<section class="card hub-head"><div class="hub-pills"><b class="ped-root">${esc(who.name)}</b></div>${who.email ? `<div class="hub-line">${icon('mail')}${esc(who.email)}</div>` : ''}${who.phone ? `<div class="hub-line">${icon('phone')}${esc(who.phone)}</div>` : ''}</section>
    <p class="f-hint">${contact ? 'Hidden from Contacts while listed. ' : ''}Their place on the waitlist doesn’t change.</p>
    ${kit.formCard('', kit.fText('reason', 'Reason'))}
    ${kit.saveBar('Add to list')}`);
}
async function saveDns() {
  const who = familyDetails(entry, contact);
  await doNotSellRepo.create({ name: who.name, email: who.email, phone: who.phone, reason: form.reason, contact_id: entry.contact_id || null, source_entry_id: entry.id });
  settleForms();
  toastNext('Added to Do not sell');
  shellBack(F.editHref(entry));
}

// --- Same family as -----------------------------------------------------------------------------
const others = () => {
  const likely = new Map(applicationMatches(entry, ctx.entries, { contactsById: ctx.contactsById }).map((m) => [m.entry.id, m]));
  return ctx.entries.filter((e) => e.id !== entry.id && isLiveEntry(e)).map((e) => ({ e, m: likely.get(e.id) || null }))
    .sort((x, y) => Boolean(y.m) - Boolean(x.m) || nameOf(x.e).localeCompare(nameOf(y.e)));
};
function drawPick() {
  const all = others(), q = (form.q || '').trim().toLowerCase();
  const numbers = new Map(W.listRows(ctx).map((r) => [r.entry.id, r.no]));
  const shown = all.filter(({ e }) => { const w = familyDetails(e, ctx.contactsById.get(e.contact_id)); return !q || `${w.name} ${w.email} ${w.phone}`.toLowerCase().includes(q); });
  paint(!all.length ? empty('user-round', 'No other family is waiting.') : `<p class="lede">Pick the other application. You’ll choose what to keep before they’re merged.</p>
    ${all.length > 8 ? `<section class="card app-card"><div class="form-stack">${kit.fIn('q', 'Name, email or phone', { type: 'search' })}</div></section>` : ''}
    ${shown.length ? rows(shown.map(({ e, m }) => row({ icon: 'user-round', title: `${numbers.get(e.id) ? `#${numbers.get(e.id)} ` : ''}${nameOf(e)}`, sub: [W.GROUP_LABEL[e.status], m ? cap(matchReasonText(m)) : W.wantsLine(ctx, e)].filter(Boolean).join(' · '), href: F.sameHref(entry, e, true) }))) : empty('user-round', 'Nobody waiting matches that.')}`);
}

const radio = (on, attr, title, sub) => `<button type="button" class="radio" role="radio" aria-checked="${on}" ${attr}><span class="radio-dot"></span><span class="radio-t">${esc(title)}${sub ? `<small>${esc(sub)}</small>` : ''}</span></button>`;
async function preparePair(other) {
  const a = entry, b = other, form0 = formQuestions(ctx.config);
  const cA = ctx.contactsById.get(a.contact_id), cB = ctx.contactsById.get(b.contact_id);
  const two = Boolean(cA && cB && cA.id !== cB.id);
  const conflicts = two ? mergeConflicts('contact', cA, cB) : [];
  const kennels = new Map();
  for (const c of conflicts.filter((x) => x.ref === 'kennel')) for (const id of [c.keep, c.drop]) kennels.set(id, (await kennelRepo.getById(id))?.kennel_name || 'A kennel');
  const cardsWhy = two ? mergeBlocker('contact', cA, cB, { waitlistEntries: (await waitlistEntryRepo.getAll()).filter((e) => e.id !== a.id && e.id !== b.id) }) : null;
  const suggested = suggestKeepEntry(a, b, ctx.offers) === a ? 'a' : 'b';
  pair = {
    a, b, two, cardsWhy, conflicts, suggested, match: entriesMatch(a, b, ctx.contactsById),
    kennelName: (id) => kennels.get(id) || 'A kennel',
    questions: new Map([...entryQuestions(b, form0), ...entryQuestions(a, form0)].map((q) => [q.id, q]))
  };
  form = { merging: Boolean(param('merge')), keep: suggested, cards: two && !cardsWhy, picks: {} };
}
const asks = () => M.mergeQuestions(pair.a, pair.b, { contactsById: ctx.contactsById, questions: pair.questions, contactConflicts: form.cards ? pair.conflicts : [], kennelName: pair.kennelName, labelOf: (q) => (q.id === 'household' ? 'About their home' : F.questionLabel(q)) });
const kept = () => (form.keep === 'a' ? [pair.a, pair.b] : [pair.b, pair.a]);
// Choosing what to keep replaces the table: its choices say the same things.
function drawPair() {
  const { a, b, match } = pair, na = nameOf(a), nb = nameOf(b);
  const cell = (v, other) => (v ? `<span${other && other !== v ? ' class="dup-diff"' : ''}>${esc(v)}</span>` : '<span class="dup-none">Blank</span>');
  const table = `<div class="dup-cmp"><div class="dup-f dup-h">${[a, b].map((e) => `<span><button type="button" class="link" data-href="${esc(W.familyHref(e))}">${esc(nameOf(e))}</button></span>`).join('')}</div>
    ${M.mergeTable(a, b, { contactsById: ctx.contactsById, wants: (e) => W.WANTS[e.pref_sex] || 'Either', purpose: (e) => [e.pref_purposes].flat().map((x) => W.USE[x]).filter(Boolean).join(', '), fmtDate }).map(([l, x, y]) => `<div class="dup-f"><span class="dup-l">${esc(l)}</span>${cell(x, y)}${cell(y, x)}</div>`).join('')}</div>`;
  let foot = `<div class="actions-2"><button type="button" class="btn-2" data-notsame>Not the same</button><button type="button" class="primary-btn" data-merging>${icon('git-compare')}Merge</button></div>`;
  if (form.merging) {
    const [keep, drop] = kept(), why = applicationMergeBlocker(keep, drop, ctx.offers);
    foot = `<div class="f-group" role="radiogroup" aria-label="Keep"><div class="group-label">Keep</div><div class="radios">${[['a', a], ['b', b]].map(([s, e]) => radio(form.keep === s, `data-keep="${s}"`, nameOf(e), `${cap(M.placeText(e, fmtDate))}${s === pair.suggested ? ' · suggested' : ''}`)).join('')}</div></div>
      ${asks().map((c) => `<div class="f-group"><div class="group-label">${esc(c.label)}</div><div class="chips wrap">${['a', 'b'].map((s) => `<button type="button" class="chip" data-pick="${esc(c.key)}|${s}" aria-pressed="${(form.picks[c.key] || form.keep) === s}">${esc(c[s])}</button>`).join('')}</div></div>`).join('')}
      ${pair.two ? (pair.cardsWhy ? `<p class="f-hint">Their contact cards stay separate. ${esc(pair.cardsWhy)}</p>`
        : `<div class="f-switch"><span>Merge their contact cards too</span><button type="button" class="switch" role="switch" aria-checked="${form.cards}" aria-label="Merge their contact cards too" data-cards></button></div>`) : ''}
      ${why ? `<div class="stub-note warn">${icon('triangle-alert')}<span>${esc(why)}</span></div>`
        : `<p class="f-hint">${M.mergeOutcome(keep, drop, { offers: ctx.offers, name: nameOf, fmtDate, fmtMoney }).map((l) => esc(l.who + l.text)).join('<br>')}</p>`}
      <div class="actions-2"><button type="button" class="btn-2" data-stop>Cancel</button><button type="button" class="primary-btn" data-domerge${why ? ' disabled' : ''}>${icon('check')}Merge</button></div>`;
  }
  const certain = match?.strength === 'certain';
  paint(`<section class="card app-card"><div class="f-head"><h2>${icon('copy')}${esc(na === nb ? `${na} (twice)` : `${na} and ${nb}`)}</h2>${match ? pill(certain ? ['Very likely', 'amber'] : ['Possible', 'gray']) : ''}</div>
    <div class="form-stack"><p class="f-hint">${esc(match ? `${cap(matchReasonText(match))}.` : 'You said these are one family.')}</p>${form.merging ? '' : table}${foot}</div></section>`);
}
async function notSame() {
  const { markNotSame } = await import('../assets/applicationMergeUI.js');
  markNotSame(pair.a.id, pair.b.id);
  toastNext('Kept both');
  shellBack(W.familyHref(entry));
}
async function merge() {
  const [keep, drop] = kept();
  const { choices, contactChoices, details } = M.mergeAnswers(pair.a, pair.b, { contactsById: ctx.contactsById, keep: form.keep, picks: form.picks, questions: asks() });
  const res = await actions.mergeApplications(keep.id, drop.id, { choices, mergeContacts: form.cards, contactChoices, details, dropName: nameOf(drop) });
  toastNext(`Merged into ${details.name || nameOf(res.entry)}`);
  location.replace(W.familyHref(keep));
}

// --- wiring -------------------------------------------------------------------------------------
const draw = () => (section === 'dns' ? drawDns() : section === 'same' ? (pair ? drawPair() : drawPick()) : drawDetails());
let busy = false;
async function act(fn) {
  if (busy) return;
  if (isReadOnly()) { toast(`${readOnlyWhy()}: nothing is saved`); return; }
  busy = true;
  try { await fn(); } catch (e) { toast(e.message || String(e)); } finally { busy = false; }
}
function wire() {
  wireForm(screen, kit, { redraw: draw, onChange: (k) => { if (k === 'q') draw(); } });
  screen.addEventListener('click', (ev) => {
    const b = ev.target.closest('button'), d = b?.dataset;
    if (!d || !screen.contains(b)) return;
    if (d.href) location.href = d.href;
    else if ('cancel' in d) shellBack(section ? F.editHref(entry) : W.familyHref(entry));
    else if ('save' in d) act(section === 'dns' ? saveDns : saveDetails);
    else if ('archive' in d) act(archive);
    else if ('delete' in d) act(remove);
    else if ('notsame' in d) act(notSame);
    else if ('merging' in d) { form.merging = true; draw(); }
    else if ('stop' in d) { if (param('merge')) shellBack(F.sameHref(entry)); else { form.merging = false; draw(); } }
    else if (d.keep) { form.keep = d.keep; form.picks = {}; draw(); }
    else if (d.pick) { const at = d.pick.lastIndexOf('|'); form.picks[d.pick.slice(0, at)] = d.pick.slice(at + 1); draw(); }
    else if ('cards' in d) { form.cards = !form.cards; draw(); }
    else if ('domerge' in d) act(merge);
  });
}

async function main() {
  entry = await waitlistEntryRepo.getById(param('id'));
  const kennel = entry && await kennelRepo.getById(entry.kennel_id);
  if (!kennel) { paint(empty('user-round', 'That family isn’t in your records. They may have been deleted.')); return; }
  const [data, doNotSell] = await Promise.all([loadWaitlistTab(kennel), doNotSellRepo.getAll()]);
  ctx = { ...data, doNotSell };
  contact = ctx.contactsById.get(entry.contact_id) || null;
  form = section === 'dns' ? { reason: '' } : section === 'same' ? { q: '' } : M.detailsDraft(entry, contact);
  if (section === 'same' && param('with')) {
    const other = ctx.entries.find((e) => e.id === param('with') && e.id !== entry.id);
    if (!other) { header('Same family as'); paint(empty('user-round', 'That application isn’t in your records any more.')); return; }
    await preparePair(other);
  }
  kit = formKit(form, ui);
  if (section === 'dns') header('Add to Do not sell');
  else if (pair) header('Same family?', 'Two applications');
  else header(section === 'same' ? 'Same family as' : 'Their details');
  wire();
  draw();
}
main().catch((e) => {
  errorBox.hidden = false;
  errorBox.innerHTML = `<div class="stub-note warn">${icon('circle-alert')}<span>${esc(e.message || String(e))}</span></div>`;
});
