// waitlist.js — the Waitlist tab in the forest look (UI Redesign plan Phase 5, §5.10 batch A;
// the prototype's S.waitlist, S.wllist, S.wlapps, S.wlfees and S.unlinked). One kennel's list:
//   - the tab: Needs you, then what's selling (whose turn, who's next with Offer to them, a card
//     per litter), then tiles;
//   - ?s=list: everyone in groups, with search and filters, and Family pages only;
//   - ?s=apps: new applications, approved or declined here; ?s=fees: approved families whose fee
//     is due. Both close an application for a reason and reopen it for 7 days (§5.7 item 39);
//   - ?s=bought&id=<entry>&sale=<sale>: a family who bought and is still on the list (item 33);
//   - ?preview=<litter> reopens the picks preview; ?kennel=<id> shows that kennel's list.
// Its words and rules are data/waitlistTab.js, what it reads data/waitlistNeeds.js, every change
// data/waitlistActions.js. A family's row opens waitlist-entry.html. Pro and Demo (proPages.js).
import { loadWaitlistTab } from '../data/waitlistNeeds.js';
import { resolveWaitlistKennel } from '../data/waitlistKennel.js';
import * as W from '../data/waitlistTab.js';
import * as actions from '../data/waitlistActions.js';
import { contactMatches, contactMatchReason, privateName, publicName, publicSourceName, soonFamiliesForKennel, whelpNotes, waitlistLitters, nextTurnPrepassNote, describeOfferChanges } from '../data/waitlistRules.js';
import { offerSpecs, midTurn } from '../data/waitlistOutbox.js';
import { formQuestions } from '../data/waitlistForm.js';
import { programSuggestions, suggestionWhy } from '../data/programSuggest.js';
import { doNotSellRepo } from '../data/doNotSellRepo.js';
import { entryDoNotSellMatches, doNotSellWarning } from '../data/doNotSell.js';
import { applicationMatches } from '../data/applicationDuplicates.js';
import { creditsOf, feeCharge, allocateCredits } from '../data/receivedCredits.js';
import { PAYMENT_METHODS } from '../data/vocab.js';
import { dismiss } from '../data/nudgeState.js';
import { todayYMD } from '../data/dateUtils.js';
import { setWaitlistBadge } from '../data/settings.js';
import { isReadOnly, readOnlyWhy } from '../data/demoMode.js';
import { isWaitlistOnlineOffered } from '../data/cloud/cloudConfig.js';
import { openSoonNotice } from '../assets/waitlistUI.js';
import { offerEmails } from '../assets/waitlistEmailUI.js';
import { openPicksPreview, previewParam } from '../assets/picksPreviewModal.js';
import { esc, param } from '../assets/ui.js';
import { repaint } from '../assets/forestPaint.js';
import { icon } from '../assets/icon.js';
import { row, rows, empty, pill } from '../assets/forestRows.js';
import { createFilter } from '../assets/filterSheet.js';
import { ask } from '../assets/forestAsk.js';
import { menu } from '../assets/forestMenu.js';
import { toast, toastNext } from '../assets/forestToast.js';
import { redrawAppbar, shellBack } from '../nav.js';
// The sheet's code loads when one opens.
const formSheet = async (o) => (await import('../assets/forestSheet.js')).formSheet(o);

const screen = document.getElementById('screen');
const errorBox = document.getElementById('page-error');
const enc = encodeURIComponent;
const view = ['list', 'apps', 'fees', 'bought'].includes(param('s')) ? param('s') : 'hub';
const iconPill = ([t, tone, ic]) => (ic ? `<span class="pill ${esc(tone)}">${icon(ic)}${esc(t)}</span>` : pill([t, tone]));
const btnLink = (label, attr, ic) => `<button type="button" class="set-link" ${attr}>${icon(ic)}${esc(label)}</button>`;

let ctx = null;   // waitlistNeeds.loadWaitlistTab's, with { own, doNotSell }
let needs = [];
let filter = null;

function showError(msg) {
  errorBox.hidden = false;
  errorBox.innerHTML = `<div class="stub-note warn">${icon('circle-alert')}<span>${esc(msg)}</span></div>`;
}
const paint = (html) => repaint(screen, html);
// The band: the tab's own is in the HTML; a part names itself.
function header(title, sub = '', action = null) {
  const d = screen.dataset;
  Object.assign(d, { shellTitle: title, shellSub: sub });
  if (view !== 'hub') {
    d.shellIcon = 'none';
    delete d.shellMore; delete d.shellAction; delete d.shellActionGo; delete d.shellActionLabel;
  }
  if (action) Object.assign(d, action);
  document.title = `${title} — KennelOS`;
  redrawAppbar();
}
const url = (page, q = '') => `${page}?kennel=${enc(ctx.kennel.id)}${q}`;
const part = (s, q = '') => url('waitlist.html', `&s=${s}${q}`);
const entryOf = (id) => ctx.entries.find((e) => e.id === id) || null;
const litterOf = (id) => ctx.litters.find((l) => l.id === id) || null;
const name = (e) => W.nameOf(ctx, e);
const setsKennel = () => (ctx.own.length > 1 ? ctx.kennel.kennel_name : '');

async function load() {
  const { kennel, own } = await resolveWaitlistKennel(param('kennel') || ctx?.kennel.id);
  if (!kennel) return null;
  const [data, doNotSell] = await Promise.all([loadWaitlistTab(kennel), doNotSellRepo.getAll()]);
  return { ...data, own, doNotSell };
}
async function refresh() {
  ctx = await load();
  if (ctx) {
    needs = W.needsYou(ctx);
    // The badge is for the kennel she's switched to; another's list doesn't change it.
    const shown = await resolveWaitlistKennel(null);
    if (shown.kennel?.id === ctx.kennel.id) setWaitlistBadge(needs.length, todayYMD());
  }
  draw();
}

// --- the tab ------------------------------------------------------------------------------------
const goTo = (go) => {
  const [k, a, b] = go.split(':');
  if (k === 'next') { const el = document.getElementById(`next-${a}`); el?.scrollIntoView({ behavior: 'smooth', block: 'center' }); el?.querySelector('.primary-btn')?.focus({ preventScroll: true }); return; }
  location.href = k === 'bought' ? part('bought', `&id=${enc(a)}&sale=${enc(b)}`) : part(k);
};
function sellHtml(c) {
  const p = c.picks;
  return `<section class="card sell-card">
    <div class="sell-top"><b>${esc(c.name)}</b>${pill(c.pill)}</div>
    <div class="hub-line">${esc(c.line)}</div>
    ${c.pct == null ? '' : `<div class="progress" aria-hidden="true"><span style="width:${c.pct}%"></span></div>`}
    <div class="pups-strip">${c.pups.map((d) => `<button type="button" class="pill ${esc(d.pill[1])}" data-href="dog.html?id=${enc(d.id)}" style="border:0;cursor:pointer">${esc(d.name)} · ${esc(d.pill[0])}</button>`).join('')}</div>
    <div class="rows" style="margin:0 -14px -12px">${p.open ? row({ icon: p.icon, title: p.title, sub: p.sub, attr: `data-openpicks="${esc(c.litter.id)}"` }) : row({ icon: p.icon, title: p.title, sub: p.sub, href: `litter.html?id=${enc(c.litter.id)}&s=picks` })}</div>
  </section>`;
}
function sellingHtml() {
  const cards = W.sellCards(ctx);
  if (!cards.length) return '';
  const turns = W.turnsNow(ctx), starters = W.canStart(ctx);
  const turnRow = (t) => { const e = entryOf(t.entry_id); return row({ icon: t.offers.some((o) => o.chosen_dog_id) ? 'wallet' : 'clock', tone: 'amber', title: `${name(e)}’s turn`, sub: turns.length > 1 ? `${W.turnCovers(ctx, t)} · ${W.turnLine(ctx, t)}` : W.turnLine(ctx, t), href: e ? W.familyHref(e) : '' }); };
  const several = cards.filter((c) => c.litter.picks_opened_date).length > 1;
  const turnHtml = turns.length > 1
    ? `<section class="card"><div class="section-h"><h2>${icon('clock')}Deciding now</h2><span class="fcount">${turns.length}</span></div><div class="rows">${turns.map(turnRow).join('')}</div></section>`
    : turns.length && several ? rows([turnRow(turns[0])]) : '';
  const startHtml = starters.map((n, i) => {
    const c = W.startCard(ctx, n), place = W.listRows(ctx).find((r) => r.entry.id === n.entry.id)?.no;
    const note = nextTurnPrepassNote(n.entry, n.litters, { offers: ctx.offers, config: ctx.config, program: ctx.programs.get(n.entry.waitlist_program_id) || null, litterOf: (l) => W.litterName(ctx, l) });
    const now = turns.length > 0 || i > 0;
    return `<section class="card app-card" id="next-${esc(n.entry.id)}"><div class="sell-top"><b>${now ? 'Can start now' : 'Next turn'}: ${esc(c.name)}</b>${place ? pill([`#${place}`, 'blue']) : ''}</div><div class="hub-line">${esc(c.line)}</div>
      ${note ? `<div class="stub-note">${icon('info')}<span>${esc(note)}</span></div>` : ''}
      <button type="button" class="primary-btn" data-offer="${esc(n.entry.id)}|${esc(n.litters[0].litter.id)}">${icon('send')}Offer to them</button></section>`;
  }).join('');
  return `<div class="group-label">Selling now</div>${turnHtml}${startHtml}${cards.map(sellHtml).join('')}`;
}
function tilesHtml() {
  const all = W.listRows(ctx);
  // A placed family keeps their number until the pup goes home; here they count as placed.
  const waiting = all.filter((r) => r.group === 'active' && r.entry.status !== 'placed').length;
  const placed = ctx.entries.filter((e) => e.status === 'placed' && !e.off_list && !e.is_archived).length;
  const next = W.nextExpected(ctx);
  const programs = [...ctx.programs.values()].filter((p) => !p.is_archived).map((p) => p.name);
  const c = ctx.config;
  const list = [
    [part('list'), 'users', 'The list', `${waiting} waiting · ${placed} placed`],
    ...(next ? [[`litter.html?id=${enc(next.id)}&s=picks`, 'eye', `Next: ${W.litterName(ctx, next)}`, next.whelp_date ? `Due ${W.say(next.whelp_date)} · who’s in line` : 'Who’s in line']] : []),
    ['sale.html?new=1', 'tag', 'Add sale', 'Any pup, any buyer'],
    [url('waitlist-programs.html'), 'award', 'Programs', programs.length ? programs.slice(0, 2).join(' · ') + (programs.length > 2 ? ` and ${programs.length - 2} more` : '') : 'Military, returning families'],
    [url('waitlist-publish.html'), 'globe', isWaitlistOnlineOffered() ? 'Family pages' : 'Public list', c.online ? 'Online · status pages on' : 'Show families where they stand'],
    [`kennel.html?id=${enc(ctx.kennel.id)}#waitlist-settings`, 'settings', 'Waitlist settings', `${c.respond_days} day${Number(c.respond_days) === 1 ? '' : 's'} a turn · ${c.max_passes} pass${Number(c.max_passes) === 1 ? '' : 'es'}`]
  ];
  return `<div class="sec-grid">${list.map(([href, ic, t, s]) => `<button type="button" class="sec-tile" data-href="${esc(href)}">${icon(ic)}<b>${esc(t)}</b><span>${esc(s)}</span></button>`).join('')}</div>`;
}
function drawHub() {
  header('Waitlist', setsKennel(), { shellActionGo: `pages/${url('waitlist-add.html')}` });
  if (!ctx.entries.length) {
    paint(`${empty('list-ordered', 'Put your buyers in line, and every pup has a family waiting.', { btn: 'Add family', href: url('waitlist-add.html') })}
      ${btnLink('Set up your waitlist with Kels', `data-href="kels.html?task=waitlist-setup&kennel=${enc(ctx.kennel.id)}"`, 'sparkles')}${sellingHtml()}${tilesHtml()}`);
    return;
  }
  paint(`<section class="card"><div class="section-h"><h2>${icon('bell-ring')}Needs you</h2><span class="fcount">${needs.length}</span></div>
      <div class="rows">${needs.map((n) => row({ icon: n.icon, tone: n.tone, title: n.title, sub: n.sub, ...(n.href ? { href: n.href } : { attr: `data-need="${esc(n.go || '')}"` }) })).join('') || '<p class="lede" style="padding:4px 14px 12px">Nothing waiting on you.</p>'}</div></section>
    ${sellingHtml()}${tilesHtml()}`);
}

// --- The list -----------------------------------------------------------------------------------
function drawList() {
  header('The list', setsKennel() || 'One list across litters', { shellAction: 'Add', shellActionLabel: 'Add family', shellActionGo: `pages/${url('waitlist-add.html')}` });
  const all = W.listRows(ctx);
  if (!filter) filter = createFilter({ key: 'waitlist', def: W.listFilterDef(ctx), onChange: drawList });
  filter.setSheetItems(() => all);
  const shown = filter.apply(all);
  const groups = W.GROUPS.map((g) => {
    const list = shown.filter((r) => r.group === g);
    return list.length ? `<section class="card"><div class="section-h"><h2>${esc(W.GROUP_LABEL[g])}</h2><span class="fcount">${list.length}</span></div><div class="rows">${list.map((r) => row({ title: `${r.no ? `#${r.no} ` : ''}${r.name}`, extra: r.pills.map(iconPill).join(''), sub: r.line, href: W.familyHref(r.entry) })).join('')}</div></section>` : '';
  }).join('');
  const pages = W.pageOnly(ctx);
  const pg = pages.length ? `<section class="card"><div class="section-h"><h2>Family pages only</h2><span class="fcount">${pages.length}</span></div><div class="rows">${pages.map((r) => row({ title: r.name, extra: pill(['Not on the list', 'gray']), sub: r.line, href: W.familyHref(r.entry) })).join('')}</div></section>` : '';
  const none = all.length ? '<p class="lede">No families match.</p>' : empty('users', 'Nobody on the list yet.', { btn: 'Add family', href: url('waitlist-add.html') });
  paint(`${all.length ? filter.barHtml({ shown: shown.length, total: all.length, placeholder: 'Search families' }) : ''}${groups || none}${pg}`);
}

// --- Applications -------------------------------------------------------------------------------
const suggestion = (e) => programSuggestions(e, formQuestions(ctx.config), ctx.programs)[0] || null;
const dnsOf = (e) => entryDoNotSellMatches(e, ctx.doNotSell);
const closedHtml = (from) => {
  const l = W.closedLately(ctx, from);
  return l.length ? `<div class="group-label">Closed this week</div><section class="card"><div class="rows">${l.map((x) => `<div class="row" style="cursor:default"><span class="row-main"><span class="row-t">${esc(name(x.entry))}</span><span class="row-s">${esc(x.line)}</span></span><button type="button" class="btn-2" style="width:auto;padding:8px 12px" data-reopen="${esc(x.entry.id)}">Reopen</button></div>`).join('')}</div></section>` : '';
};
function appHtml(e) {
  const s = suggestion(e), dns = dnsOf(e), quote = W.appQuote(e);
  const dup = applicationMatches(e, ctx.entries, { contactsById: ctx.contactsById, dismissed: ctx.samePair })[0];
  const prog = ctx.programs.get(e.waitlist_program_id);
  const waived = s && Number(s.program.fee_override) === 0 && s.program.fee_override !== null && s.program.fee_override !== '';
  return `<section class="card app-card">
    <div class="sell-top"><b>${esc(name(e))}</b>${e.applied_date ? pill([`Applied ${W.say(e.applied_date)}`, 'violet']) : ''}${e.fee_paid_online?.date ? pill(['Fee paid online', 'green']) : ''}${prog ? iconPill([prog.name, 'violet', 'award']) : ''}${s ? iconPill([`${s.program.name}?`, 'violet', 'award']) : ''}${dup ? pill([dup.strength === 'certain' ? 'Likely applied twice' : 'Maybe applied twice', 'amber']) : ''}</div>
    <div class="hub-line">${esc([W.wantsLine(ctx, e), e.application?.heard_from].filter(Boolean).join(' · '))}</div>
    ${dns.length ? `<div class="stub-note warn">${icon('ban')}<span>${esc(doNotSellWarning(dns))}</span></div>` : ''}
    ${quote ? `<div class="quote">${esc(quote)}</div>` : ''}
    ${s ? `<div class="stub-note">${icon('award')}<span><b>Add to ${esc(s.program.name)}?</b> ${esc(suggestionWhy(s))}${waived ? ' Its fee is waived.' : ''} <button type="button" class="link" data-prog="yes|${esc(e.id)}|${esc(s.program.id)}">Add them</button> · <button type="button" class="link" data-prog="no|${esc(e.id)}|${esc(s.program.id)}">No</button></span></div>` : ''}
    <div class="actions-2"><button type="button" class="btn-2" data-decline="${esc(e.id)}">${icon('x')}Decline</button><button type="button" class="primary-btn" data-approve="${esc(e.id)}">${icon('check')}Approve</button></div>
    ${btnLink('Their page and full application', `data-href="${esc(W.familyHref(e))}"`, 'user-round')}
    ${btnLink('They withdrew', `data-withdrew="${esc(e.id)}"`, 'x')}
  </section>`;
}
function drawApps() {
  const apps = W.applications(ctx);
  header('Applications', `${apps.length} to review`);
  paint(`${apps.map(appHtml).join('') || empty('inbox', 'No applications waiting.')}${closedHtml('applied')}`);
}

// --- Fees due -----------------------------------------------------------------------------------
function drawFees() {
  header('Fees due', setsKennel());
  const due = W.feesDue(ctx);
  const card = due.length ? `<section class="card"><div class="rows">${due.map((e) => `<div class="row" style="cursor:default"><span class="row-ic amber">${icon('wallet')}</span><span class="row-main"><span class="row-t">${esc(name(e))}</span><span class="row-s">${esc(W.feeLine(ctx, e))}</span></span><button type="button" class="primary-btn" style="width:auto;padding:8px 12px" data-fee="${esc(e.id)}">${e.fee_amount == null ? 'Add to the list' : 'Fee received'}</button></div>`).join('')}</div></section>
    <p class="lede">A family's place starts when you mark the fee received. They join at the end of the list.</p>
    ${due.map((e) => btnLink(`Close ${name(e)}’s application`, `data-close="${esc(e.id)}"`, 'x')).join('')}` : empty('wallet', 'No fees waiting.');
  paint(`${card}${closedHtml('approved')}`);
}

// --- a family who bought and is still on the list (item 33) --------------------------------------
function boughtNow() {
  const x = W.bought(ctx).find((b) => b.entry.id === param('id') && b.sale.id === param('sale'));
  return x || null;
}
function drawBought() {
  const x = boughtNow();
  if (!x) { header('Already bought'); paint(empty('link', 'Nothing left to settle here.')); return; }
  const { entry: e, sale } = x, pup = W.dogOf(ctx, sale.dog_id), who = name(e);
  const litter = pup?.litter_id ? litterOf(pup.litter_id) : null;
  const no = W.listRows(ctx).find((r) => r.entry.id === e.id)?.no;
  header(`${who} bought ${W.pupName(ctx, sale.dog_id)}`, e.status === 'active' ? 'Still on the list' : 'Application still open');
  const buyer = ctx.contactsById.get(sale.buyer_contact_id)?.name || who;
  paint(`<section class="card hub-head"><div class="hub-reg">${esc([W.pupName(ctx, sale.dog_id), litter && W.litterName(ctx, litter)].filter(Boolean).join(' · '))}</div>
      <div class="hub-line">${icon('tag')}${esc(`Sold to ${buyer}${sale.sale_date ? ` on ${W.say(sale.sale_date)}` : ''}`)}</div>
      <div class="hub-line">${icon('list-ordered')}${esc([no && `#${no} on the list`, e.applied_date && `applied ${W.say(e.applied_date)}`].filter(Boolean).join(', ') || 'Application open')}</div></section>
    <p class="lede">Link them: they’re placed with ${esc(W.pupName(ctx, sale.dog_id))}, and any turn or pick they hold ends without counting as a pass. Everyone behind them moves up.</p>
    <div class="actions-2"><button type="button" class="btn-2" data-notsame>Not the same family</button><button type="button" class="primary-btn" data-linkthem>${icon('link')}Link them</button></div>
    ${x.page ? rows([row({ icon: 'globe', title: 'Family page only', sub: `Off the list, with a status page for ${W.pupName(ctx, sale.dog_id)}: pickup, extras, your messages`, attr: 'data-pageonly' })]) : ''}
    ${rows([row({ icon: 'user-round', title: 'Their page', sub: who, href: W.familyHref(e) }), row({ icon: 'tag', title: 'The sale', sub: W.pupName(ctx, sale.dog_id), href: `sale.html?id=${enc(sale.id)}` })])}`);
}

function draw() {
  if (!ctx) { header('Waitlist'); paint(empty('house', 'Set up your kennel first.', { btn: 'Set up your kennel', href: 'kennels.html' })); return; }
  ({ hub: drawHub, list: drawList, apps: drawApps, fees: drawFees, bought: drawBought })[view]();
}

// --- what she does ------------------------------------------------------------------------------
const say = (title, lines) => ask({ title, text: lines, ok: 'OK', no: '' });
const changeWords = { nameOf: (id) => name(entryOf(id)), litterOf: (id) => W.litterName(ctx, litterOf(id)), fmtDate: W.day };

// Approving asks only what needs her answer (item 36): someone she already has who may be them,
// a private listing they asked for, a Do not sell match. With none of those it's one tap.
async function approve(e) {
  const matches = e.contact_id ? [] : contactMatches(e.application || {}, ctx.contacts.filter((c) => !c.is_archived));
  const asksPrivate = actions.hasPendingRequest(e, 'private_request');
  const dns = dnsOf(e), full = publicSourceName(e, ctx.contactsById.get(e.contact_id));
  let given = { date: ctx.today, contactId: null };
  if (matches.length || asksPrivate || dns.length) {
    const programs = [...ctx.programs.values()].filter((p) => !p.is_archived || p.id === e.waitlist_program_id);
    const why = (m) => `${contactMatchReason(m)}${m.contact.email ? ` · ${m.contact.email}` : ''}`;
    given = await formSheet({
      title: `Approve ${name(e)}?`, ok: 'Approve',
      state: { who: matches[0]?.strength === 'certain' ? matches[0].contact.id : matches.length ? '' : 'new', priv: '', program: e.waitlist_program_id || '', on: ctx.today },
      body: (k) => `${dns.length ? `<div class="stub-note warn">${icon('ban')}<span>${esc(doNotSellWarning(dns))}</span></div>` : ''}
        ${matches.length ? k.formCard('', k.fChips('who', matches.length === 1 ? `${matches[0].contact.name}: ${why(matches[0])}` : 'Someone you already have?', [...matches.slice(0, 4).map((m) => [m.contact.id, matches.length === 1 ? `Use ${m.contact.name}` : `${m.contact.name} (${contactMatchReason(m).toLowerCase()})`]), ['new', 'Someone new']])) : ''}
        ${asksPrivate ? k.formCard('', k.fChips('priv', 'They asked to be listed privately', [['yes', `List as ${privateName(full)}`], ['no', `List as ${publicName(full)}`]])) : ''}
        ${k.formCard('', `${k.fSel('program', 'Program', [['', 'None'], ...programs.map((p) => [p.id, p.name])])}${k.fIn('on', 'Approved on', { type: 'date' })}`)}`,
      run: (f) => {
        if (matches.length && !f.who) throw new Error('Pick who they are, or Someone new.');
        if (asksPrivate && !f.priv) throw new Error('Choose how they’re listed.');
        return { date: f.on || ctx.today, contactId: f.who === 'new' ? null : f.who, programId: f.program || null, ...(asksPrivate ? { privateListing: f.priv === 'yes' } : {}) };
      }
    });
    if (!given) return;
  }
  const saved = await actions.approve(e.id, given);
  await refresh();
  toast(saved.status === 'active' ? `${name(saved)} is on the list${numberOf(saved)}` : saved.fee_amount == null ? `Approved. Add ${name(saved)} to the list from Fees due.` : `Approved. ${W.money(saved.fee_amount)} fee due${saved.fee_due_date ? ` ${W.day(saved.fee_due_date)}` : ''}.`);
  await offerEmails([{ entryId: e.id, kind: saved.status === 'active' ? 'on_list' : 'approved', extra: {} }]);
}
const numberOf = (e) => { const n = W.listRows(ctx).find((r) => r.entry.id === e.id)?.no; return n ? `: #${n}` : ''; };

async function feeReceived(e) {
  const noFee = e.fee_amount == null;
  const part = noFee ? 0 : allocateCredits(creditsOf(e), feeCharge({ ...e, fee_received_date: null })).byKey.fee || 0;
  const covered = part > 0 && part >= Number(e.fee_amount);
  const done = await formSheet({
    title: noFee ? `Add ${name(e)} to the list?` : `${name(e)} · fee received`, ok: noFee ? 'Add to the list' : 'Fee received',
    state: { date: covered ? creditsOf(e)[0]?.date || ctx.today : ctx.today, amount: noFee ? '' : String(e.fee_amount), how: '', ref: '' },
    body: (k) => {
      const at = W.placeIfJoined({ ...ctx, entries: ctx.entries.filter((x) => x.id !== e.id) }, { programId: e.waitlist_program_id, date: k.state.date || ctx.today });
      return k.formCard('', `${noFee ? '' : k.fChips('how', 'Method', PAYMENT_METHODS, { toggle: true })}<div class="dates">${k.fIn('date', 'Date', { type: 'date' })}${noFee ? '' : k.fIn('amount', 'Amount ($)', { type: 'number' })}</div>
        ${noFee ? '' : k.fIn('ref', 'Reference', { ph: 'Check number, note' })}
        ${part ? `<p class="f-hint">${esc(W.money(part))} of it is covered by what they already paid you.</p>` : ''}
        <p class="f-hint">Position on receipt: #${at}</p>`);
    },
    run: (f) => actions.feeReceived(e.id, noFee ? { date: f.date || ctx.today, amount: null } : { date: f.date || ctx.today, amount: f.amount, method: f.how, reference: f.ref.trim(), creditAmount: part })
  });
  if (!done) return;
  await refresh();
  toast(`${name(done)} is on the list${numberOf(done)}`);
  await offerEmails([{ entryId: e.id, kind: 'on_list', extra: {} }]);
}

async function close(e, how) {
  if (how === 'decline') await actions.decline(e.id);
  else if (how === 'expire') await actions.markFeeExpired(e.id);
  else await actions.withdraw(e.id, { byBreeder: true });
  await refresh();
  toast('Closed. Reopen it here for 7 days.');
  if (how === 'decline') await offerEmails([{ entryId: e.id, kind: 'declined', extra: {} }]);
}
async function askClose(e) {
  const how = await menu({ title: `Close ${name(e)}’s application?`, rows: [
    { value: 'expire', icon: 'clock', title: 'The fee never came', sub: 'Reopen it within 7 days, or they apply again' },
    { value: 'withdraw', icon: 'user-round', title: 'They withdrew', sub: 'They told you they no longer want a place' }
  ] });
  if (how) await close(e, how);
}
async function reopen(e) {
  if (e.status === 'declined') await actions.undoDecline(e.id);
  else if (e.status === 'expired') await actions.undoExpire(e.id);
  else await actions.undoWithdrawal(e.id);
  await refresh();
  toast(`${name(e)}’s application is open again`);
}

// Offers the next turn: the family she tapped when turns run at the same time, else whoever is
// next; opening picks goes through the preview first.
async function afterTurn(turn) {
  const lines = describeOfferChanges({ auto_passed: turn?.auto_passed || [] }, changeWords);
  if (!turn || turn.none) { await say('No turn offered', [...lines, W.turnsNow(ctx).length ? 'Another family is deciding, so this waits for the next turn.' : 'Nobody on the list matches a pup that’s open.']); return; }
  const all = [turn, ...(turn.more || [])];
  const until = (t) => [W.day(t.respond_by_date), t.respond_by_time].filter(Boolean).join(', ');
  await say(all.length > 1 ? 'Turns offered' : turn.joined ? 'Added to their turn' : 'Turn offered', [...lines, ...all.map((t) => `${name(entryOf(t.entry_id))}: ${(t.litter_ids || []).map((id) => W.litterName(ctx, litterOf(id))).join(', ')}. ${t.joined ? 'Their deadline' : 'Answer and deposit'} by ${W.answerBy(t) || until(t)}.`)]);
  await offerEmails(offerSpecs({ next: turn, offered: (turn.more || []).filter((t) => !t.joined) }));
}
async function offer(entryId, litterId) {
  const turn = ctx.config.turns_at_once ? await actions.offerTo(litterId, entryId) : await actions.offerNext(litterId);
  await refresh();
  await afterTurn(turn);
  await refresh();
}
async function preview(litterId) {
  const res = await openPicksPreview({ litterId });
  await refresh();
  if (res) { await afterTurn(res.turn); await refresh(); }
}

async function settleBought(what) {
  const x = boughtNow();
  if (!x) return;
  const { entry: e, sale } = x, pup = W.pupName(ctx, sale.dog_id), who = name(e);
  if (what === 'no') { dismiss(W.boughtKey(e.id, sale.id)); toastNext('Put away'); shellBack(url('waitlist.html')); return; }
  if (what === 'link') {
    if (!(await ask({ title: 'Link them?', text: `${who} comes off the list as placed with ${pup}.`, ok: 'Link them' }))) return;
    const r = await actions.linkSaleToFamily(e.id, sale.id, { date: ctx.today });
    const lines = describeOfferChanges(r.released || {}, changeWords);
    if (lines.length) { await say(`${who} is placed with ${pup}`, lines); await offerEmails(offerSpecs(r.released)); }
    toastNext(`${who} is placed with ${pup}`);
  } else {
    const credit = Number(e.fee_amount) > 0 && e.fee_received_date && e.fee_credit_policy === 'credited_to_purchase';
    if (!(await ask({ title: 'Family page only?', text: [`${who} comes off the list and keeps a status page for ${pup}. To wait for another pup later, they apply again.`, credit ? `Their ${W.money(e.fee_amount)} fee comes off ${pup}’s price. If the sale already allows for it, change the fee on their page first.` : ''], ok: 'Take them off the list' }))) return;
    await actions.familyPageFromListEntry(e.id, sale.id);
    toastNext(`${who}: family page only`);
  }
  shellBack(url('waitlist.html'));
}

// "It's almost your turn": every live litter of this kennel at once.
function almostYourTurn() {
  const live = waitlistLitters(ctx.kennel, ctx.litters);
  const opts = { today: ctx.today, config: ctx.config, programsById: ctx.programs };
  openSoonNotice({
    kennel: ctx.kennel, config: ctx.config, contactsById: ctx.contactsById,
    rows: soonFamiliesForKennel(ctx.entries, ctx.offers, live, ctx.dogs, ctx.sales, opts),
    litterLabelOf: (r) => r.litters.map((x) => `${W.litterName(ctx, x.litter)}: #${x.soonPosition} in line`).join(' · '),
    litterIdsOf: (r) => r.litters.map((x) => x.litter.id),
    whelp: live.flatMap((l) => whelpNotes(ctx.entries, l, ctx.dogs, ctx.sales, opts).filter((w) => w.kind === 'review' || !midTurn(ctx.offers, w.entry.id)).map((w) => ({ ...w, litterIds: [l.id] })))
  });
}
document.addEventListener('kennelos:shell-more', async () => {
  if (!ctx) return;
  const k = enc(ctx.kennel.id);
  const pick = await menu({ title: 'More', rows: [
    { value: 'soon', icon: 'message-square-text', title: 'Almost your turn', sub: 'Tell the families coming up' },
    { value: url('waitlist-form.html'), icon: 'file-pen-line', title: 'Application form', sub: 'Your questions, and the link to share' },
    { value: `kels.html?task=${ctx.entries.length ? 'waitlist-review' : 'waitlist-setup'}&kennel=${k}`, icon: 'sparkles', title: ctx.entries.length ? 'Go through it with Kels' : 'Set up with Kels', sub: ctx.entries.length ? 'One thing at a time' : 'She asks, you answer' },
    ...(ctx.entries.length ? [{ value: `kels.html?task=waitlist-setup&kennel=${k}`, icon: 'settings', title: 'Set up with Kels', sub: 'Your fee, offers and going online' }] : []),
    ...ctx.own.filter((o) => o.id !== ctx.kennel.id).map((o) => ({ value: `waitlist.html?kennel=${enc(o.id)}`, icon: 'house', title: o.kennel_name, sub: 'Its waitlist' }))
  ] });
  if (pick === 'soon') almostYourTurn();
  else if (pick) location.href = pick;
});

// --- wiring ---------------------------------------------------------------------------------------
let busy = false;
async function act(fn) {
  if (busy) return;
  if (isReadOnly()) { toast(`${readOnlyWhy()}: nothing is saved`); return; }
  busy = true;
  try { await fn(); } catch (e) { toast(e.message || String(e)); } finally { busy = false; }
}
screen.addEventListener('click', (ev) => {
  if (!ctx && !ev.target.closest('[data-href]')) return;
  if (view === 'list' && filter?.handle(ev)) return;
  const b = ev.target.closest('button');
  if (!b || !screen.contains(b)) return;
  const d = b.dataset;
  if (d.href) location.href = d.href;
  else if (d.need) goTo(d.need);
  else if (d.openpicks) (isReadOnly() ? openPicksPreview({ litterId: d.openpicks }) : act(() => preview(d.openpicks)));
  else if (d.offer) act(() => offer(...d.offer.split('|')));
  else if (d.approve) act(() => approve(entryOf(d.approve)));
  else if (d.decline) act(() => close(entryOf(d.decline), 'decline'));
  else if (d.withdrew) act(() => close(entryOf(d.withdrew), 'withdraw'));
  else if (d.close) act(() => askClose(entryOf(d.close)));
  else if (d.reopen) act(() => reopen(entryOf(d.reopen)));
  else if (d.fee) act(() => feeReceived(entryOf(d.fee)));
  else if (d.prog) {
    const [yes, id, pid] = d.prog.split('|');
    act(async () => { await (yes === 'yes' ? actions.addSuggestedProgram(id, pid) : actions.declineSuggestedProgram(id, pid)); await refresh(); toast(yes === 'yes' ? `Added to ${ctx.programs.get(pid)?.name || 'the program'}` : 'Left out of it'); });
  } else if ('notsame' in d) act(() => settleBought('no'));
  else if ('linkthem' in d) act(() => settleBought('link'));
  else if ('pageonly' in d) act(() => settleBought('page'));
});
screen.addEventListener('input', (ev) => { if (view === 'list') filter?.handle(ev); });

refresh().then(async () => {
  // Back from fixing a family or a pup the picks preview linked to: reopen it.
  const again = view === 'hub' && ctx && previewParam();
  const l = again && litterOf(again);
  if (l && l.kennel_id === ctx.kennel.id) await (isReadOnly() ? openPicksPreview({ litterId: l.id }) : act(() => preview(l.id)));
}).catch((e) => showError(e.message || String(e)));
