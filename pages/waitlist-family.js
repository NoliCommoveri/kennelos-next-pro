// waitlist-family.js — a waitlist family's own page in the forest look (UI Redesign plan Phase 5,
// §5.10 batch B, piece 1; the prototype's S.person and its Application section):
//   - waitlist-family.html?id=: where they stand, what needs an answer, a tile per part, and
//     their other times on the list;
//   - &s=application: what they asked for and answered, with Approve and Decline while it's new;
//   - &s=offers: Offers & passes (assets/familyOffersScreen.js, loaded only then);
//   - &s=fee, &s=feeedit, &s=credit: their fee and credits (assets/familyFeeScreen.js, the same).
// Its words and rules are data/familyHub.js; approving is assets/applicationAnswers.js, shared
// with the Waitlist tab, and changing it is waitlist-application.js. Edit on the page itself is
// waitlist-details.js. Parts batch B hasn't rebuilt yet open waitlist-entry.html.
// Pro and Demo (proPages.js); the Demo changes nothing.
import { waitlistEntryRepo } from '../data/waitlistEntryRepo.js';
import { kennelRepo } from '../data/kennelRepo.js';
import { pairingRepo } from '../data/pairingRepo.js';
import { litterRepo } from '../data/litterRepo.js';
import { eventRepo } from '../data/eventRepo.js';
import { doNotSellRepo } from '../data/doNotSellRepo.js';
import { loadWaitlistTab } from '../data/waitlistNeeds.js';
import * as W from '../data/waitlistTab.js';
import * as F from '../data/familyHub.js';
import * as actions from '../data/waitlistActions.js';
import { familyDetails, isFamilyPageOnly } from '../data/waitlistRules.js';
import { creditSale } from '../data/familyExtras.js';
import { getEntryCredit, getSaleStatement } from '../data/incomeView.js';
import { goHomeText } from '../data/goHome.js';
import { doNotSellWarning } from '../data/doNotSell.js';
import { isWaitlistOnlineOffered } from '../data/cloud/cloudConfig.js';
import { editionFlags } from '../data/editionConfig.js';
import { isReadOnly, readOnlyWhy } from '../data/demoMode.js';
import { CLOUD_DATA_CHANGED_EVENT } from '../data/settings.js';
import { applicationAnswers } from '../assets/applicationAnswers.js';
import { offerEmails } from '../assets/waitlistEmailUI.js';
import { esc, param } from '../assets/ui.js';
import { repaint } from '../assets/forestPaint.js';
import { icon } from '../assets/icon.js';
import { row, rows, pill } from '../assets/forestRows.js';
import { toast } from '../assets/forestToast.js';
import { redrawAppbar } from '../nav.js';

const screen = document.getElementById('screen');
const errorBox = document.getElementById('page-error');
const FEE = ['fee', 'feeedit', 'credit'];
const section = ['application', 'offers', ...FEE].includes(param('s')) ? param('s') : null;
const onFee = FEE.includes(section);
const paint = (html) => repaint(screen, html);
const iconPill = ([t, tone, ic]) => (ic ? `<span class="pill ${esc(tone)}">${icon(ic)}${esc(t)}</span>` : pill([t, tone]));
const line = (ic, t) => (t ? `<div class="hub-line">${ic ? icon(ic) : ''}${esc(t)}</div>` : '');
const facts = (pairs) => `<dl class="facts">${pairs.map(([k, v]) => `<div class="fact"><dt>${esc(k)}</dt><dd>${esc(v).replace(/\n/g, '<br>')}</dd></div>`).join('')}</dl>`;

let ctx = null;   // waitlistNeeds.loadWaitlistTab's, with { doNotSell, pairings, allLitters }
let entry = null;
let sale = null;  // { sale, home, owed } for the pup they bought or picked
let credit = 0, alloc = null; // what's left of their credits, and what each has paid
let busy = false; // a change is being saved
const answers = applicationAnswers({ ctx: () => ctx, refresh: () => refresh() });

function showError(msg) {
  errorBox.hidden = false;
  errorBox.innerHTML = `<div class="stub-note warn">${icon('circle-alert')}<span>${esc(msg)}</span></div>`;
}

async function loadSale() {
  const s = creditSale(entry, ctx.sales, ctx.offers, ctx.entries);
  if (!s) return null;
  const pup = W.dogOf(ctx, s.dog_id);
  const [st, events] = await Promise.all([getSaleStatement(s, { today: ctx.today }).catch(() => null), pup ? eventRepo.getForSubject('dog', pup.id) : []]);
  return { sale: s, owed: st?.statement ? st.statement.remaining || 0 : null, home: goHomeText({ sale: s, events, litter: ctx.litters.find((l) => l.id === pup?.litter_id), today: ctx.today, fmt: W.say }) };
}
/** Reads everything again; false when the family isn't in the records. */
async function load() {
  const found = await waitlistEntryRepo.getById(param('id'));
  const kennel = found && await kennelRepo.getById(found.kennel_id);
  if (!kennel) return false;
  const onOffers = section === 'offers';
  const [data, doNotSell, pairings, allLitters] = await Promise.all([loadWaitlistTab(kennel), doNotSellRepo.getAll(),
    onOffers || (found.prepasses || []).some((p) => p.pairing_id) ? pairingRepo.getAll({ includeArchived: true }) : [],
    onOffers ? litterRepo.getAll({ includeArchived: true }) : null]);
  ctx = { ...data, doNotSell, pairings, allLitters };
  entry = found;
  if (section !== 'application') {
    [sale, alloc] = await Promise.all([section && !onFee ? null : loadSale(), getEntryCredit(found.id).then((c) => c.credit)]);
    credit = alloc?.remaining || 0;
  }
  return true;
}
function header(title, sub, action, go) {
  Object.assign(screen.dataset, { shellTitle: title, shellSub: sub });
  delete screen.dataset.shellAction; // the fee's Edit comes and goes with its state
  if (go) Object.assign(screen.dataset, { shellAction: 'Edit', shellActionIcon: 'pencil', shellActionLabel: action, shellActionGo: `pages/${go}` });
  document.title = `${title}${section ? ` · ${sub}` : ''} — KennelOS`;
  redrawAppbar();
}
function dnsHtml() {
  const hits = answers.dnsOf(entry);
  return hits.length ? `<div class="stub-note warn">${icon('ban')}<span>${esc(doNotSellWarning(hits))} <button type="button" class="link" data-href="do-not-sell.html">View</button></span></div>` : '';
}

// --- the page -----------------------------------------------------------------------------------
function drawHub() {
  const e = entry, who = familyDetails(e, ctx.contactsById.get(e.contact_id));
  header(W.nameOf(ctx, e), isFamilyPageOnly(e) ? 'Family page' : 'Waitlist family', 'Edit their details', F.editHref(e));
  const place = F.placeFor(ctx, e), pup = sale && W.pupName(ctx, sale.sale.dog_id);
  const wait = F.waitingFor(ctx, e), others = F.otherTimes(ctx, e);
  const tiles = F.tilesFor(ctx, e, { sale, online: Boolean(e.status_token && ctx.config.online && isWaitlistOnlineOffered()), invoicing: editionFlags.invoicing });
  paint(`${dnsHtml()}<section class="card hub-head"><div class="hub-pills">${F.pillsFor(ctx, e).map(iconPill).join('')}</div>
      ${place.length ? `<div class="place">${place.map(([n, l]) => `<div><b>${esc(n)}</b><span>${esc(l)}</span></div>`).join('')}</div>` : ''}
      ${isFamilyPageOnly(e) ? '' : line('', W.wantsLine(ctx, e))}
      ${credit > 0 ? line('hand-coins', `${W.money(credit)} credit`) : ''}
      ${sale && sale.owed != null ? line('wallet', sale.owed > 0 ? `Owes ${W.money(sale.owed)} for ${pup}` : `${pup} is paid in full`) : ''}
      ${line('mail', who.email)}${line('phone', who.phone)}${line('map-pin', who.address)}
      ${!who.email && !who.phone && !who.address ? `<button type="button" class="set-link" data-href="${esc(F.editHref(e))}">${icon('plus')}Add their email and phone</button>` : ''}</section>
    ${answers.suggestionHtml(e)}
    ${rows(wait.map((w) => row(w)))}
    <div class="sec-grid">${tiles.map((t) => `<button type="button" class="sec-tile" data-href="${esc(t.href)}">${icon(t.icon)}<b>${esc(t.title)}</b><span>${esc(t.sub)}</span></button>`).join('')}</div>
    ${others.length ? `<div class="group-label">Also on your list</div>${rows(others.map((o) => row({ icon: 'user-round', ...o })))}` : ''}`);
}

// --- Application --------------------------------------------------------------------------------
function drawApplication() {
  const e = entry, id = esc(e.id);
  header('Application', W.nameOf(ctx, e), 'Edit their application', F.applicationEditHref(e));
  const still = F.stillToAnswer(ctx, e), other = F.otherAnswers(ctx, e), changed = F.changesLine(e);
  const home = String(e.application?.household || '').trim(), notes = String(e.notes || '').trim();
  paint(`${dnsHtml()}${answers.suggestionHtml(e)}
    ${still.length ? rows([row({ icon: 'circle-alert', tone: 'amber', title: 'Still to answer', sub: still.join(' · '), href: F.applicationEditHref(e) })]) : ''}
    <section class="card"><div class="section-h"><h2>What they asked for</h2></div>${facts(F.appFacts(ctx, e))}</section>
    ${home ? `<section class="card app-card"><div class="group-label">About their home</div><div class="quote">${esc(home).replace(/\n/g, '<br>')}</div></section>` : ''}
    ${other.length ? `<section class="card"><div class="section-h"><h2>Their other answers</h2></div>${facts(other)}</section>` : ''}
    ${notes ? `<section class="card app-card"><div class="group-label">Your notes</div><p class="lede" style="margin:0">${esc(notes).replace(/\n/g, '<br>')}</p></section>` : ''}
    ${changed ? rows([row({ icon: 'pencil', tone: 'blue', ...changed, href: W.actHref(e, 'history') })]) : ''}
    ${e.status === 'applied' && !e.is_archived ? `<div class="actions-2"><button type="button" class="btn-2" data-decline="${id}">${icon('x')}Decline</button><button type="button" class="primary-btn" data-approve="${id}">${icon('check')}Approve</button></div>` : ''}`);
}

// --- Offers & passes ----------------------------------------------------------------------------
let offers = null;
async function loadOffers() {
  const { familyOffersScreen } = await import('../assets/familyOffersScreen.js');
  offers = familyOffersScreen({ root: screen, now: () => ({ ctx, entry, credit }), redraw: () => draw(), refresh: () => refresh(), act });
}
function drawOffers() {
  header('Offers & passes', W.nameOf(ctx, entry));
  paint(offers.html());
}
// --- Fee ----------------------------------------------------------------------------------------
let fee = null;
async function loadFee() {
  const { familyFeeScreen } = await import('../assets/familyFeeScreen.js');
  fee = familyFeeScreen({ root: screen, section, creditId: param('credit'), now: () => ({ ctx, entry, sale, alloc }),
    header: (title, go = '') => header(title, W.nameOf(ctx, entry), 'Edit their fee', go), redraw: () => draw(), refresh: () => refresh(), act });
}
const drawFee = () => paint(fee.html());
const draw = () => (onFee ? drawFee : { application: drawApplication, offers: drawOffers }[section] || drawHub)();
async function refresh() { if (await load()) draw(); }

// --- what you do --------------------------------------------------------------------------------
async function decline() {
  await actions.decline(entry.id);
  await refresh();
  toast('Declined. Reopen it from Applications for 7 days.');
  await offerEmails([{ entryId: entry.id, kind: 'declined', extra: {} }]);
}
async function act(fn) {
  if (busy) return;
  if (isReadOnly()) { toast(`${readOnlyWhy()}: nothing is saved`); return; }
  busy = true;
  try { await fn(); } catch (e) { toast(e.message || String(e)); } finally { busy = false; }
}
screen.addEventListener('click', (ev) => {
  const d = ev.target.closest('button')?.dataset;
  if (!d) return;
  if (d.href) location.href = d.href;
  else if (!entry) return;
  else if (d.approve) act(() => answers.approve(entry));
  else if (d.decline) act(decline);
  else if (d.prog) act(() => answers.answerProgram(d.prog));
});

// Something synced in while the page is open (a family's message, another device's change).
let timer = null;
window.addEventListener(CLOUD_DATA_CHANGED_EVENT, () => {
  clearTimeout(timer);
  timer = setTimeout(() => { if (entry && !busy && !offers?.typing() && !fee?.typing()) refresh().catch(() => {}); }, 600);
});

Promise.all([load(), section === 'offers' ? loadOffers() : onFee ? loadFee() : null]).then(([found]) => {
  if (found) draw();
  else showError('That family isn’t in your records. They may have been deleted.');
}).catch((e) => showError(e.message || String(e)));
