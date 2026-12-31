// today.js — Home in the forest look (UI Redesign plan Phase 2; the prototype's S.home):
//   Today and the day's date, then a pill per open litter or pairing naming its stage (D28);
//   six tiles, three that follow the stages and three that stay (data/homeStages.js);
//   To do: what needs her (suggestions, each opening a sheet with its buttons and Hide this;
//   anything overdue; today's events; the reminders whose day has come); Coming up: what's
//   scheduled and needs nothing yet, the next seven days first, then dogs away with no
//   return date; then the cloud backup line. What goes where, and nothing twice, is
//   data/datedItems.js (plan D49).
//
// Everything is read from her records when Home opens (in the active kennel's scope) and
// drawn in one paint. It's read and drawn again after anything she does here, and when a
// family's message or action comes in while Home is open.
import { eventRepo } from '../data/eventRepo.js';
import { getAwayBoardRows, getStayingWithUsRows } from '../data/awayBoard.js';
import { computeNudges } from '../data/nudges.js';
import { isDismissed, dismiss } from '../data/nudgeState.js';
import { loadDated } from '../data/datedItemsLoad.js';
import { homeLists, homeRows } from '../data/datedItems.js';
import { dogRepo } from '../data/dogRepo.js';
import { litterRepo } from '../data/litterRepo.js';
import { pairingRepo } from '../data/pairingRepo.js';
import { saleRepo } from '../data/saleRepo.js';
import { contactRepo } from '../data/contactRepo.js';
import { dogsInScope, inScopeOnly } from '../data/kennelScope.js';
import { descriptor, EVENT_TYPES } from '../data/vocab.js';
import { editionFlags } from '../data/editionConfig.js';
import { isReadOnly } from '../data/demoMode.js';
import { shellTabs, isOffered } from '../data/shellNav.js';
import { kennelStages, stagePills, homeTiles, pairName } from '../data/homeStages.js';
import { esc, fmtMoney, alertModal, confirmModal } from '../assets/ui.js';
import { icon } from '../assets/icon.js';
import { backupLine } from '../assets/hubRows.js';
import { renderUpgradeNudge } from '../assets/upgradeNudge.js';
import { CapExceededError } from '../data/repoBase.js';
import { todayYMD, addDaysToYMD } from '../data/dateUtils.js';
import { isCloudAvailable } from '../data/cloud/cloudConfig.js';
import { CLOUD_DATA_CHANGED_EVENT, getWebsiteStripCache, getLastBackupDate, getCloudBackupState } from '../data/settings.js';
import { renderTodayCloudCard } from '../assets/todayCloudCard.js';

const screen = document.getElementById('screen');
const errorBox = document.getElementById('page-error');
const head = screen.querySelector('.today-h');
const chev = `<span class="chev">${icon('chevron-right')}</span>`;

function showError(msg) {
  errorBox.hidden = false;
  errorBox.innerHTML = `<div class="stub-note warn">${icon('circle-alert')}<span>${esc(msg)}</span></div>`;
}

const drawDate = () => { document.getElementById('today-date').textContent = new Date().toLocaleDateString(undefined, { weekday: 'long', month: 'short', day: 'numeric' }); };
drawDate();

// --- the prototype's pieces ----------------------------------------------------------------
const pill = ({ label, tone }) => `<span class="pill ${esc(tone || '')}">${esc(label)}</span>`;
const rowHtml = ({ icon: ic, tone = '', title, sub, end = '', href, attrs = '' }) =>
  `<button type="button" class="row"${href ? ` data-href="${esc(href)}"` : ''}${attrs}><span class="row-ic ${esc(tone)}">${icon(ic)}</span><span class="row-main"><span class="row-t">${esc(title)}</span>${sub ? `<span class="row-s">${esc(sub)}</span>` : ''}</span><span class="row-end">${end}${chev}</span></button>`;
const tileHtml = (t) => `<button type="button" class="tile" data-href="${esc(t.href)}" data-tile="${esc(t.key)}">${icon(t.icon)}<b>${esc(t.title)}</b><span>${esc(t.sub)}</span></button>`;
const emptyLine = (text) => `<p class="lede" style="padding:4px 14px 12px">${esc(text)}</p>`;

// --- To do and Coming up -------------------------------------------------------------------
let D = null; // what load() read
let nudges = [];
let rowsByKey = new Map();
let showAll = false;

const rowOf = (r) => rowHtml({ ...r, end: r.pill ? pill(r.pill) : '', ...(opensSheet(r) ? { href: '', attrs: ` data-row="${esc(r.key)}"` } : {}) });
// A row with something to do opens a sheet; any other opens its page.
const opensSheet = (r) => Boolean(r.nudge || r.parts || (!isReadOnly() && (r.doneIds || r.reminderIds || r.dismissKeys)));
const links = { reminders: '<button type="button" class="link" data-href="reminders.html">Reminders you set</button>', calendar: '<button type="button" class="link" data-href="calendar.html">Calendar</button>' };
const headLinks = (...keys) => `<span class="head-links">${keys.map((k) => links[k]).join('')}</span>`;

function listsNow() {
  const typeLabel = (t) => descriptor(EVENT_TYPES, t).label;
  const label = (ev) => (ev.subject_type === 'dog' ? D.dogsById.get(ev.subject_id)?.call_name || '—'
    : pairName(D.maps[ev.subject_type]?.get(ev.subject_id), D.dogsById));
  const lists = homeLists({
    today: D.today, events: D.events, records: D.records, nudges, isDismissed, away: D.away, stays: D.stays,
    label, typeLabel, dogName: (id) => D.dogsById.get(id)?.call_name || '—', litterIdOf: (id) => D.dogsById.get(id)?.litter_id || null,
  });
  return homeRows(lists, { today: D.today, showAll });
}

// The two boxes. An empty one isn't drawn (its link moves to the other), and "You're caught
// up" shows only when there's nothing in either.
function boxesHtml(h) {
  if (h.caughtUp) {
    return `<div class="home-cols"><section class="card" id="home-caught"><div class="section-h"><h2>${icon('circle-check')}You’re caught up</h2>${headLinks('reminders', 'calendar')}</div>${emptyLine('Nothing to do, and nothing scheduled.')}</section>${sideHtml()}</div>`;
  }
  const hasComing = h.week.length || h.later.length || h.ongoing.length;
  const todo = h.todoCount ? `<section class="card" id="home-todo"><div class="section-h"><h2>${icon('calendar-check')}To do <span class="fcount">${h.todoCount}</span></h2>${headLinks('reminders', ...(hasComing ? [] : ['calendar']))}</div>
    <div class="rows">${h.todo.map(rowOf).join('')}${h.todoCount > h.todo.length ? `<button type="button" class="row" data-show-all><span class="row-main"><span class="row-t" style="color:var(--primary)">Show all ${h.todoCount}</span></span></button>` : ''}</div></section>` : '';
  const group = (name, rows) => (rows.length ? `${name ? `<div class="group-label rows-label">${name}</div>` : ''}<div class="rows">${rows.map(rowOf).join('')}</div>` : '');
  const parted = [h.week, h.later, h.ongoing].filter((x) => x.length).length > 1;
  const coming = hasComing ? `<section class="card" id="home-coming"><div class="section-h"><h2>${icon('calendar-days')}Coming up</h2>${headLinks(...(h.todoCount ? [] : ['reminders']), 'calendar')}</div>
    ${group(parted ? 'Next 7 days' : '', h.week)}${group(parted ? 'Later' : '', h.later)}${group(parted ? 'Away now' : '', h.ongoing)}
    ${h.more ? `<div class="rows"><button type="button" class="row" data-href="calendar.html"><span class="row-main"><span class="row-t" style="color:var(--primary)">${h.more} more on the calendar</span></span></button></div>` : ''}</section>` : '';
  // With both, To do leads and Coming up heads the second column; with one, it leads.
  return `<div class="home-cols">${todo || coming}${sideHtml(todo ? coming : '')}</div>`;
}
const sideHtml = (first = '') => `<div class="stack">${first}<div id="today-cloud" hidden></div>${backupRowHtml()}${installRowHtml()}</div>`;

// Read again and draw again, after something she did here or a change that came in.
async function refresh() {
  D = { ...(await load()), website: D.website };
  draw();
}

function sheet(title, inner, onClick) {
  const host = document.createElement('div');
  host.className = 'sheet-back';
  host.innerHTML = `<div class="sheet" role="dialog" aria-modal="true" aria-label="${esc(title)}">
      <div class="sheet-h"><h2>${esc(title)}</h2><button type="button" class="ghost" data-close>${icon('x')}Close</button></div>
      ${inner}
    </div>`;
  const close = () => host.remove();
  host.addEventListener('click', (e) => {
    if (e.target === host || e.target.closest('[data-close]')) return close();
    const go = e.target.closest('[data-go]');
    if (go) { location.href = go.dataset.go; return; }
    onClick(e, close);
  });
  document.getElementById('app').appendChild(host);
  host.querySelector('.primary-btn, .btn-2, .ghost')?.focus();
}

// The sheet a suggestion opens: what it says, its buttons, Open and Hide this.
function openNudge(key) {
  const n = nudges.find((x) => x.key === key);
  if (!n) return;
  sheet(n.title, `${n.detail ? `<p class="lede">${esc(n.detail)}</p>` : ''}
      ${n.actions.map((a, i) => `<button type="button" class="${i ? 'btn-2' : 'primary-btn'}" data-act="${i}">${esc(a.label)}</button>`).join('')}
      <div class="actions-2">${n.subjectHref ? `<button type="button" class="btn-2" data-go="${esc(n.subjectHref)}">Open</button>` : ''}<button type="button" class="btn-2" data-dismiss>Hide this</button></div>`,
  async (e, close) => {
    if (e.target.closest('[data-dismiss]')) { dismiss(key); close(); draw(); return; }
    const b = e.target.closest('[data-act]');
    if (!b) return;
    close();
    await runNudgeAction(key, n.actions[Number(b.dataset.act)]);
  });
}

// Any other row's sheet: Done for a to-do; Clear reminder or a later day for a reminder; Hide this for a
// date that slipped by. A row for several dogs lists each one.
function openRow(key) {
  const r = rowsByKey.get(key);
  if (!r) return;
  if (r.nudge) { openNudge(r.nudge); return; }
  const can = !isReadOnly();
  const reminder = can && r.reminderIds && !r.doneIds;
  const parts = (r.parts || []).map((p) => `<button type="button" class="btn-2" data-go="${esc(p.href)}">Open ${esc(p.name)}</button>`).join('');
  sheet(r.title, `<p class="lede">${esc(r.sub)}</p>
      ${can && (r.doneIds || r.reminderIds) ? `<button type="button" class="primary-btn" data-done>${icon('check')}${r.doneIds ? 'Done' : `Clear reminder${r.reminderIds.length > 1 ? 's' : ''}`}</button>` : ''}
      ${reminder ? `<div class="actions-2"><button type="button" class="btn-2" data-later="1">Remind me tomorrow</button><button type="button" class="btn-2" data-later="7">In a week</button></div>` : ''}
      ${parts || `<div class="actions-2"><button type="button" class="btn-2" data-go="${esc(r.href)}">Open</button>${can && r.dismissKeys ? '<button type="button" class="btn-2" data-dismiss>Hide this</button>' : ''}</div>`}
      ${parts && can && r.dismissKeys ? '<button type="button" class="btn-2" data-dismiss>Hide this</button>' : ''}`,
  async (e, close) => {
    const b = e.target.closest('[data-done], [data-later], [data-dismiss]');
    if (!b || b.disabled) return;
    b.disabled = true;
    try {
      if (b.hasAttribute('data-dismiss')) { for (const k of r.dismissKeys) dismiss(k); close(); draw(); return; }
      if (b.hasAttribute('data-later')) { const on = addDaysToYMD(todayYMD(), Number(b.dataset.later)); for (const id of r.reminderIds) await eventRepo.snoozeReminder(id, on); }
      else if (r.doneIds) for (const id of r.doneIds) await eventRepo.markDone(id);
      else for (const id of r.reminderIds) await eventRepo.dismissReminder(id);
      close();
      await refresh();
    } catch (err) { b.disabled = false; close(); showError(err.message || String(err)); }
  });
}

async function runNudgeAction(key, action) {
  try {
    // An action that can't be undone asks first (Lite's permanent departure).
    if (action.confirm && !(await confirmModal(action.ask))) return;
    // An action may return { title, message } to report what it did (the waitlist's
    // turn moving on to another family, say)…
    let report = await action.run();
    // …or `openPicks`: a litter to open picks on through the picks preview (Pro only).
    if (report && report.openPicks) {
      const { openPicksFromCheckin } = await import('../assets/waitlistPicksPanel.js');
      const litter = await litterRepo.getById(report.openPicks);
      report = litter ? await openPicksFromCheckin(litter) : null;
    }
    await refresh();
    if (report && report.message) await alertModal(report);
    // …or `compose`: a note for her to send herself (the follow-up a week after a pup
    // goes home). Sent or copied, the nudge retires.
    if (report && report.compose) {
      const { openComposer } = await import('../assets/messageComposer.js');
      const sent = await openComposer(report.compose);
      if (sent && report.doneDismisses) { dismiss(key); draw(); }
    }
    // …and `emails`: families to offer an email about it (the waitlist online, Pro only).
    if (report && report.emails?.length) {
      const { offerEmails } = await import('../assets/waitlistEmailUI.js');
      await offerEmails(report.emails);
    }
  } catch (e) {
    // Maturing a pup can hit Lite's cap: the upgrade nudge, not a raw error (cap spec §6).
    if (e instanceof CapExceededError) { errorBox.hidden = false; renderUpgradeNudge(errorBox, e, 'mature'); } else showError(e.message || String(e));
  }
}

// A family's message or status-page action comes in while Home is open: Home redraws
// (debounced, one at a time).
function watchForNudgeChanges() {
  let timer = null;
  let running = false;
  let again = false;
  const redraw = async () => {
    timer = null;
    if (running) { again = true; return; }
    running = true;
    try { await refresh(); } catch { /* the next change tries again */ }
    running = false;
    if (again) { again = false; redraw(); }
  };
  window.addEventListener(CLOUD_DATA_CHANGED_EVENT, () => {
    if (timer) clearTimeout(timer);
    timer = setTimeout(redraw, 1500);
  });
}

// --- the backup line and the install tip ----------------------------------------------------
const backupOffered = () => isOffered({ path: 'pages/import-export.html' });

function backupRowHtml() {
  if (!backupOffered()) return '';
  const cloudOn = isCloudAvailable() && getCloudBackupState().enabled;
  return `<section class="card" id="home-backup"><div class="rows">${rowHtml({ icon: 'cloud', title: cloudOn ? 'Cloud backup is on' : 'Backup', sub: backupLine(getLastBackupDate()), href: 'import-export.html#backup-restore' })}</div></section>`;
}

const INSTALL_TIP_KEY = 'install-tip';
function installRowHtml() {
  const standalone = window.matchMedia?.('(display-mode: standalone)').matches || window.navigator.standalone === true;
  if (standalone || isDismissed(INSTALL_TIP_KEY)) return '';
  return `<section class="card" id="home-install"><div class="rows">${rowHtml({ icon: 'house', title: 'Put KennelOS on your home screen', sub: 'Opens like any app, and works offline', attrs: ' data-install' })}</div></section>`;
}

function openInstallTip() {
  const host = document.createElement('div');
  host.className = 'sheet-back';
  host.innerHTML = `<div class="sheet" role="dialog" aria-modal="true" aria-label="Put KennelOS on your home screen">
      <div class="sheet-h"><h2>Put KennelOS on your home screen</h2><button type="button" class="ghost" data-close>${icon('x')}Close</button></div>
      <div class="stub-note">${icon('info')}<span><b>Android (Chrome):</b> tap the ⋮ menu, then <b>Add to Home screen</b> (or <b>Install app</b>).</span></div>
      <div class="stub-note">${icon('info')}<span><b>iPhone or iPad (Safari):</b> tap <b>Share</b>, then <b>Add to Home Screen</b>.</span></div>
      <button type="button" class="primary-btn" data-done>${icon('check')}Got it</button>
    </div>`;
  host.addEventListener('click', (e) => {
    if (e.target === host || e.target.closest('[data-close]')) host.remove();
    else if (e.target.closest('[data-done]')) { dismiss(INSTALL_TIP_KEY); host.remove(); document.getElementById('home-install')?.remove(); }
  });
  document.getElementById('app').appendChild(host);
}

// --- loading and drawing -------------------------------------------------------------------
async function load() {
  const today = todayYMD();
  const [dated, sales, contacts, away, stays, nudgeList] = await Promise.all([
    loadDated(today), saleRepo.getAll(), contactRepo.getAll(), getAwayBoardRows(), getStayingWithUsRows(), computeNudges(),
  ]);
  const contracts = editionFlags.contracts
    ? await (await import('../data/contractRepo.js')).contractRepo.getAll().catch(() => []) : [];
  // Labels resolve from every record; lists are scoped (Multi-Kennel Scope Spec §7).
  const { dogsById, maps, events, records } = dated;
  const live = (list) => inScopeOnly(list.filter((r) => !r.is_archived));
  const dogs = dogsInScope(dated.dogs.filter((d) => !d.is_archived));
  const scoped = { litters: live(dated.litters), pairings: live(dated.pairings), sales: inScopeOnly(sales), contracts: inScopeOnly(contracts) };
  const pickups = events.filter((e) => e.event_type === 'placement' && e.is_done !== true && e.event_date >= today);
  const whelping = scoped.litters.some((l) => l.status === 'expected') ? await (await import('../data/whelping.js')).whelpingByLitter(scoped.litters, dated.dogs) : new Map();
  const stages = kennelStages({ litters: scoped.litters, pairings: scoped.pairings, dogs, pickups, today, waitlist: !!editionFlags.waitlist, whelping });

  // Weights for the newborn litters' pups, for "Last weighed".
  const newborn = new Set(stages.filter((s) => s.k === 'newborns' && s.litter).map((s) => s.litter.id));
  const weighPups = new Set(dogs.filter((d) => newborn.has(d.litter_id)).map((d) => d.id));
  const weights = events.filter((e) => e.event_type === 'weight_check' && e.subject_type === 'dog' && weighPups.has(e.subject_id));
  // Balances owed matter only while pups are going home; the money code loads only then.
  const priceTable = stages.some((s) => s.k === 'gohome') ? (await import('../data/incomeView.js')).priceTable : null;
  nudges = nudgeList;
  return { priceTable, today, dogs, dogsById, contacts, stages, pickups, weights, events, records, away, stays, ...scoped, maps };
}

function steadyTiles(d) {
  const year = d.today.slice(0, 4);
  const tiles = [];
  if (editionFlags.websiteLink && !isReadOnly() && d.website) {
    const waiting = getWebsiteStripCache()?.waiting?.length || 0;
    tiles.push({ key: 'website', icon: 'globe', title: 'Website', sub: waiting ? `${waiting} change${waiting > 1 ? 's' : ''} not on your site` : 'Up to date', href: 'kels.html?task=website-update' });
  }
  tiles.push({ key: 'sales', icon: 'tag', title: 'Sales', sub: `${d.sales.filter((s) => String(s.sale_date || '').startsWith(year)).length} this year`, href: 'sales.html' });
  tiles.push({ key: 'financials', icon: 'coins', title: 'Financials', sub: 'Income, expenses and net', href: 'financials.html' });
  if (isOffered({ path: 'pages/contacts.html', flag: 'contactsSection' })) tiles.push({ key: 'people', icon: 'users', title: 'People', sub: `${d.contacts.length} ${d.contacts.length === 1 ? 'person' : 'people'}`, href: 'contacts.html' });
  return tiles;
}

let net = '';
function draw() {
  const d = D;
  const h = listsNow();
  rowsByKey = new Map([...h.todo, ...h.week, ...h.later, ...h.ongoing].map((r) => [r.key, r]));
  const tabs = shellTabs().map((t) => t.key);
  const tiles = homeTiles({
    stages: d.stages, tabs, steady: steadyTiles(d),
    ctx: {
      today: d.today, dogs: d.dogs, sales: d.sales, events: [...d.weights, ...d.pickups], flags: editionFlags,
      contractsToSign: d.contracts.filter((c) => c.status === 'sent').length, shown: h.facts,
      balanceDue: (s) => { try { return d.priceTable ? d.priceTable(s).balanceDue : 0; } catch { return 0; } },
      money: (n) => fmtMoney(n).replace(/\.00$/, ''),
    },
  });
  if (net) for (const t of tiles) if (t.key === 'financials') t.sub = net;
  const html = `
    <div class="pups-strip">${stagePills(d.stages).map(pill).join('')}</div>
    <div class="tiles">${tiles.map(tileHtml).join('')}</div>
    ${boxesHtml(h)}`;
  // The cloud card draws itself once; a redraw keeps the one on screen.
  const cloud = document.getElementById('today-cloud');
  const hideBackup = document.getElementById('home-backup')?.hidden;
  while (head.nextElementSibling) head.nextElementSibling.remove();
  drawDate();
  head.insertAdjacentHTML('afterend', html);
  if (cloud) document.getElementById('today-cloud').replaceWith(cloud);
  if (hideBackup && document.getElementById('home-backup')) document.getElementById('home-backup').hidden = true;
}

// Net on the Financials tile, as Financials' overview counts it, once Home is drawn.
async function fillNet() {
  const tile = screen.querySelector('[data-tile="financials"] span');
  if (!tile) return;
  const [{ getIncomeRows, summarize }, { expenseRepo }, { expenseInScope }, studs] = await Promise.all([
    import('../data/incomeView.js'), import('../data/expenseRepo.js'), import('../data/kennelScope.js'),
    editionFlags.studServices ? import('../data/studServiceRepo.js').then((m) => m.studServiceRepo.getAll()).catch(() => []) : [],
  ]);
  const [rows, expenses, dogs, litters, pairings] = await Promise.all([
    getIncomeRows(), expenseRepo.getAll(), dogRepo.getAll({ includeArchived: true }), litterRepo.getAll({ includeArchived: true }), pairingRepo.getAll({ includeArchived: true }),
  ]);
  const maps = { dog: new Map(dogs.map((x) => [x.id, x])), litter: new Map(litters.map((x) => [x.id, x])), pairing: new Map(pairings.map((x) => [x.id, x])), stud_service: new Map(studs.map((x) => [x.id, x])) };
  const n = summarize(rows).totals.earned - expenseRepo.total(expenses.filter((x) => expenseInScope(x, maps)));
  const text = fmtMoney(Math.abs(n)).replace(/\.\d\d$/, '');
  net = `Net ${n > 0 ? '+' : n < 0 ? '−' : ''}${text}`;
  const now = screen.querySelector('[data-tile="financials"] span');
  if (now) now.textContent = net;
}

// Her website tile shows while a site is linked; its line is corrected after a fresh compare.
async function websiteLinked() {
  if (!editionFlags.websiteLink || isReadOnly()) return false;
  try { return await (await import('../data/kennelportLinkStore.js')).anyWebsiteLink(); } catch { return false; }
}

screen.addEventListener('click', (e) => {
  const b = e.target.closest('[data-href], [data-row], [data-install], [data-show-all]');
  if (!b || !screen.contains(b)) return;
  if (b.hasAttribute('data-show-all')) { showAll = true; draw(); } else if (b.hasAttribute('data-row')) openRow(b.dataset.row);
  else if (b.hasAttribute('data-install')) openInstallTip();
  else location.href = b.dataset.href;
});

async function main() {
  const [d, website] = await Promise.all([load(), websiteLinked()]);
  D = { ...d, website };
  draw();
  // "Turn on free cloud backup", "backup is paused" and the like, only with a server; the
  // backup line steps aside while one shows.
  if (isCloudAvailable()) {
    renderTodayCloudCard(document.getElementById('today-cloud'), {
      onChange: (shown) => { const r = document.getElementById('home-backup'); if (r) r.hidden = shown; },
    });
  }
  watchForNudgeChanges();
  fillNet().catch((e) => console.warn('KennelOS: Home net', e));
}

main().catch((e) => showError(e.message || String(e)));
