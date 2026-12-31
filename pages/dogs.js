// dogs.js — the Dogs tab in the forest look (UI Redesign plan Phase 3; the prototype's S.dogs
// and S.doglist, "The Dogs tab"; the lists' rules are data/dogLists.js):
//   - no ?list: count cards (Breeding dogs, Next generation, Pups, Co-owns & leases, On
//     your website, At stud; only those with dogs), then rows (All my dogs, Past pups,
//     Guardian homes, Outside studs & dams, Family tree, In memory), and More (⋯)
//     with Log events for several dogs;
//   - ?list=<key>: that list, drawn like People: the filter bar (search, Filter, List / Tiles),
//     then its sections as rows or fact tiles. Pups switches By plan / By litter. All my dogs keeps
//     archived dogs behind "Show them". A dog opens its page; At stud opens his At stud setting.
// Live's old addresses still land: ?bucket= and ?disposition=available open the matching
// list, and ?logEvent= (Home's preventatives nudge) opens "Log events for several dogs".
// Everything is in the active kennel's scope (an outside dog is scope-transparent).
import { dogRepo, showsCollar } from '../data/dogRepo.js';
import { litterRepo } from '../data/litterRepo.js';
import { pairingRepo } from '../data/pairingRepo.js';
import { saleRepo } from '../data/saleRepo.js';
import { contactRepo } from '../data/contactRepo.js';
import { eventRepo } from '../data/eventRepo.js';
import { kennelRepo } from '../data/kennelRepo.js';
import { expenseRepo } from '../data/expenseRepo.js';
import { editionFlags } from '../data/editionConfig.js';
import { dogInScope, inScopeOnly } from '../data/kennelScope.js';
import { isReadOnly } from '../data/demoMode.js';
import { todayYMD } from '../data/dateUtils.js';
import { descriptor, SEX, DOG_STATUS, EVENT_TYPES, COLLAR_COLOR } from '../data/vocab.js';
import { dogModel, dogFilterDef, listFromAddress, EMPTY_LIST } from '../data/dogLists.js';
import { getSharedView, setSharedView, getListGroup, setListGroup } from '../data/listState.js';
import { breedingDogs, homeDogs, preventativeGaps } from '../data/dogCare.js';
import { esc, param } from '../assets/ui.js';
import { repaint } from '../assets/forestPaint.js';
import { icon } from '../assets/icon.js';
import { empty } from '../assets/forestRows.js';
import { createFilter } from '../assets/filterSheet.js';
import { redrawAppbar } from '../nav.js';

const screen = document.getElementById('screen');
const errorBox = document.getElementById('page-error');
const chev = `<span class="chev">${icon('chevron-right')}</span>`;
const pill = (p) => (p ? `<span class="pill ${esc(p[1])}">${esc(p[0])}</span>` : '');
const archPill = `<span class="pill gray">${icon('folder')}Archived</span>`;

function showError(msg) {
  errorBox.hidden = false;
  errorBox.innerHTML = `<div class="stub-note warn">${icon('circle-alert')}<span>${esc(msg)}</span></div>`;
}
// The screen's content, after the shell's fixed anchors.
const paint = (html) => repaint(screen, html);

// A dog's health tests, as its Health tests section counts them.
const HEALTH_TESTS = ['genetic_test', 'breed_specific_test', 'screening_test'];

async function load() {
  const today = todayYMD();
  const [dogs, litters, pairings, sales, contacts, acquisitions, tests, expenses, kennels, studServices, website] = await Promise.all([
    dogRepo.getAll({ includeArchived: true }),
    litterRepo.getAll(),
    pairingRepo.getAll(),
    saleRepo.getAll(),
    contactRepo.getAll({ includeArchived: true }),
    eventRepo.getByType('acquisition'),
    Promise.all(HEALTH_TESTS.map((t) => eventRepo.getByType(t))),
    expenseRepo.getAll(),
    kennelRepo.getAll({ includeArchived: true }),
    editionFlags.studServices ? import('../data/studServiceRepo.js').then((m) => m.studServiceRepo.getAll()) : [],
    websiteLinked()
  ]);
  const costOf = (eventId) => expenses.filter((x) => x.event_id === eventId).reduce((n, x) => n + (Number(x.amount) || 0), 0);
  return {
    today,
    dogs: dogs.filter(dogInScope),
    litters: inScopeOnly(litters),
    pairings: inScopeOnly(pairings),
    sales: inScopeOnly(sales),
    studServices: inScopeOnly(studServices),
    acquisitions: acquisitions.map((e) => { const c = costOf(e.id); return c ? { ...e, cost: c } : e; }),
    testedIds: new Set(tests.flat().filter((e) => e.subject_type === 'dog').map((e) => e.subject_id)),
    contacts,
    kennels,
    websiteLinked: website,
    studServicesOn: editionFlags.studServices
  };
}

// While a KennelPort site is linked (as Home's Website tile).
async function websiteLinked() {
  if (!editionFlags.websiteLink || isReadOnly()) return false;
  try { return await (await import('../data/kennelportLinkStore.js')).anyWebsiteLink(); } catch { return false; }
}

// --- the hub --------------------------------------------------------------------------------
const rowHtml = ({ icon: ic, tone = '', title, sub, end = '', href }) =>
  `<button type="button" class="row" data-href="${esc(href)}"><span class="row-ic ${esc(tone)}">${icon(ic)}</span><span class="row-main"><span class="row-t">${title}</span>${sub ? `<span class="row-s">${esc(sub)}</span>` : ''}</span><span class="row-end">${end}${chev}</span></button>`;

function drawHub(model) {
  const { cards, rows } = model.hub();
  const card = (c) => `<button type="button" class="dcard" data-href="dogs.html?list=${esc(c.key)}"><span class="dcard-t">${icon(c.icon)}${esc(c.title)}</span><b>${c.n}</b><span class="dcard-s">${esc(c.sub)}</span></button>`;
  paint(`${cards.length ? `<div class="dcards">${cards.map(card).join('')}</div>` : ''}
      <section class="card big-rows"><div class="rows">${rows.map((r) => rowHtml({ icon: r.icon, title: esc(r.title), sub: r.sub, href: r.href || `dogs.html?list=${r.key}` })).join('')}</div></section>`);
}

// --- a list ---------------------------------------------------------------------------------
const VIEW_KEY = 'dogs';
const view = { get: () => getSharedView(VIEW_KEY), set: (v) => setSharedView(VIEW_KEY, v) };
const byLitter = (model, k) => Boolean(model.LISTS[k]?.litterSwitch) && getListGroup(k) === 'litter';
// A litter pup's collar, when she set one: a dot on its badge's corner.
function collarDot(d) {
  const c = showsCollar(d) && COLLAR_COLOR.find((x) => x.value === d.collar_color);
  return c ? `<span class="collar-dot" style="--collar:${c.hex}" role="img" aria-label="${esc(c.label)} collar"></span>` : '';
}
const dav = (d) => `<span class="dav ${d.sex === 'male' ? 'm' : d.sex === 'female' ? 'f' : ''}" aria-hidden="true">${esc((d.call_name || d.registered_name || '?')[0])}${collarDot(d)}</span>`;
const dogHref = (d, k) => (k === 'stud' ? `dog-stud.html?id=${encodeURIComponent(d.id)}` : `dog.html?id=${encodeURIComponent(d.id)}`);

function dogRow(model, d, k) {
  const s = model.say(d, k, { byLitter: byLitter(model, k) });
  const end = s.end ? `<span class="amt">${esc(s.end)}</span>` : '';
  return `<button type="button" class="row" data-href="${esc(dogHref(d, k))}">${dav(d)}<span class="row-main"><span class="row-t">${esc(model.name(d))}${d.is_archived ? archPill : pill(s.pill)}</span>${s.sub ? `<span class="row-s">${esc(s.sub)}</span>` : ''}</span><span class="row-end">${end}${chev}</span></button>`;
}
function dogTile(model, d, k) {
  const s = model.say(d, k, { byLitter: byLitter(model, k) });
  return `<button type="button" class="dtile" data-href="${esc(dogHref(d, k))}"><span class="dtile-h">${dav(d)}<b>${esc(model.name(d))}</b></span>${d.is_archived ? archPill : pill(s.pill)}<dl>${s.facts.map(([a, b]) => `<div><dt>${esc(a)}</dt><dd>${esc(b)}</dd></div>`).join('')}</dl></button>`;
}

let filter = null;
function drawList(model, k, data) {
  const L = model.LISTS[k];
  const base = L.items();
  const dogsById = new Map(data.dogs.map((d) => [d.id, d]));
  if (!filter) {
    filter = createFilter({ key: `dogs:${k}`, def: dogFilterDef(model, { dogsById, today: data.today, websiteLinked: data.websiteLinked }), view, onChange: () => drawList(model, k, data) });
    filter.setSheetItems(() => L.items());
  }
  const st = filter.state;
  const shownArch = L.archived && (st.showArchived || filter.archivedAsked());
  const filtered = filter.apply(base);
  const list = L.archived && !shownArch ? filtered.filter((d) => !d.is_archived) : filtered;
  const archN = L.archived ? filtered.filter((d) => d.is_archived).length : 0;
  const totalN = L.archived && !shownArch ? base.filter((d) => !d.is_archived).length : base.length;
  const tiles = view.get() === 'tiles';
  const sec = ([label, g]) => `${label ? `<div class="group-label">${esc(label)} · ${g.length}</div>` : ''}${tiles ? `<div class="dtiles">${g.map((d) => dogTile(model, d, k)).join('')}</div>` : `<section class="card"><div class="rows">${g.map((d) => dogRow(model, d, k)).join('')}</div></section>`}`;
  const groups = model.groupsOf(k, list, { byLitter: byLitter(model, k) });
  const lede = model.lede(k);
  let extra = '';
  if (L.extra) {
    const fem = model.damsBredToHers();
    if (fem.length) extra = `<div class="group-label">Females bred to your studs · ${fem.length}</div><section class="card"><div class="rows">${fem.map((f) => rowHtml({ icon: 'heart', tone: 'rose', title: `${esc(f.title)}${pill(f.pill)}`, sub: f.sub, href: `stud-service.html?id=${encodeURIComponent(f.id)}` })).join('')}</div></section>`;
  }
  const archLink = !L.archived || filter.archivedAsked() ? ''
    : st.showArchived ? `<button type="button" class="set-link" data-arch="hide">${icon('folder')}Hide archived</button>`
      : archN ? `<button type="button" class="set-link" data-arch="show">${icon('folder')}${archN} archived · Show them</button>` : '';
  const groupBy = L.litterSwitch ? `<div class="chips">${[['plan', 'By plan'], ['litter', 'By litter']].map(([v, t]) => `<button type="button" class="chip" data-pupby="${v}" aria-pressed="${byLitter(model, k) === (v === 'litter')}">${t}</button>`).join('')}</div>` : '';
  if (!totalN && !archLink && !extra) { paint(empty(L.icon, EMPTY_LIST[k])); return; }
  paint(`${lede ? `<p class="lede">${esc(lede)}</p>` : ''}${groupBy}${filter.barHtml({ shown: list.length, total: totalN })}
      ${groups.map(sec).join('') || (extra ? '' : '<section class="card"><p class="lede pad">No dogs match.</p></section>')}${extra}
      ${archLink}`);
}

// --- "Log events for several dogs" (Home's preventatives nudge: ?logEvent=preventative) -----
// One event form listing the dogs at home (dogCare.homeDogs), one event saved per ticked dog.
// Only active breeding dogs start ticked; for preventatives, only those still missing this
// month's. &from=today goes back after.
async function openLogSeveral(type = null) {
  const dogs = homeDogs((await dogRepo.getAll()).filter(dogInScope));
  if (!dogs.length) return;
  const { openEventForm } = await import('../assets/eventForm.js');
  const known = type && EVENT_TYPES.some((t) => t.value === type) ? type : null;
  const selected = known === 'preventative'
    ? preventativeGaps(dogs, await eventRepo.getAll(), todayYMD()).map((d) => d.id)
    : breedingDogs(dogs).map((d) => d.id);
  const back = () => { if (param('from') === 'today') location.href = 'today.html'; };
  const label = (d) => `${d.call_name || 'Unnamed'}${d.sex ? ` (${descriptor(SEX, d.sex).label[0]})` : ''}${d.status !== 'active_breeding' ? ` · ${descriptor(DOG_STATUS, d.status).label}` : ''}`;
  openEventForm({
    subjectType: 'dog',
    cascadeTitle: 'Log events for several dogs',
    cascadeTargets: dogs.map((d) => ({ id: d.id, label: label(d) })),
    cascadeSelected: selected,
    prefill: known ? { event_type: known } : null,
    onSaved: back
  });
}

// --- More (⋯ in the band, on the hub): the tab's less-used tools in a sheet -----------------------
let menuHost = null;
function closeMenu() { if (menuHost) menuHost.innerHTML = ''; }
function openMenu() {
  if (!menuHost) {
    menuHost = document.createElement('div');
    (document.getElementById('app') || document.body).appendChild(menuHost);
    menuHost.addEventListener('click', (e) => {
      if (e.target.matches('.sheet-back') || e.target.closest('[data-sclose]:not(.sheet-back)')) { closeMenu(); return; }
      if (e.target.closest('[data-log-several]')) { closeMenu(); openLogSeveral(); }
    });
  }
  menuHost.innerHTML = `<div class="sheet-back" data-sclose><div class="sheet menu-sheet" role="dialog" aria-label="More"><div class="sheet-h"><h2>More</h2><button type="button" class="ghost" data-sclose>${icon('x')}Close</button></div><section class="card"><div class="rows"><button type="button" class="row" data-log-several><span class="row-ic">${icon('list-checks')}</span><span class="row-main"><span class="row-t">Log events for several dogs</span><span class="row-s">One event for each dog you tick, such as this month’s preventatives</span></span><span class="row-end">${chev}</span></button></div></section></div></div>`;
}
document.addEventListener('kennelos:shell-more', openMenu);
document.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeMenu(); });

// --- wiring ---------------------------------------------------------------------------------
screen.addEventListener('click', (e) => {
  if (filter?.handle(e)) return;
  const a = e.target.closest('[data-arch]');
  if (a && filter) { filter.state.showArchived = a.dataset.arch === 'show'; filter.save(); redraw(); return; }
  const by = e.target.closest('[data-pupby]');
  if (by) { setListGroup('forsale', by.dataset.pupby); redraw(); return; }
  const b = e.target.closest('[data-href]');
  if (b && screen.contains(b)) location.href = b.dataset.href;
});
screen.addEventListener('input', (e) => { filter?.handle(e); });

let redraw = () => {};
async function main() {
  const data = await load();
  const model = dogModel(data);
  const k = listFromAddress(new URLSearchParams(location.search));
  if (k && model.LISTS[k]) {
    const L = model.LISTS[k];
    Object.assign(screen.dataset, { shellTitle: L.title, shellIcon: 'none' });
    delete screen.dataset.shellMore; // More is the hub's
    document.title = `${L.title} — KennelOS`;
    redrawAppbar();
    redraw = () => drawList(model, k, data);
  } else {
    redraw = () => drawHub(model);
  }
  redraw();
  if (param('logEvent')) openLogSeveral(param('logEvent'));
}

main().catch((e) => showError(e.message || String(e)));

