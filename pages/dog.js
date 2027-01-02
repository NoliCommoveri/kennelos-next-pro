// dog.js — a dog's hub in the forest look (UI Redesign plan Phase 3, batch A, §5.8; the
// prototype's S.dog and dogsec "profile"; what shows is data/dogHub.js):
//   - dog.html?id=: the header card (sex and status pills, the registered name, age · sire ×
//     dam · color); Bring into use on a pedigree-only ancestor (§5.7 item 1: opens Edit with
//     ownership and status to choose); Bring back on an archived dog where the edition
//     archives; a puppy's plan as a stage bar (its chips change the plan; Placed comes from a
//     sale); what needs her (to-dos past their date, planned pairings her warnings flag); the
//     section tiles (data/dogHub.hubTiles), and a contract waiting on a signature in what needs
//     her. Relatives' line is worked out here (data/dogSections.relativesOf).
//   - dog.html?id=&s=history | health | pedigree (batch B): the section's own module, loaded
//     only when opened (assets/dogHistoryView.js, dogHealthView.js, dogPedigreeView.js);
//     the hub's records aren't read for them. History's band has Add event.
//   - dog.html?id=&s=sale | breedings | contracts | shows | expenses | relatives (batch C): the
//     same, each its own module (assets/dogSaleView.js, dogBreedingsView.js, dogContractsView.js,
//     dogShowsView.js, dogExpensesView.js, dogRelativesView.js); a Pro section opens only where
//     the edition has it. The old &s=litters and &s=pairings land on Breedings.
//   - dog.html?id=&s=profile: Details, the record as facts in groups (Identity, Registration
//     with the Recorded COI and its own Change, Family, In your program, Online, Notes), with
//     Edit in the band (dog-edit.html).
// Old addresses still land (dogHub.oldAddressTarget): ?new=1 and ?pick= go to dog-edit.html;
// openEvent= and logEvent= to dog-event.html; #offspring to the Pedigree section.
// A dog page reached by id is never scope-filtered (Multi-Kennel Scope Spec §7); another
// kennel's dog says so above the card. The Demo is read-only: Edit opens but saves nothing,
// and a move on the hub says why it can't.
import { dogRepo, dogName as nameOf, showsCollar } from '../data/dogRepo.js';
import { contactRepo } from '../data/contactRepo.js';
import { litterRepo } from '../data/litterRepo.js';
import { pairingRepo } from '../data/pairingRepo.js';
import { saleRepo } from '../data/saleRepo.js';
import { kennelRepo } from '../data/kennelRepo.js';
import { eventRepo } from '../data/eventRepo.js';
import { expenseRepo } from '../data/expenseRepo.js';
import { editionFlags } from '../data/editionConfig.js';
import { isReadOnly } from '../data/demoMode.js';
import { todayYMD, formatYMD } from '../data/dateUtils.js';
import { createKinship } from '../data/kinship.js';
import { pairingWarnings } from '../data/pairingWarnings.js';
import { titlesOf } from '../data/dogTitles.js';
import { collarLabel, isCollar } from '../data/collarColor.js';
import { websiteLinkOffered, goesWithLitters } from '../data/kennelportApi.js';
import { SEX, DOG_STATUS, DISPOSITION, OWNERSHIP_TYPE, REGISTRATION_TYPE, COI_METHOD_SUGGESTIONS, descriptor, LIVES_WITH_REASON, isNotHomeYet } from '../data/vocab.js';
import { registryLabel } from '../data/registryCountries.js';
import { hubHead, hubStage, hubAttention, hubTiles, oldAddressTarget, isOwned } from '../data/dogHub.js';
import { contractGroups, relativesOf } from '../data/dogSections.js';
import { esc, param, safeHref } from '../assets/ui.js';
import { repaint } from '../assets/forestPaint.js';
import { icon } from '../assets/icon.js';
import { formKit, wireForm, settleForms } from '../assets/forestForm.js';
import { toast } from '../assets/forestToast.js';
import { renderDogScopeNotice } from '../assets/kennelScopeUI.js';
import { redrawAppbar } from '../nav.js';

const screen = document.getElementById('screen');
const errorBox = document.getElementById('page-error');
const chev = `<span class="chev">${icon('chevron-right')}</span>`;
const pill = (p) => (p ? `<span class="pill ${esc(p[1])}">${esc(p[0])}</span>` : '');
const fmt = (iso) => (/^\d{4}-\d{2}-\d{2}$/.test(iso || '') ? new Date(`${iso}T12:00:00`).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }) : '');
const label = (vocab, v) => (v ? descriptor(vocab, v)?.label || v : '');
const enc = encodeURIComponent;

function showError(msg) {
  errorBox.hidden = false;
  errorBox.innerHTML = `<div class="stub-note warn">${icon('circle-alert')}<span>${esc(msg)}</span></div>`;
}
const paint = (html) => repaint(screen, html);
const rowHtml = ({ icon: ic, tone = '', title, sub = '', href = '', attr = '' }) =>
  `<button type="button" class="row" ${href ? `data-href="${esc(href)}"` : ''} ${attr}><span class="row-ic ${esc(tone)}">${icon(ic)}</span><span class="row-main"><span class="row-t">${esc(title)}</span>${sub ? `<span class="row-s">${esc(sub)}</span>` : ''}</span><span class="row-end">${chev}</span></button>`;
const facts = (pairs) => {
  const shown = pairs.filter(([, v]) => v);
  return shown.length ? `<dl class="facts">${shown.map(([k, v]) => `<div class="fact"><dt>${esc(k)}</dt><dd>${v}</dd></div>`).join('')}</dl>` : '';
};
const factCard = (title, pairs, end = '') => {
  const body = facts(pairs);
  return body || end ? `<section class="card"><div class="section-h"><h2>${esc(title)}</h2>${end}</div>${body}</section>` : '';
};

let D = null; // the records
const ui = { coi: null };

async function load(id) {
  const dog = await dogRepo.getById(id);
  if (!dog) return null;
  const today = todayYMD();
  const [dogs, contacts, litters, pairings, sales, kennels, events, expenses, overdue, studServices, contracts, documents] = await Promise.all([
    dogRepo.getAll({ includeArchived: true, includePedigreeOnly: true }),
    contactRepo.getAll({ includeArchived: true }),
    litterRepo.getAll({ includeArchived: true }),
    pairingRepo.getAll(),
    saleRepo.getByDog(id),
    kennelRepo.getAll({ includeArchived: true }),
    eventRepo.getForSubject('dog', id),
    expenseRepo.getForSubject('dog', id),
    eventRepo.getOverdue().catch(() => []),
    editionFlags.studServices ? import('../data/studServiceRepo.js').then((m) => m.studServiceRepo.getAll()) : [],
    editionFlags.contracts ? import('../data/contractRepo.js').then((m) => m.contractRepo.getAll()) : [],
    editionFlags.documents ? import('../data/documentRepo.js').then((m) => m.documentRepo.getByDog(id)) : []
  ]);
  return {
    dog, today, dogs, litters, pairings, sales, events, expenses, overdue, studServices, contracts, documents,
    dogsById: new Map(dogs.map((d) => [d.id, d])),
    contactsById: new Map(contacts.map((c) => [c.id, c])),
    littersById: new Map(litters.map((l) => [l.id, l])),
    kennelsById: new Map(kennels.map((k) => [k.id, k]))
  };
}
// The day a record was made, here: a status dated that day says when she typed it, not since when.
const localDay = (iso) => (iso ? formatYMD(new Date(iso)) : '');
const contactName = (id) => D.contactsById.get(id)?.name || '';

// --- the hub ------------------------------------------------------------------------------
function warnFor(kin) {
  return (p) => pairingWarnings(kin, p.sire_id, p.dam_id, { recordedCoi: p.recorded_coi, nameOf: (id) => nameOf(D.dogsById.get(id)) });
}

function stageHtml(st, open) {
  if (!st) return '';
  const btns = st.btns.length && !open
    ? `<div class="sb-btns">${st.btns.map((b) => `<button type="button" class="sb-btn" ${b.href ? `data-href="${esc(b.href)}"` : `data-disp="${esc(b.disp)}"`}>${b.icon ? icon(b.icon) : ''}${esc(b.label)}</button>`).join('')}</div>` : '';
  const picks = open ? `<div class="sb-picks"><div class="chips wrap">${st.picks.map((p) => `<button type="button" class="chip" ${p.locked ? 'disabled' : `data-disp="${esc(p.disp)}"`} aria-pressed="${p.on}">${esc(p.label)}</button>`).join('')}</div>${st.note ? `<p class="sb-note">${esc(st.note)}</p>` : ''}</div>` : '';
  const change = st.picks.length;
  return `<section class="stage-bar ${esc(st.tone)}"><div class="sb-top">${change ? `<button type="button" class="sb-stage" data-stage aria-expanded="${open}" aria-label="Plan: ${esc(st.label)}. Change">${esc(st.label)}${icon(open ? 'chevron-up' : 'chevron-down')}</button>` : `<span class="sb-stage">${esc(st.label)}</span>`}${st.line ? `<span class="sb-line">${esc(st.line)}</span>` : ''}</div>${btns}${picks}</section>`;
}

function drawHub() {
  const { dog, today, dogsById } = D;
  const head = hubHead(dog, { dogsById, today });
  const ro = isReadOnly();
  const st = hubStage(dog, { sales: D.sales, buyerName: contactName, events: D.events, litter: D.littersById.get(dog.litter_id) || null, today });
  const kin = D.pairings.some((p) => p.status === 'planned' && (p.sire_id === dog.id || p.dam_id === dog.id)) ? createKinship(D.dogs) : null;
  const cg = editionFlags.contracts ? contractGroups(dog, { contracts: D.contracts, sales: D.sales, studServices: D.studServices }) : { toSign: [] };
  const signer = (c) => contactName(c.related_contact_id) || contactName(D.sales.find((x) => x.id === c.related_sale_id)?.buyer_contact_id) || contactName(D.studServices.find((x) => x.id === c.related_stud_service_id)?.partner_contact_id);
  const attn = hubAttention(dog, { overdue: D.overdue, pairings: D.pairings, warnFor: kin ? warnFor(kin) : () => [], dogsById, today, toSign: cg.toSign, signerName: signer });
  const relatives = editionFlags.lineManagement && !dog.pedigree_only
    ? relativesOf(dog, D.dogs.filter((d) => isOwned(d) && !d.is_archived), kin || createKinship(D.dogs)).line : '';
  const tiles = hubTiles(dog, { ...D, buyerName: contactName, flags: editionFlags, today, relatives });
  const him = dog.sex === 'male' ? 'him' : 'her';
  const top = [];
  if (dog.pedigree_only && !dog.is_archived) top.push(rowHtml({ icon: 'house-plus', tone: 'green', title: 'Bring into use', sub: `Make ${head.name} one of your dogs: choose an ownership and status`, href: `dog-edit.html?id=${enc(dog.id)}&bringin=1` }));
  if (!ro && dog.is_archived && editionFlags.manualDogArchive) top.push(rowHtml({ icon: 'folder', tone: 'gray', title: 'Bring back', sub: `Archived. Bring ${him} back into your lists`, attr: 'data-unarchive' }));
  if (!ro && !dog.is_archived && isNotHomeYet(dog)) top.push(rowHtml({ icon: 'house-plus', tone: 'green', title: 'Home now', sub: [contactName(dog.lives_with_contact_id) && `Still with ${contactName(dog.lives_with_contact_id)}`, dog.expected_home_date ? `expected ${fmt(dog.expected_home_date)}` : 'no date yet'].filter(Boolean).join(' · '), attr: 'data-homenow' }));
  paint(`<div id="scope-notice"></div>
    <section class="card hub-head"><div class="hub-pills">${head.sex ? `<span class="sex ${head.sex}" aria-label="${head.sex === 'm' ? 'Male' : 'Female'}">${head.sex === 'm' ? 'M' : 'F'}</span>` : ''}${head.pills.map(pill).join('')}</div>${head.reg ? `<div class="hub-reg">${esc(head.reg)}</div>` : ''}${head.line ? `<div class="hub-line">${esc(head.line)}</div>` : ''}</section>
    ${top.length ? `<section class="card big-rows"><div class="rows">${top.join('')}</div></section>` : ''}
    ${stageHtml(st, ui.stageOpen)}
    ${attn.length ? `<section class="card"><div class="rows">${attn.map((a) => rowHtml(a)).join('')}</div></section>` : ''}
    <div class="sec-grid">${tiles.map((t) => `<button type="button" class="sec-tile" data-href="${esc(t.href)}">${icon(t.icon)}<b>${esc(t.title)}</b><span>${esc(t.sub)}</span></button>`).join('')}</div>`);
  renderDogScopeNotice(document.getElementById('scope-notice'), dog);
}

async function setDisposition(disp) {
  const { dog } = D;
  if (dog.disposition === disp) { ui.stageOpen = false; drawHub(); return; }
  try {
    D.dog = await dogRepo.update(dog.id, { disposition: disp });
  } catch (e) { toast(e.message || String(e)); return; }
  ui.stageOpen = false;
  drawHub();
  toast(`${nameOf(D.dog)}: ${label(DISPOSITION, disp)}`);
  // Marked Keeping: offer her kennel's planned tests for the breed (as Edit does).
  if (disp === 'keeping') {
    const { offerKeeperTests } = await import('../assets/keeperTests.js');
    if (await offerKeeperTests(D.dog)) { D.dog = await dogRepo.getById(dog.id); drawHub(); }
  }
}

// --- Details ------------------------------------------------------------------------------
function dogLink(id) {
  const d = id && D.dogsById.get(id);
  return d ? `<a class="link" href="dog.html?id=${enc(d.id)}">${esc(nameOf(d))}</a>` : '';
}
function litterText(id) {
  const l = id && D.littersById.get(id);
  if (!l) return '';
  const n = (x) => nameOf(D.dogsById.get(x)) || '—';
  return `<a class="link" href="litter.html?id=${enc(l.id)}">${esc(`${n(l.dam_id)} × ${n(l.sire_id)}`)}${l.whelp_date ? ` · ${esc(fmt(l.whelp_date))}` : ''}</a>`;
}
function coiForm() {
  const kit = formKit(ui.coi, ui);
  return `<section class="card app-card"><div class="f-head"><h2>Recorded COI</h2><span>From your lab or registry</span></div><div class="form-stack">
    ${kit.fIn('value', 'COI (%)', { type: 'number', ph: 'e.g. 6.25', hint: 'Leave it blank and save to remove it.' })}
    ${kit.fChips('method', 'How it was worked out', [...new Set([...COI_METHOD_SUGGESTIONS, ui.coi.method].filter(Boolean))].map((m) => [m, m[0].toUpperCase() + m.slice(1)]), { toggle: true })}
    <div class="dates">${kit.fIn('source', 'Source', { ph: 'e.g. Embark' })}${kit.fIn('as_of_date', 'As of', { type: 'date' })}</div>
    <div class="actions-2"><button type="button" class="btn-2" data-coicancel>Cancel</button><button type="button" class="primary-btn" data-coisave>${icon('check')}Save</button></div>
  </div></section>`;
}
function drawDetails() {
  const { dog } = D;
  const d = dog;
  const ro = isReadOnly();
  const titles = titlesOf(d, D.events.filter((e) => e.event_type === 'title_earned' && !e.is_archived)).map((t) => t.abbr).filter(Boolean);
  const country = String(d.country_of_origin || '').trim() || (d.imported ? String(d.import_country || '').trim() : '');
  const regs = (d.additional_registrations || []).filter((r) => r && (r.registry || r.registration_number))
    .map((r) => esc([registryLabel(r.registry, country), r.registration_number].filter(Boolean).join(' · ')) + (r.registered_name ? ` <small>as ${esc(r.registered_name)}</small>` : '')).join('<br>');
  const coi = d.recorded_coi && d.recorded_coi.value != null ? d.recorded_coi : null;
  const coiText = coi ? `${esc(coi.value)}%${coi.method || coi.source ? ` <small>${esc([coi.method, coi.source, coi.as_of_date && fmt(coi.as_of_date)].filter(Boolean).join(' · '))}</small>` : ''}` : '';
  const coOwners = (d.co_owner_contact_ids || []).map(contactName).filter(Boolean).join(', ');
  const mine = !d.pedigree_only;
  const site = websiteLinkOffered();
  const withLitters = site && goesWithLitters(d, D.kennelsById);
  const coiChange = ro ? '' : `<button type="button" class="link" data-coiedit>${coi ? 'Change COI' : 'Add COI'}</button>`;
  paint(`${factCard('Identity', [
      ['Call name', esc(d.call_name)], ['Registered name', esc(d.registered_name)], ['Sex', esc(label(SEX, d.sex))],
      ['Born', d.date_of_birth ? esc(fmt(d.date_of_birth)) + (d.dob_is_estimated ? ' <small>(estimated)</small>' : '') : ''],
      ['Died', esc(fmt(d.date_of_death))], ['Color', esc(d.color_markings)], ['Breed', esc(d.breed)],
      ['Collar', showsCollar(d) && isCollar(d.collar_color) ? esc(collarLabel(d.collar_color)) : ''], ['Titles', esc(titles.join(' '))]
    ])}
    ${ui.coi ? coiForm() : factCard('Registration', [
      ['Registry', esc(registryLabel(d.registry, country))], ['Number', esc(d.registration_number)], ['Other registrations', regs],
      ['Microchip', esc(d.microchip_id)], ['Imported', d.imported ? 'Yes' : ''], ['Country of origin', esc(country)], ['Recorded COI', coiText]
    ], coiChange)}
    ${factCard('Family', [['Sire', dogLink(d.sire_id)], ['Dam', dogLink(d.dam_id)], ['Litter', litterText(d.litter_id)], ['Breeder kennel', esc(D.kennelsById.get(d.breeder_kennel_id)?.kennel_name || '')]])}
    ${mine ? factCard('In your program', [
      ['Status', esc(label(DOG_STATUS, d.status)) + (d.status_date && d.status_date !== localDay(d.created_at) ? ` <small>since ${esc(fmt(d.status_date))}</small>` : '')],
      ['Plan', d.status === 'puppy' ? esc(label(DISPOSITION, d.disposition || 'undecided')) : ''],
      ['Intended registration', d.status === 'puppy' ? esc(label(REGISTRATION_TYPE, d.intended_registration)) : ''],
      ['Ownership', esc(label(OWNERSHIP_TYPE, d.ownership_type))], ['Owner', esc(contactName(d.owner_contact_id))], ['Co-owners', esc(coOwners)],
      ['Lives with', d.ownership_type === 'co_owned' || d.lives_with_contact_id ? esc(d.lives_with_contact_id ? contactName(d.lives_with_contact_id) : 'You') + (d.lives_with_reason ? ` <small>${esc(label(LIVES_WITH_REASON, d.lives_with_reason).toLowerCase())}</small>` : '') : ''],
      ['Expected home', isNotHomeYet(d) ? esc(fmt(d.expected_home_date)) || 'No date yet' : ''],
      ['Kennel', editionFlags.multiKennel ? esc(D.kennelsById.get(d.kennel_id)?.kennel_name || '') : '']
    ]) : ''}
    ${mine ? factCard('Online', [
      ['Photos link', d.url ? `<a class="link" href="${esc(safeHref(d.url))}" target="_blank" rel="noopener noreferrer">${esc(d.url)}</a>` : ''],
      ['Photos on family pages', editionFlags.waitlist && d.url ? (d.photos_online ? 'Shown' : 'Hidden') : ''],
      ['On your website', withLitters ? 'With the litters and pairings you show' : site ? (d.show_on_website ? 'Shown' : 'Hidden') : ''],
      ['Heats on your website', site && !withLitters && d.sex === 'female' && d.show_on_website ? (d.heats_online ? 'Shown' : 'Hidden') : '']
    ]) : ''}
    ${d.notes ? `<section class="card"><div class="section-h"><h2>Notes</h2></div><p class="lede" style="padding:0 14px 14px;margin:0;white-space:pre-wrap">${esc(d.notes)}</p></section>` : ''}`);
}

async function saveCoi() {
  const f = ui.coi;
  if (coiKit.missing(() => { const n = String(ui.coi?.value ?? '').trim(); return n === '' || Number(n) >= 0 ? [] : [['value', 'A COI is a number, like 6.25']]; })) return;
  const raw = String(f.value ?? '').trim();
  let recorded_coi = null;
  if (raw !== '') {
    const n = Number(raw);
    recorded_coi = { value: n, method: f.method || null, source: String(f.source || '').trim() || null, as_of_date: f.as_of_date || null };
  }
  try { D.dog = await dogRepo.update(D.dog.id, { recorded_coi }); } catch (e) { toast(e.message || String(e)); return; }
  ui.coi = null;
  settleForms();
  drawDetails();
  toast(recorded_coi ? 'COI saved' : 'COI removed');
}

// --- wiring -------------------------------------------------------------------------------
let section = null;
const draw = () => (section === 'profile' ? drawDetails() : drawHub());

screen.addEventListener('click', async (e) => {
  const b = e.target.closest('button, a');
  if (!b || !screen.contains(b) || b.tagName === 'A') return;
  if (b.dataset.href) { location.href = b.dataset.href; return; }
  if (b.hasAttribute('data-stage')) { ui.stageOpen = !ui.stageOpen; drawHub(); return; }
  if (b.dataset.disp) { setDisposition(b.dataset.disp); return; }
  if (b.hasAttribute('data-homenow')) {
    b.disabled = true; // a double tap never logs two Came home events
    try {
      await (await import('../data/homecoming.js')).dogIsHome(D.dog.id);
      D = await load(D.dog.id);
    } catch (err) { b.disabled = false; toast(err.message || String(err)); return; }
    drawHub();
    toast(`${nameOf(D.dog)} is home`);
    return;
  }
  if (b.hasAttribute('data-unarchive')) {
    try { D.dog = await dogRepo.unarchive(D.dog.id); } catch (err) { toast(err.message || String(err)); return; }
    drawHub();
    toast(`${nameOf(D.dog)} is back`);
    return;
  }
  if (b.hasAttribute('data-coiedit')) {
    const c = D.dog.recorded_coi || {};
    ui.coi = { value: c.value ?? '', method: c.method || '', source: c.source || '', as_of_date: c.as_of_date || '' };
    drawDetails();
    return;
  }
  if (b.hasAttribute('data-coicancel')) { ui.coi = null; settleForms(); drawDetails(); return; }
  if (b.hasAttribute('data-coisave')) saveCoi();
});
// The COI form's own fields (a chip redraws; typing doesn't).
const coiKit = { state: new Proxy({}, { get: (_, k) => ui.coi?.[k], set: (_, k, v) => { if (ui.coi) ui.coi[k] = v; return true; } }), ui, coerce: (k, v) => v };
wireForm(screen, coiKit, { redraw: () => { if (section === 'profile') drawDetails(); } });

// The sections with their own module: the band's title and action, and the view.
const VIEWS = {
  history: { title: 'History', load: () => import('../assets/dogHistoryView.js').then((m) => m.mountHistory), add: (id) => ({ shellAction: 'Add event', shellActionGo: `pages/dog-event.html?dog=${enc(id)}`, shellActionIcon: 'plus' }) },
  health: { title: 'Health tests', load: () => import('../assets/dogHealthView.js').then((m) => m.mountHealth) },
  pedigree: { title: 'Pedigree', load: () => import('../assets/dogPedigreeView.js').then((m) => m.mountPedigree) },
  // Batch C (§5.8): every remaining tile.
  sale: { title: 'Sale', load: () => import('../assets/dogSaleView.js').then((m) => m.mountSale) },
  breedings: { title: 'Breedings', load: () => import('../assets/dogBreedingsView.js').then((m) => m.mountBreedings) },
  contracts: { title: 'Contracts', flag: 'contracts', load: () => import('../assets/dogContractsView.js').then((m) => m.mountContracts) },
  shows: { title: 'Shows & titles', flag: 'shows', load: () => import('../assets/dogShowsView.js').then((m) => m.mountShows) },
  expenses: { title: 'Expenses', load: () => import('../assets/dogExpensesView.js').then((m) => m.mountExpenses) },
  relatives: { title: 'Relatives', flag: 'lineManagement', load: () => import('../assets/dogRelativesView.js').then((m) => m.mountRelatives) }
};

async function mountView(key, id) {
  const v = VIEWS[key];
  const [dog, mount] = await Promise.all([dogRepo.getById(id), v.load()]);
  if (!dog) { showError('That dog isn’t in your records. It may have been deleted.'); return; }
  const name = nameOf(dog);
  document.title = `${v.title} · ${name} — KennelOS`;
  Object.assign(screen.dataset, { shellTitle: v.title, shellSub: name }, v.add ? v.add(dog.id) : {});
  redrawAppbar();
  await mount({ screen, paint, dog });
}

async function main() {
  const target = oldAddressTarget(new URLSearchParams(location.search), location.hash);
  if (target) { location.replace(target); return; }
  const id = param('id');
  if (!id) { showError('No dog was named. Open one from Dogs.'); return; }
  const v = VIEWS[param('s')];
  if (v && (!v.flag || editionFlags[v.flag])) { await mountView(param('s'), id); return; }
  D = await load(id);
  if (!D) { showError('That dog isn’t in your records. It may have been deleted.'); return; }
  section = param('s') === 'profile' ? 'profile' : null;
  const name = nameOf(D.dog);
  document.title = `${name} — KennelOS`;
  if (section === 'profile') {
    Object.assign(screen.dataset, { shellTitle: 'Details', shellSub: name });
    Object.assign(screen.dataset, { shellAction: 'Edit', shellActionGo: `pages/dog-edit.html?id=${enc(D.dog.id)}`, shellActionIcon: 'pencil' });
  } else {
    screen.dataset.shellTitle = name;
  }
  redrawAppbar();
  draw();
}

main().catch((e) => showError(e.message || String(e)));
