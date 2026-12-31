// litter.js — a litter's hub in the forest look (UI Redesign plan Phase 4, batch B, §5.9; the
// prototype's S.litter and S.littersec; what shows is data/litterHub.js):
//   - litter.html?id=: the header card; the stage bar, whose buttons make the next move and
//     whose picks set any stage (leaving Expected asks when they were born and how, in place;
//     then, for a litter on her website, when deposits open, or whether to take it off: §5.7
//     item 29); what needs her (a pup's or the dam's to-dos past their date); the section
//     tiles. More (⋯) has Kels (Record the birth, or Check in) and Edit.
//   - &s=<section>: Pregnancy, Puppies, Births (Whelping while it's Expected, then Finished:
//     assets/litterWhelpingView.js), Go-home, Puppy care, Puppy records, Picks,
//     History, Pricing, Income, Expenses, each its own module loaded when opened (VIEWS), and
//     Details (profile), drawn here, with Edit in the band.
// The litter leads its pairing (data/litterPairing.js), so a stage or a birth set here is
// carried there by the save. Old addresses still land (litterHub.oldAddressTarget): ?new=1,
// openEvent= and logEvent=. A litter reached by id is never scope-filtered; another kennel's
// says so above the card. The Demo is read-only: a move says why it can't.
import { litterRepo } from '../data/litterRepo.js';
import { pairingRepo } from '../data/pairingRepo.js';
import { dogRepo, dogName } from '../data/dogRepo.js';
import { saleRepo } from '../data/saleRepo.js';
import { contactRepo } from '../data/contactRepo.js';
import { kennelRepo } from '../data/kennelRepo.js';
import { eventRepo } from '../data/eventRepo.js';
import { expenseRepo } from '../data/expenseRepo.js';
import { getPrepChecks } from '../data/settings.js';
import { editionFlags } from '../data/editionConfig.js';
import { isReadOnly, readOnlyWhy } from '../data/demoMode.js';
import { websiteLinkOffered } from '../data/kennelportApi.js';
import { litterMarked } from '../data/siteExport.js';
import { todayYMD, addDaysToYMD } from '../data/dateUtils.js';
import { rosterOf, homePups } from '../data/litterCheckin.js';
import { readiness, pupSale } from '../data/prepPups.js';
import { isOpenSale, LITTER_STATUS, LITTER_DELIVERY_TYPE, FOSTER_COMP_MODEL, descriptor } from '../data/vocab.js';
import { followsWhelp, moveBirthDates } from '../data/litterPups.js';
import { pupCount } from '../data/pupCounts.js';
import { pupsNow, whelpInfo } from '../data/whelping.js';
import * as H from '../data/litterHub.js';
import { esc, param, safeHref } from '../assets/ui.js';
import { repaint } from '../assets/forestPaint.js';
import { icon } from '../assets/icon.js';
import { formKit, wireForm, settleForms } from '../assets/forestForm.js';
import { row, rows, pill, fmtDate, shortDate } from '../assets/forestRows.js';
import { toast } from '../assets/forestToast.js';
import { renderScopeNotice } from '../assets/kennelScopeUI.js';
import { redrawAppbar } from '../nav.js';

const screen = document.getElementById('screen');
const errorBox = document.getElementById('page-error');
const enc = encodeURIComponent;
const label = (vocab, v) => (v ? descriptor(vocab, v)?.label || v : '');

function showError(msg) {
  errorBox.hidden = false;
  errorBox.innerHTML = `<div class="stub-note warn">${icon('circle-alert')}<span>${esc(msg)}</span></div>`;
}
const paint = (html) => repaint(screen, html);

let D = null; // the records
const ui = { selOpen: null, stageOpen: false, born: null, ask: '' };
const say = (ymd) => (String(ymd).slice(0, 4) === D.today.slice(0, 4) ? shortDate(ymd) : fmtDate(ymd));
const wday = (ymd) => fmtDate(ymd, { weekday: 'short', month: 'short', day: 'numeric', ...(String(ymd).slice(0, 4) === D.today.slice(0, 4) ? {} : { year: 'numeric' }) });

// Everything a litter's screens say comes from here; a view re-reads it after a save.
async function load(id) {
  const litter = await litterRepo.getById(id);
  if (!litter) return null;
  const today = todayYMD();
  const [dogs, contacts, kennels, pairing, pups, events, expenses, overdue, births] = await Promise.all([
    dogRepo.getAll({ includeArchived: true, includePedigreeOnly: true }),
    contactRepo.getAll({ includeArchived: true }),
    kennelRepo.getAll({ includeArchived: true }),
    litter.pairing_id ? pairingRepo.getById(litter.pairing_id) : null,
    dogRepo.getByLitter(id),
    eventRepo.getForSubject('litter', id, { includeArchived: true }),
    expenseRepo.getForSubject('litter', id, { includeArchived: true }),
    eventRepo.getOverdue().catch(() => []),
    editionFlags.lineManagement ? import('../data/birthRecordRepo.js').then((m) => m.birthRecordRepo.forLitter(id)) : []
  ]);
  const sorted = pups.filter((d) => !d.pedigree_only).sort((a, b) => String(a.created_at || '').localeCompare(String(b.created_at || '')) || String(a.call_name || '').localeCompare(String(b.call_name || ''), undefined, { numeric: true }));
  const [sales, pupEvents, damEvents] = await Promise.all([
    Promise.all(sorted.map((d) => saleRepo.getByDog(d.id))).then((x) => x.flat().filter((s) => !s.is_archived)),
    Promise.all(sorted.map((d) => eventRepo.getForSubject('dog', d.id))).then((x) => x.flat()),
    litter.dam_id && !H.isBorn(litter) ? eventRepo.getForSubject('dog', litter.dam_id) : []
  ]);
  const dogsById = new Map(dogs.map((d) => [d.id, d]));
  const roster = rosterOf(id, sorted);
  const contactsById = new Map(contacts.map((c) => [c.id, c]));
  const nameOf = (x) => (dogsById.has(x) ? dogName(dogsById.get(x)) : '');
  // Being whelped: Expected, with pups (Tester Findings plan §1d, B4).
  const whelping = H.isBorn(litter) ? null : whelpInfo(pupsNow({ births, pups: sorted, pupEvents }));
  return {
    whelping, litter, today, dogs, dogsById, contacts, contactsById, kennels, pairing, pups: sorted, roster, sales, events, expenses, overdue, births, counts: pupCount(litter, { births, dogs: sorted, stillborn: editionFlags.lineManagement }), pupEvents, damEvents, nameOf,
    home: homePups(roster, sales),
    kennel: kennels.find((k) => k.id === litter.kennel_id) || null,
    contactName: (x) => contactsById.get(x)?.name || '',
    name: H.litterName(litter, nameOf),
    onSite: websiteLinkOffered() && litterMarked(litter, new Map(pairing ? [[pairing.id, pairing]] : []))
  };
}
const sameBreed = (a, b) => Boolean(a && b) && a.trim().toLowerCase() === b.trim().toLowerCase();
// Each sold pup still going home: { pup, sale, items, missing, pickupDate, statement }.
async function goingHome() {
  const list = D.home.map((pup) => ({ pup, sale: pupSale(D.sales.filter((s) => s.dog_id === pup.id)) })).filter((r) => r.sale && isOpenSale(r.sale));
  if (!list.length) return [];
  const [{ getSaleStatement }, contracts, feeding] = await Promise.all([
    import('../data/incomeView.js'),
    editionFlags.contracts ? import('../data/contractRepo.js').then((m) => m.contractRepo.getAll()) : [],
    editionFlags.feedingSchedule ? import('../data/breedFeedingScheduleRepo.js').then((m) => m.breedFeedingScheduleRepo.getAll()) : []
  ]);
  return Promise.all(list.map(async ({ pup, sale }) => {
    const st = await getSaleStatement(sale, { today: D.today }).catch(() => null);
    const ready = readiness({
      pup, sale, litter: D.litter, events: D.pupEvents.filter((e) => e.subject_id === pup.id),
      contracts: contracts.filter((c) => c.related_sale_id === sale.id), flags: editionFlags, today: D.today, checks: getPrepChecks() || [],
      hasBreedSchedule: feeding.some((f) => sameBreed(f.breed, pup.breed)), statement: st?.statement || null
    });
    return { pup, sale, statement: st?.statement || null, contracts: contracts.filter((c) => c.related_sale_id === sale.id && !c.is_archived), ...ready };
  }));
}
// What her pups' sales brought in and are still owed; an ended sale isn't counted.
async function income() {
  const { getSaleStatement } = await import('../data/incomeView.js');
  return Promise.all(D.sales.map(async (sale) => ({ sale, pup: D.dogsById.get(sale.dog_id), st: (await getSaleStatement(sale, { today: D.today }).catch(() => null))?.statement || null })));
}
async function turns() {
  if (!editionFlags.waitlist || !D.litter.picks_opened_date || ['sold', 'closed'].includes(D.litter.status)) return [];
  const [{ waitlistOfferRepo }, { waitlistEntryRepo }, { openTurns, entryName }] = await Promise.all([
    import('../data/waitlistOfferRepo.js'), import('../data/waitlistEntryRepo.js'), import('../data/waitlistRules.js')
  ]);
  const offers = await waitlistOfferRepo.getAll();
  const mine = openTurns(offers).filter((t) => t.offers.some((o) => o.litter_id === D.litter.id));
  const entries = await Promise.all(mine.map((t) => waitlistEntryRepo.getById(t.entry_id)));
  return entries.filter(Boolean).map((e) => entryName(e, D.contactsById.get(e.contact_id)));
}

// --- the hub ------------------------------------------------------------------------------
const more = { ready: [], turnNames: [], received: 0, stillDue: 0 };

const kit = formKit(new Proxy({}, { get: (_, k) => ui.born?.[k], set: (_, k, v) => { if (ui.born) ui.born[k] = v; return true; } }), ui);

function stageHtml() {
  const st = H.litterStage(D.litter, { roster: D.roster, sales: D.sales, births: D.births, counts: D.counts, pairing: D.pairing, whelping: D.whelping, today: D.today, wday });
  const open = ui.stageOpen;
  const btns = st.btns.length && !open && !ui.born
    ? `<div class="sb-btns">${st.btns.map((b) => `<button type="button" class="sb-btn" ${b.href ? `data-href="${esc(b.href)}"` : `data-to="${esc(b.to)}"`}>${b.icon ? icon(b.icon) : ''}${esc(b.label)}</button>`).join('')}</div>` : '';
  const picks = open ? `<div class="sb-picks"><div class="chips wrap">${st.picks.map((p) => `<button type="button" class="chip" data-to="${esc(p.to)}" aria-pressed="${p.on}">${esc(p.label)}</button>`).join('')}</div><p class="sb-note">${esc(st.note)}</p></div>` : '';
  return `<section class="stage-bar ${esc(st.tone)}"><div class="sb-top"><button type="button" class="sb-stage" data-stage aria-expanded="${open}" aria-label="Stage: ${esc(st.label)}. Change">${esc(st.label)}${icon(open ? 'chevron-up' : 'chevron-down')}</button>${st.line ? `<span class="sb-line">${esc(st.line)}</span>` : ''}</div>${btns}${picks}</section>`;
}
// Leaving Expected asks when they were born, and how unless that's known.
function bornCard() {
  if (!ui.born) return '';
  const y = addDaysToYMD(D.today, -1);
  const due = H.dueOf(D.litter, D.pairing);
  return kit.formCard('When were they born?', `${kit.fChips('when', '', [['today', `Today · ${say(D.today)}`], ['yest', `Yesterday · ${say(y)}`], ['earlier', 'Earlier']])}
    ${ui.born.when === 'earlier' ? `<div class="dates">${kit.fIn('d', 'Born on', { type: 'date', max: D.today })}</div>` : ''}
    ${D.litter.delivery_type ? '' : kit.fChips('delivery', 'Delivery', LITTER_DELIVERY_TYPE.map((x) => [x.value, x.label]), { toggle: true })}
    <div class="sa-btns"><button type="button" class="chip" data-borncancel>Cancel</button><button type="button" class="chip go" data-bornsave>Mark ${esc(label(LITTER_STATUS, ui.born.to).toLowerCase())}</button></div>`, due ? `Due ${say(due)}` : '');
}
function askCard() {
  if (ui.ask === 'deposits') {
    return kit.formCard('When do deposits open?', `<p class="f-hint">This litter is on your website. Until this date its puppies show under Coming up; with no date they show as available now.</p>
      <div class="dates">${kitAsk.fIn('open', 'Deposits open', { type: 'date' })}</div>
      <div class="sa-btns"><button type="button" class="chip" data-askskip>Not now</button><button type="button" class="chip go" data-asksave>Save</button></div>`);
  }
  if (ui.ask === 'leaving') {
    const keep = H.stayingPups(D.roster);
    return kit.formCard(`Take it off your website?`, `<p class="f-hint">Now that it’s ${esc(label(LITTER_STATUS, D.litter.status).toLowerCase())}, it leaves at your next Update website. KennelPort keeps the page 30 days; Keep there holds on to it.</p>
      ${keep.map((d) => kitAsk.fSwitch(`k_${d.id}`, `Keep ${dogName(d)} on it, with ${d.sex === 'male' ? 'his' : d.sex === 'female' ? 'her' : 'their'} puppy photos`, 'yes', 'no')).join('')}
      <div class="sa-btns"><button type="button" class="chip" data-askskip>Not now</button><button type="button" class="chip go" data-asksave>Take it off</button></div>`);
  }
  return '';
}
let answers = {};
const kitAsk = formKit(new Proxy({}, { get: (_, k) => answers[k], set: (_, k, v) => { answers[k] = v; return true; } }), ui);

// Both cards' fields, for the page's one listener.
const form = { state: new Proxy({}, { get: (_, k) => (ui.born ? ui.born[k] : answers[k]), set: (_, k, x) => { if (ui.born) ui.born[k] = x; else answers[k] = x; return true; } }), ui, coerce: (k, x) => x };

function attention() {
  const mine = new Set(D.roster.map((d) => d.id));
  return D.overdue.filter((e) => !e.is_archived && ((e.subject_type === 'dog' && (mine.has(e.subject_id) || (e.subject_id === D.litter.dam_id && !['sold', 'closed'].includes(D.litter.status)))) || (e.subject_type === 'litter' && e.subject_id === D.litter.id)))
    .map((e) => {
      const who = e.subject_type === 'dog' ? D.nameOf(e.subject_id) : '';
      const when = e.event_date || '';
      return row({ icon: 'clock', tone: 'amber', title: [who, e.title || 'To-do'].filter(Boolean).join(' · '), sub: when && when < D.today ? `Was due ${wday(when)}` : 'Due today', href: `dog-event.html?${e.subject_type === 'dog' ? 'dog' : 'litter'}=${enc(e.subject_id)}&id=${enc(e.id)}` });
    });
}

function drawHub() {
  const l = D.litter;
  const partner = D.contactName(l.foster_partner_contact_id);
  const head = H.litterHead(l, { nameOf: D.nameOf, pups: D.pups, counts: D.counts, pairing: D.pairing, partner: editionFlags.fosterArrangement ? partner : '', fmt: say });
  const tiles = H.litterTiles(l, {
    ...D, ...more, partner, site: websiteLinkOffered() ? D.onSite : null, flags: editionFlags, fmt: say,
    printed: D.home.filter((d) => d.record_printed_on).length
  });
  const foster = editionFlags.fosterArrangement;
  const pills = head.pills.filter((p) => foster || p[1] !== 'amber');
  paint(`<div id="scope-notice"></div>
    <section class="card hub-head">${pills.length || head.count ? `<div class="hub-pills">${pills.map(pill).join('')}${head.count ? `<span class="hub-line">${esc(head.count)}</span>` : ''}</div>` : ''}${foster && head.foster ? `<div class="hub-line">${esc(head.foster)}</div>` : ''}<div class="hub-line">${esc(head.dates)}</div>${head.parents ? `<div class="hub-reg">${esc(head.parents)}</div>` : ''}</section>
    ${l.is_archived && editionFlags.manualDogArchive && !isReadOnly() ? `<section class="card big-rows"><div class="rows">${row({ icon: 'folder', tone: 'gray', title: 'Bring back', sub: 'Archived. Bring it back into Breedings', attr: 'data-unarchive' })}</div></section>` : ''}
    ${stageHtml()}${bornCard()}${askCard()}
    ${rows(attention())}
    <div class="sec-grid">${tiles.map((t) => `<button type="button" class="sec-tile" data-href="${esc(t.href)}">${icon(t.icon)}<b>${esc(t.title)}</b><span>${esc(t.sub)}</span></button>`).join('')}</div>`);
  renderScopeNotice(document.getElementById('scope-notice'), l, { kind: 'litter' });
}

let busy = false;
async function setStage(to, extra = {}) {
  if (busy) return;
  if (isReadOnly()) { toast(`${readOnlyWhy()}: nothing is changed`); return; }
  const before = D.litter;
  if (before.status === to) { ui.stageOpen = false; drawHub(); return; }
  ui.stageOpen = false;
  if (to === 'whelped' && D.whelping) { location.href = ctx.href('finished'); return; }
  if (H.asksWhenBorn(before, to) && !extra.whelp_date) { ui.born = { to, when: '', d: '', delivery: '' }; drawHub(); return; }
  busy = true;
  try {
    await litterRepo.update(before.id, { status: to, ...extra });
    // Moved on with no numbers given: they come from the pups added.
    if (['expected', 'whelped'].includes(before.status)) await litterRepo.settleCounts(before.id);
    // Pups recorded while it was Expected were born with this litter.
    if (extra.whelp_date) await moveBirthDates(D.births.length ? D.roster.filter((d) => d.status === 'puppy' && d.date_of_birth !== extra.whelp_date) : followsWhelp(D.roster, '', extra.whelp_date), extra.whelp_date);
    await refresh();
  } catch (e) { toast(e.message || String(e)); return; } finally { busy = false; }
  ui.born = null;
  settleForms();
  ui.ask = H.afterStage(before, D.litter, D.onSite);
  answers = ui.ask === 'leaving' ? Object.fromEntries(H.stayingPups(D.roster).map((d) => [`k_${d.id}`, 'yes'])) : {};
  drawHub();
  toast(`${D.name}: ${label(LITTER_STATUS, to).toLowerCase()}${extra.whelp_date && D.pairing ? '. Its pairing is marked whelped too' : ''}`);
}
function saveBorn() {
  const b = ui.born;
  const day = () => (b.when === 'today' ? D.today : b.when === 'yest' ? addDaysToYMD(D.today, -1) : b.d);
  if (form.missing(() => (!b.when ? [['when', 'Pick when they were born']] : !day() ? [['d', 'Add the date']] : day() > D.today ? [['d', 'That date hasn’t come yet']] : []))) return undefined;
  const d = day();
  return setStage(b.to, { whelp_date: d, estimated_ready_date: H.isBorn(D.litter) ? D.litter.estimated_ready_date : addDaysToYMD(d, H.READY_DAYS), ...(b.delivery ? { delivery_type: b.delivery } : {}) });
}
async function saveAsk() {
  if (busy) return;
  if (ui.ask === 'deposits' && form.missing(() => (answers.open ? [] : [['open', 'Add the date']]))) return;
  busy = true;
  try {
    if (ui.ask === 'deposits') {
      await litterRepo.update(D.litter.id, { accept_deposits_date: answers.open });
    } else {
      await litterRepo.update(D.litter.id, { show_on_website: false });
      for (const d of H.stayingPups(D.roster)) if (answers[`k_${d.id}`] === 'yes') await dogRepo.update(d.id, { show_on_website: true });
    }
    await refresh();
    toast(ui.ask === 'deposits' ? `Deposits open ${say(answers.open)}` : 'Off your website at your next update');
    ui.ask = '';
    settleForms();
    drawHub();
  } catch (e) { toast(e.message || String(e)); } finally { busy = false; }
}

// --- Details ------------------------------------------------------------------------------
const facts = (pairs) => {
  const shown = pairs.filter(([, v]) => v);
  return shown.length ? `<section class="card"><dl class="facts">${shown.map(([k, v]) => `<div class="fact"><dt>${esc(k)}</dt><dd>${v}</dd></div>`).join('')}</dl></section>` : '';
};
function drawDetails() {
  const l = D.litter, born = H.isBorn(l), foster = editionFlags.fosterArrangement && l.foster_direction;
  const dogLink = (id) => (D.nameOf(id) ? `<a class="link" href="dog.html?id=${enc(id)}">${esc(D.nameOf(id))}</a>` : '');
  const bred = H.bredOn(D.pairing), due = H.dueOf(l, D.pairing);
  const n = (v) => v != null && v !== '';
  const counts = [n(l.puppies_born_total) && `${l.puppies_born_total} total`, n(l.puppies_born_alive) && `${l.puppies_born_alive} alive`, Number(l.puppies_born_deceased) > 0 && `${l.puppies_born_deceased} deceased`, Number(l.puppies_born_abnormalities) > 0 && `${l.puppies_born_abnormalities} with abnormalities`].filter(Boolean).join(' · ');
  const partner = D.contactsById.get(l.foster_partner_contact_id);
  const partnerKennel = partner?.kennel_id ? D.kennels.find((k) => k.id === partner.kennel_id)?.kennel_name : '';
  const own = D.kennels.filter((k) => k.is_own_kennel && !k.is_archived);
  paint(`${facts([
      ['Nickname', esc(l.nickname || '')], ['Dam', dogLink(l.dam_id)], ['Sire', dogLink(l.sire_id)],
      ['Pairing', D.pairing ? `<a class="link" href="pairing.html?id=${enc(D.pairing.id)}">${bred ? `${D.pairing.status === 'planned' ? 'Planned' : 'Bred'} ${esc(fmtDate(bred))}` : 'Open it'}</a>` : ''],
      ...(born ? [['Whelped', esc(fmtDate(l.whelp_date))], ['Delivery', esc(label(LITTER_DELIVERY_TYPE, l.delivery_type)) || 'Not recorded'], ['Born', esc(counts)], ['Ready', esc(fmtDate(l.estimated_ready_date)) || 'Not set']] : [['Due', esc(fmtDate(due)) || 'Not set'], ['Ready', esc(fmtDate(l.estimated_ready_date))]]),
      ['Litter reg.', esc(l.litter_registration_number || '') || 'Not registered yet'],
      ['On website', websiteLinkOffered() ? (D.onSite ? 'Shown' : 'Hidden') : ''],
      ['Photos link', l.photos_url ? `<a class="link" href="${esc(safeHref(l.photos_url))}" target="_blank" rel="noopener noreferrer">${esc(l.photos_url)}</a>` : ''],
      ['Kennel', editionFlags.multiKennel && own.length > 1 ? esc(D.kennel?.kennel_name || '') : ''],
      ['Prices', l.status === 'closed' && H.priceLine(l) !== 'Not set yet' ? esc(H.priceLine(l)) : '']
    ])}
    ${foster ? facts([['Foster', esc(H.fosterLine(l))], [l.foster_direction === 'foster_in' ? 'Owner' : 'Caretaker', partner ? `<a class="link" href="contact.html?id=${enc(partner.id)}">${esc(partner.name)}</a>${partnerKennel ? ` <small>${esc(partnerKennel)}</small>` : ''}` : 'Not picked'], ['Paid by', esc(label(FOSTER_COMP_MODEL, l.foster_comp_model))], ['Terms', esc(l.foster_split_notes || '').replace(/\n/g, '<br>')]]) : ''}
    ${[['Notes', l.notes], ['Feeding schedule', editionFlags.feedingSchedule ? l.feeding_schedule_override : '']].filter(([, v]) => v).map(([t, v]) => `<section class="card app-card"><div class="group-label">${t}</div><div class="quote" style="white-space:pre-wrap">${esc(v)}</div></section>`).join('')}`);
}

// --- the sections ---------------------------------------------------------------------------
const ctx = {
  screen, paint, say, wday, goingHome, income,
  get D() { return D; },
  refresh: () => refresh(),
  href: (s) => `litter.html?id=${enc(D.litter.id)}&s=${s}`,
  title: (t) => { document.title = `${t} · ${D.name} — KennelOS`; screen.dataset.shellTitle = t; redrawAppbar(); },
  readOnly: () => { if (!isReadOnly()) return false; toast(`${readOnlyWhy()}: nothing is saved`); return true; }
};
const subject = () => ({ type: 'litter', id: D.litter.id, name: D.name, event: (id) => `dog-event.html?litter=${enc(D.litter.id)}${id ? `&id=${enc(id)}` : ''}` });
const VIEWS = {
  pregnancy: { title: 'Pregnancy', load: () => import('../assets/litterPregnancyView.js').then((m) => m.mountPregnancy) },
  puppies: { title: 'Puppies', load: () => import('../assets/litterPupsView.js').then((m) => m.mountPuppies) },
  finished: { title: 'Finished', load: () => import('../assets/litterWhelpingView.js').then((m) => m.mountFinished) },
  births: { title: 'Births', load: () => import('../assets/litterPupsView.js').then((m) => m.mountBirths) },
  gohome: { title: 'Go-home', load: () => import('../assets/litterGoHomeView.js').then((m) => m.mountGoHome) },
  care: { title: 'Puppy care', load: () => import('../assets/litterCareView.js').then((m) => m.mountCare) },
  records: { title: 'Puppy records', flag: 'puppyRecord', load: () => import('../assets/litterRecordsView.js').then((m) => m.mountRecords) },
  picks: { title: 'Picks', flag: 'waitlist', load: () => import('../assets/litterPicksView.js').then((m) => m.mountPicks) },
  pricing: { title: 'Pricing', load: () => import('../assets/litterMoneyView.js').then((m) => m.mountPricing) },
  income: { title: 'Income', load: () => import('../assets/litterMoneyView.js').then((m) => m.mountIncome) },
  history: { title: 'History', load: () => import('../assets/dogHistoryView.js').then((m) => () => m.mountHistory({ screen, paint, subject: subject() })), add: () => ({ shellAction: 'Add event', shellActionGo: `pages/${subject().event()}`, shellActionIcon: 'plus' }) },
  expenses: { title: 'Expenses', load: () => import('../assets/dogExpensesView.js').then((m) => () => m.mountExpenses({ screen, paint, subject: subject() })) }
};

let section = null;
const draw = () => { if (section === 'profile') drawDetails(); else if (section === null) drawHub(); };

async function refresh() {
  D = await load(D.litter.id);
  if (section === null) await readMore();
}
async function readMore() {
  const [ready, turnNames, money] = await Promise.all([goingHome(), turns(), D.sales.length ? income() : []]);
  const live = money.filter((x) => x.st && !x.st.ended);
  Object.assign(more, { ready, turnNames, received: live.reduce((n, x) => n + H.paidIn(x.st), 0), stillDue: live.reduce((n, x) => n + Math.max(0, x.st.remaining || 0), 0) });
}

screen.addEventListener('click', async (e) => {
  const b = e.target.closest('button');
  if (!b || !screen.contains(b)) return;
  if (b.dataset.href) { location.href = b.dataset.href; return; }
  if (section !== null) return;
  if (b.hasAttribute('data-stage')) { ui.stageOpen = !ui.stageOpen; ui.born = null; settleForms(); drawHub(); }
  else if (b.dataset.to) setStage(b.dataset.to);
  else if (b.hasAttribute('data-borncancel')) { ui.born = null; settleForms(); drawHub(); }
  else if (b.hasAttribute('data-bornsave')) saveBorn();
  else if (b.hasAttribute('data-askskip')) { ui.ask = ''; settleForms(); drawHub(); }
  else if (b.hasAttribute('data-asksave')) saveAsk();
  else if (b.hasAttribute('data-unarchive')) {
    try { await litterRepo.unarchive(D.litter.id); await refresh(); } catch (err) { toast(err.message || String(err)); return; }
    drawHub();
    toast(`${D.name} is back`);
  }
});

document.addEventListener('kennelos:shell-more', async () => {
  if (!D) return;
  const l = D.litter;
  const { menu } = await import('../assets/forestMenu.js');
  const kels = l.is_archived || l.status === 'closed' ? [] : l.status === 'expected'
    ? [{ value: `kels.html?task=record-litter&litter=${enc(l.id)}`, icon: 'sparkles', title: 'Record the birth with Kels', sub: 'She asks, you answer, one pup at a time' }]
    : [{ value: `kels.html?task=checkin&litter=${enc(l.id)}`, icon: 'sparkles', title: 'Check in with Kels', sub: 'Weights, care and what’s next for this litter' }];
  const go = await menu({ title: 'More', rows: [...kels, { value: `litter-edit.html?id=${enc(l.id)}`, icon: 'pencil', title: 'Edit litter', sub: 'Parents, dates, papers, move, archive' }] });
  if (go) location.href = go;
});

async function main() {
  const target = H.oldAddressTarget(new URLSearchParams(location.search));
  if (target) { location.replace(target); return; }
  const id = param('id');
  if (!id) { showError('No litter was named. Open one from Breedings.'); return; }
  D = await load(id);
  if (!D) { showError('That litter isn’t in your records. It may have been deleted.'); return; }
  // Once they're born there's no pregnancy to show: an old link opens the litter.
  // Nor anything left to finish.
  const v = ['pregnancy', 'finished'].includes(param('s')) && H.isBorn(D.litter) ? null : VIEWS[param('s')];
  section = v && (!v.flag || editionFlags[v.flag]) ? param('s') : param('s') === 'profile' ? 'profile' : null;
  if (section) {
    const title = section === 'profile' ? 'Details' : section === 'picks' && !H.isBorn(D.litter) ? 'Waitlist' : section === 'births' && !H.isBorn(D.litter) ? 'Whelping' : v.title;
    document.title = `${title} · ${D.name} — KennelOS`;
    delete screen.dataset.shellMore;
    Object.assign(screen.dataset, { shellTitle: title, shellSub: D.name }, section === 'profile' ? { shellAction: 'Edit', shellActionGo: `pages/litter-edit.html?id=${enc(id)}`, shellActionIcon: 'pencil' } : v.add?.() || {});
    redrawAppbar();
    if (section === 'profile') drawDetails(); else await (await v.load())(ctx);
    return;
  }
  document.title = `${D.name} — KennelOS`;
  screen.dataset.shellTitle = D.name;
  redrawAppbar();
  // The card's born and question fields: a chip redraws, typing doesn't.
  wireForm(screen, form, { redraw: draw });
  await readMore();
  // From Finished: what marking it whelped asks (deposits, for a litter on her website).
  if (param('whelped')) {
    ui.ask = H.afterStage({ status: 'expected' }, D.litter, D.onSite);
    history.replaceState(null, '', `litter.html?id=${enc(id)}`);
  }
  drawHub();
}
main().catch((e) => showError(e.message || String(e)));
