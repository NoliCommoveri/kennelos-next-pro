// breeding.js — the Breedings tab in the forest look (UI Redesign plan Phase 4, §5.9; the
// prototype's S.litters; its words and rules are data/breedingTab.js):
//   - ?tab=litters (the default): a card per litter, newest first, with its facts and how far
//     along it is; ?tab=pairings: a row per pairing, newest first, a planned one with its
//     warnings; ?tab=active: Active dams, her breeding females and where each one is.
//   - Litters and Pairings each have the filter bar (assets/filterSheet.js) and keep archived
//     ones behind "Show them".
//   - A litter's line says when its pups go home or whose turn it is to pick; a dam's, when to
//     x-ray or start progesterone testing.
//   - More (⋯) exports the litters or pairings listed (her filters kept) to CSV.
//   - Log a heat, on Active dams and in More (⋯), asks which female, then opens Add event.
// The old lists' addresses (litters.html, pairings.html) land here. Everything listed is in the
// active kennel's scope; a dog from another kennel still shows its name.
import { litterRepo } from '../data/litterRepo.js';
import { pairingRepo } from '../data/pairingRepo.js';
import { dogRepo, dogName } from '../data/dogRepo.js';
import { eventRepo } from '../data/eventRepo.js';
import { editionFlags } from '../data/editionConfig.js';
import { inScopeOnly, dogInScope } from '../data/kennelScope.js';
import { todayYMD } from '../data/dateUtils.js';
import { breedingDogs } from '../data/dogCare.js';
import { createKinship } from '../data/kinship.js';
import { pairingWarnings } from '../data/pairingWarnings.js';
import { pairCoi, ENDED_PAIRING } from '../data/dogSections.js';
import {
  newestLitters, newestPairings, litterCard, comingLine, pairingLine, pairingPill, activeDams, litterFilterDef, pairingFilterDef, exportTable
} from '../data/breedingTab.js';
import { whelpingByLitter } from '../data/whelping.js';
import { esc, param } from '../assets/ui.js';
import { repaint } from '../assets/forestPaint.js';
import { icon } from '../assets/icon.js';
import { row, rows, empty, pill, shortDate, fmtDate } from '../assets/forestRows.js';
import { createFilter } from '../assets/filterSheet.js';

const screen = document.getElementById('screen');
const errorBox = document.getElementById('page-error');
const enc = encodeURIComponent;
const chev = `<span class="chev">${icon('chevron-right')}</span>`;
const archPill = `<span class="pill gray">${icon('folder')}Archived</span>`;
const TABS = [['litters', 'Litters'], ['pairings', 'Pairings'], ['active', 'Active dams']];
const ADD = 'breeding-add.html';

function showError(msg) {
  errorBox.hidden = false;
  errorBox.innerHTML = `<div class="stub-note warn">${icon('circle-alert')}<span>${esc(msg)}</span></div>`;
}
// The screen's content, after the shell's fixed anchors.
const paint = (html) => repaint(screen, html);

let ctx = null;
let tab = TABS.some(([k]) => k === param('tab')) ? param('tab') : 'litters';
const filters = {};

async function load() {
  const today = todayYMD();
  const [dogs, litters, pairings, heats, vet, progesterone, upcoming] = await Promise.all([
    dogRepo.getAll({ includeArchived: true, includePedigreeOnly: true }),
    litterRepo.getAll({ includeArchived: true }),
    pairingRepo.getAll({ includeArchived: true }),
    eventRepo.getByType('heat_cycle'),
    eventRepo.getByType('vet_visit'),
    eventRepo.getByType('progesterone_test'),
    eventRepo.getUpcoming()
  ]);
  const byId = new Map(dogs.map((d) => [d.id, d]));
  const nameOf = (id) => (byId.has(id) ? dogName(byId.get(id)) : '');
  const pupsOf = new Map();
  for (const d of dogs) if (d.litter_id) pupsOf.set(d.litter_id, [...(pupsOf.get(d.litter_id) || []), d]);
  const partners = new Map();
  if (editionFlags.fosterArrangement && litters.some((l) => l.foster_partner_contact_id)) {
    const { contactRepo } = await import('../data/contactRepo.js');
    for (const c of await contactRepo.getAll({ includeArchived: true })) partners.set(c.id, c.name);
  }
  // Whose turn it is, on a litter with its picks open.
  const turnsOf = new Map();
  if (editionFlags.waitlist && litters.some((l) => l.picks_opened_date && !l.is_archived)) {
    const [{ waitlistOfferRepo }, { waitlistEntryRepo }, { contactRepo }, { openTurns, entryName }] = await Promise.all([
      import('../data/waitlistOfferRepo.js'), import('../data/waitlistEntryRepo.js'), import('../data/contactRepo.js'), import('../data/waitlistRules.js')
    ]);
    const [offers, entries, contacts] = await Promise.all([waitlistOfferRepo.getAll(), waitlistEntryRepo.getAll({ includeArchived: true }), contactRepo.getAll({ includeArchived: true })]);
    const entry = new Map(entries.map((e) => [e.id, e])), contact = new Map(contacts.map((c) => [c.id, c]));
    for (const t of openTurns(offers)) {
      const e = entry.get(t.entry_id);
      if (!e) continue;
      for (const id of new Set(t.offers.map((o) => o.litter_id))) turnsOf.set(id, [...(turnsOf.get(id) || []), entryName(e, contact.get(e.contact_id))]);
    }
  }
  return {
    whelping: await whelpingByLitter(litters, dogs), turnsOf, pickups: upcoming.filter((e) => e.event_type === 'placement'),
    today, dogs, byId, nameOf, pupsOf, partners, damEvents: [...heats, ...vet, ...progesterone],
    allLitters: litters, allPairings: pairings,
    litters: inScopeOnly(litters), pairings: inScopeOnly(pairings),
    pairingById: new Map(pairings.map((p) => [p.id, p])),
    litterOf: new Map(litters.filter((l) => l.pairing_id && !l.is_archived).map((l) => [l.pairing_id, l])),
    dams: breedingDogs(dogs.filter(dogInScope), 'female').sort((a, b) => (a.call_name || '').localeCompare(b.call_name || ''))
  };
}
// The year shows once it isn't this one.
const say = (ymd) => (String(ymd).slice(0, 4) === ctx.today.slice(0, 4) ? shortDate(ymd) : fmtDate(ymd));
const cross = (x) => `${ctx.nameOf(x.dam_id) || 'Unknown'} × ${ctx.nameOf(x.sire_id) || 'Unknown'}`;

function filterOf(key) {
  if (filters[key]) return filters[key];
  const def = key === 'litters'
    ? litterFilterDef({ nameOf: ctx.nameOf, breedOf: (id) => ctx.byId.get(id)?.breed || '', anyFoster: ctx.litters.some((l) => l.foster_direction), today: ctx.today })
    : pairingFilterDef({ nameOf: ctx.nameOf, today: ctx.today });
  filters[key] = createFilter({ key: `breedings:${key}`, def, onChange: draw });
  filters[key].setSheetItems(() => ctx[key]);
  return filters[key];
}
// A list under its filter bar, its archived records one tap away.
function listed(key, sorted) {
  const f = filterOf(key);
  const showArch = f.state.showArchived || f.archivedAsked();
  const found = f.apply(sorted);
  const list = showArch ? found : found.filter((x) => !x.is_archived);
  const archN = found.filter((x) => x.is_archived).length;
  const link = f.archivedAsked() ? ''
    : f.state.showArchived ? `<button type="button" class="set-link" data-arch="hide">${icon('folder')}Hide archived</button>`
      : archN ? `<button type="button" class="set-link" data-arch="show">${icon('folder')}${archN} archived · Show them</button>` : '';
  const total = showArch ? sorted.length : sorted.filter((x) => !x.is_archived).length;
  return { list, link, bar: f.barHtml({ shown: list.length, total, placeholder: `Search ${key}` }) };
}

function litterHtml(l) {
  const title = l.nickname ? `${l.nickname} · ${cross(l)}` : cross(l);
  const c = litterCard(l, {
    pups: (ctx.pupsOf.get(l.id) || []).filter((d) => !d.pedigree_only), pairing: ctx.pairingById.get(l.pairing_id) || null,
    fosterPartner: ctx.partners.get(l.foster_partner_contact_id) || '',
    pickups: ctx.pickups, turnNames: ctx.turnsOf.get(l.id) || [], whelping: ctx.whelping.get(l.id) || null, today: ctx.today, fmt: say
  });
  return `<button type="button" class="litter" data-href="litter.html?id=${enc(l.id)}"><span class="litter-top"><b>${esc(title)}</b>${l.is_archived ? archPill : pill(c.pill)}${chev}</span><span class="litter-meta">${c.facts.map(([a, b]) => `<div>${esc(a)}<strong>${esc(b)}</strong></div>`).join('')}</span>${c.pct == null || l.is_archived ? '' : `<span class="progress" aria-hidden="true"><span style="width:${c.pct}%"></span></span>`}${c.line ? `<span class="row-s">${esc(c.line)}</span>` : ''}</button>`;
}
function drawLitters() {
  if (!ctx.litters.length) {
    // A pairing on the way is her next litter: it shows here, not "No litters yet".
    const coming = newestPairings(ctx.pairings).filter((p) => !p.is_archived && !ENDED_PAIRING.has(p.status) && p.status !== 'whelped');
    if (coming.length) {
      return `${rows(coming.map((p) => row({ icon: 'heart-handshake', title: comingLine(p, { name: cross(p), fmt: say }), sub: 'Its litter shows here once it’s added', href: `pairing.html?id=${enc(p.id)}` })))}<button type="button" class="primary-btn" data-href="${ADD}">${icon('plus')}Add breeding</button>`;
    }
  }
  if (!ctx.litters.length) return empty('paw-print', 'No litters yet.', { btn: 'Add breeding', href: ADD });
  const { list, link, bar } = listed('litters', newestLitters(ctx.litters));
  return `${bar}<div class="litters-grid">${list.map(litterHtml).join('') || '<p class="lede">No litters match.</p>'}</div>${link}`;
}

// Built only when a planned pairing is listed; warnings are for a breeding she can still change.
let kin = null;
function pairingHtml(p) {
  const planned = p.status === 'planned' && !p.is_archived;
  if (planned) kin ||= createKinship(ctx.dogs);
  const warns = planned ? pairingWarnings(kin, p.sire_id, p.dam_id, { recordedCoi: p.recorded_coi, nameOf: (id) => ctx.nameOf(id) || 'Unknown' }) : [];
  const coi = planned ? pairCoi(kin, p.sire_id, p.dam_id, p.recorded_coi)?.text || '' : '';
  const litter = ctx.litterOf.get(p.id) || null;
  const pups = litter ? Number(litter.puppies_born_alive ?? litter.puppies_born_total) || (ctx.pupsOf.get(litter.id) || []).length : 0;
  return row({
    icon: warns.length ? 'triangle-alert' : 'heart-handshake', tone: warns.length ? 'red' : '',
    title: cross(p), extra: p.is_archived ? archPill : pill(pairingPill(p)),
    sub: warns.length ? warns.map((w) => w.text).join(' · ') : [pairingLine(p, { litter, pups, fmt: say }), ENDED_PAIRING.has(p.status) ? '' : coi].filter(Boolean).join(' · '),
    href: `pairing.html?id=${enc(p.id)}`
  });
}
function drawPairings() {
  if (!ctx.pairings.length) return empty('heart-handshake', 'No pairings yet.', { btn: 'Add breeding', href: ADD });
  const { list, link, bar } = listed('pairings', newestPairings(ctx.pairings));
  return `${bar}${rows(list.map(pairingHtml)) || '<p class="lede">No pairings match.</p>'}${link}`;
}

function drawActive() {
  // Her dams in this kennel, but every pairing and litter: one may be filed under the other.
  const list = activeDams({ dogs: ctx.dams, events: ctx.damEvents, pairings: ctx.allPairings, litters: ctx.allLitters, whelping: ctx.whelping, today: ctx.today, fmt: say });
  if (!list.length) return empty('flame', 'Your breeding females show here, with their heats and pregnancies.', { btn: 'Add dog', href: 'dog-edit.html?new=1' });
  return `${rows(list.map((x) => row({ icon: x.icon, tone: x.tone, title: dogName(x.dog), extra: pill(x.pill), sub: x.line, href: `dog.html?id=${enc(x.dog.id)}` })))}<button type="button" class="primary-btn" data-heat>${icon('flame')}Log a heat</button>`;
}

function draw() {
  const chips = TABS.map(([k, l]) => `<button type="button" class="chip" data-tab="${k}" aria-pressed="${tab === k}">${l}</button>`).join('');
  paint(`<div class="chips">${chips}</div>${tab === 'pairings' ? drawPairings() : tab === 'active' ? drawActive() : drawLitters()}`);
}

// --- More (⋯) and "Whose heat?", in a sheet -------------------------------------------------
let menuHost = null;
function closeMenu() { if (menuHost) menuHost.innerHTML = ''; }
function openMenu(title, body) {
  if (!menuHost) {
    menuHost = document.createElement('div');
    (document.getElementById('app') || document.body).appendChild(menuHost);
    menuHost.addEventListener('click', (e) => {
      if (e.target.matches('.sheet-back') || e.target.closest('[data-sclose]:not(.sheet-back)')) { closeMenu(); return; }
      if (e.target.closest('[data-heat]')) { askHeat(); return; }
      const ex = e.target.closest('[data-export]');
      if (ex) { closeMenu(); exportList(ex.dataset.export).catch((err) => showError(err.message || String(err))); return; }
      const go = e.target.closest('[data-href]');
      if (go) { closeMenu(); location.href = go.dataset.href; }
    });
  }
  menuHost.innerHTML = `<div class="sheet-back" data-sclose><div class="sheet menu-sheet" role="dialog" aria-label="${esc(title)}"><div class="sheet-h"><h2>${esc(title)}</h2><button type="button" class="ghost" data-sclose>${icon('x')}Close</button></div>${body}</div></div>`;
}
// The list as she has it filtered; archived ones only when they're showing.
async function exportList(key) {
  const { list } = listed(key, (key === 'litters' ? newestLitters : newestPairings)(ctx[key]));
  const t = exportTable(key, list, ctx.nameOf, ctx.today);
  const [{ downloadCsv }, { default: Papa }] = await Promise.all([import('../assets/listView.js'), import('../vendor/papaparse.min.mjs')]);
  downloadCsv(t.file, Papa.unparse({ fields: t.fields, data: t.rows }, { escapeFormulae: true }));
}
function askHeat() {
  const list = ctx?.dams || [];
  openMenu('Whose heat?', list.length
    ? rows(list.map((d) => row({ icon: 'flame', tone: 'amber', title: dogName(d), sub: 'Log when it started', href: `dog-event.html?dog=${enc(d.id)}&type=heat_cycle` })))
    : empty('flame', 'Add a breeding female first.', { btn: 'Add dog', href: 'dog-edit.html?new=1' }));
}
document.addEventListener('kennelos:shell-more', () => {
  if (!ctx) return;
  openMenu('More', rows([
    row({ icon: 'flame', tone: 'amber', title: 'Log a heat', sub: 'Pick her, then when it started', attr: 'data-heat' }),
    ...[['litters', 'Export litters'], ['pairings', 'Export pairings']].filter(([k]) => ctx[k].length)
      .map(([k, t]) => row({ icon: 'save', title: t, sub: 'A spreadsheet of the ones listed', attr: `data-export="${k}"` }))
  ]));
});
document.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeMenu(); });

// --- wiring ---------------------------------------------------------------------------------
screen.addEventListener('click', (e) => {
  if (!ctx) return;
  if (tab !== 'active' && filters[tab]?.handle(e)) return;
  const b = e.target.closest('[data-tab], [data-arch], [data-heat], [data-href]');
  if (!b || !screen.contains(b)) return;
  if (b.dataset.tab) {
    tab = b.dataset.tab;
    // The back arrow returns to the list she was on (navHistory keeps this address).
    history.replaceState(history.state, '', tab === 'litters' ? 'breeding.html' : `breeding.html?tab=${tab}`);
    draw();
  } else if (b.dataset.arch) {
    filters[tab].state.showArchived = b.dataset.arch === 'show';
    filters[tab].save();
    draw();
  } else if (b.hasAttribute('data-heat')) askHeat();
  else location.href = b.dataset.href;
});
screen.addEventListener('input', (e) => { if (ctx && tab !== 'active') filters[tab]?.handle(e); });

load().then((data) => { ctx = data; draw(); }).catch((e) => showError(e.message || String(e)));
