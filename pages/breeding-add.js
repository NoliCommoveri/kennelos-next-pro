// breeding-add.js — Add breeding in the forest look (UI Redesign plan Phase 3, batch C, §5.8;
// the prototype's S.addbreeding; §5.7 item 20). breeding-add.html, &dog=<id> when opened from
// a dog's Breedings (that dog fills in its side). One way in for a pairing or a litter; it
// asks first whether the litter has arrived:
//   - Not yet: the dam and sire, where it is (Planned, Bred, Confirmed pregnant), its dates and
//     method, the due date 63 days on; Confirmed pregnant also adds the expected litter with
//     its prices and whether it's offered to the waitlist.
//   - Arrived: the pairing on record (or none; this kennel's, and hers to pick: only a dog she
//     came from has its own picked), then the whelp date, the breeding date worked back
//     63 days for her to confirm or change (a pairing's own is used instead), the puppies (optional),
//     delivery, prices, waitlist, nickname; saving records the litter and its pairing Whelped.
// &pups=1 (Add dog's "Need to add pups?"): starts on Arrived, offers the litters she already
// has first, and saving goes on to the litter's Births to add each pup.
// A close-relatives pairing is warned before it saves. What it writes is data/addBreeding.js;
// it writes through pairingRepo and litterRepo (the litter leads its pairing from then on).
// The Demo shows the form and saves nothing. A foster arrangement is set on the litter's Edit.
import { dogRepo, dogName as nameOf } from '../data/dogRepo.js';
import { pairingRepo } from '../data/pairingRepo.js';
import { litterRepo } from '../data/litterRepo.js';
import { isReadOnly, readOnlyWhy } from '../data/demoMode.js';
import { todayYMD } from '../data/dateUtils.js';
import { editionFlags, enforceLitterCap } from '../data/editionConfig.js';
import { resolveKennelIdForWrite, inScopeOnly } from '../data/kennelScope.js';
import { createKinship } from '../data/kinship.js';
import { pairingWarnings } from '../data/pairingWarnings.js';
import { suggestedPrices } from '../data/guidedLitter.js';
import { websiteLinkOffered } from '../data/kennelportApi.js';
import { PAIRING_METHOD, PAIRING_STATUS, LITTER_DELIVERY_TYPE, descriptor } from '../data/vocab.js';
import * as B from '../data/addBreeding.js';
import { esc, param } from '../assets/ui.js';
import { repaint } from '../assets/forestPaint.js';
import { icon } from '../assets/icon.js';
import { formKit, wireForm, settleForms } from '../assets/forestForm.js';
import { row } from '../assets/forestRows.js';
import { toast, toastNext } from '../assets/forestToast.js';
import { redrawAppbar, shellBack } from '../nav.js';

const screen = document.getElementById('screen');
const errorBox = document.getElementById('page-error');
const enc = encodeURIComponent;
const ELIGIBLE = ['active_breeding', 'external_reference'];
const usd = (n) => `$${Number(n).toLocaleString('en-US')}`;
const wday = (ymd) => new Date(`${ymd}T12:00:00`).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' });

function showError(msg) {
  errorBox.hidden = false;
  errorBox.innerHTML = `<div class="stub-note warn">${icon('circle-alert')}<span>${esc(msg)}</span></div>`;
}
const paint = (html) => repaint(screen, html);

let dog = null;
let dogs = [];
let byId = new Map();
let litters = [];
let open = [];
let kin = null;
let web = false;
let pups = false;      // here to add pups
let mine = [];         // the litters they may already be on
let form = B.emptyForm();
const ui = { selOpen: null };
let kit = formKit(form, ui);
const birthsOf = (id) => `litter.html?id=${enc(id)}&s=births`;
const back = () => shellBack(dog ? `dog.html?id=${enc(dog.id)}&s=breedings` : 'breeding.html');
const name = (id) => nameOf(byId.get(id)) || 'Unknown';

function pickable(sex, current) {
  return dogs
    .filter((d) => d.id === current || (!d.is_archived && ELIGIBLE.includes(d.status) && (d.sex === sex || d.sex === 'unknown')))
    .sort((a, b) => nameOf(a).localeCompare(nameOf(b)))
    .map((d) => [d.id, nameOf(d)]);
}
const picked = () => (form.arrived === 'yes' && form.from !== 'none' ? open.find((p) => p.id === form.from) || null : null);
const usual = () => {
  const dam = byId.get(picked()?.dam_id || form.dam);
  return dam ? suggestedPrices({ litters, dogsById: byId, breed: dam.breed }) : null;
};
function warnings() {
  const p = picked();
  const sire = p ? p.sire_id : form.sire, dam = p ? p.dam_id : form.dam;
  if (!sire || !dam) return [];
  kin = kin || createKinship(dogs);
  return pairingWarnings(kin, sire, dam, { nameOf: name });
}

function pricesCard() {
  const u = usual();
  if (!u && form.prices === 'usual') form.prices = 'own';
  const line = u ? [u.expected_price_male && `${usd(u.expected_price_male)} male`, u.expected_price_female && `${usd(u.expected_price_female)} female`, (u.expected_deposit_male || u.expected_deposit_female) && `${usd(u.expected_deposit_male || u.expected_deposit_female)} deposit`].filter(Boolean).join(' · ') : '';
  return kit.formCard('Prices', `${u ? kit.fChips('prices', '', [['usual', `Default: ${line}`], ['own', 'Custom']]) : ''}
    ${form.prices === 'own' ? `<div class="dates">${kit.fIn('pm', 'Male price ($)', { type: 'number' })}${kit.fIn('pf', 'Female price ($)', { type: 'number' })}${kit.fIn('dep', 'Deposit ($)', { type: 'number' })}</div>` : ''}
    ${u ? '' : '<p class="f-hint">Leave blank to set them on the litter later.</p>'}`, u ? 'From your last litter of the breed' : '');
}
const wlCard = () => (editionFlags.waitlist ? kit.formCard('', kit.fChips('wl', 'Offer to waitlist', [['yes', 'Yes'], ['no', 'No']])) : '');

function draw() {
  const have = mine.length ? `<section class="card"><div class="section-h"><h2>Already added their litter?</h2></div><div class="rows">${mine.map((l) => row({ icon: 'paw-print', title: l.nickname || `${name(l.dam_id)} × ${name(l.sire_id)}`, sub: l.whelp_date ? `${l.status === 'expected' ? 'Due' : 'Born'} ${wday(l.whelp_date)}` : '', href: birthsOf(l.id) })).join('')}</div></section>` : '';
  const ask = have + kit.formCard('', kit.fChips('arrived', 'Has the litter arrived?', [['no', 'Not yet'], ['yes', 'Yes, they’re here']]));
  if (!form.arrived) {
    paint(`${ask}<p class="f-hint">Not yet: plan it or record the breeding, and the litter follows. Arrived: record the litter and its breeding at once.</p>`);
    return;
  }
  const p = picked();
  const who = p ? '' : kit.formCard('Who', `${kit.fSel('dam', 'Dam', [['', 'Pick her'], ...pickable('female', form.dam)], { required: true })}${kit.fSel('sire', 'Sire', [['', 'Pick him'], ...pickable('male', form.sire)], { required: true })}`);
  const warn = warnings();
  const warnHtml = warn.length ? `<div class="stub-note warn">${icon('triangle-alert')}<span>${esc(warn.map((w) => w.text).join(' '))} Save anyway?</span></div>` : '';
  const methods = PAIRING_METHOD.map((m) => [m.value, m.label]);
  let body;
  if (form.arrived === 'no') {
    const due = form.status !== 'planned' ? B.dueFrom(form.d) : '';
    body = `${who}${kit.formCard('', kit.fChips('status', 'Where it is', B.STAGES))}
      ${form.status === 'planned'
        ? kit.formCard('When', `<div class="dates">${kit.fIn('d', 'Planned for', { type: 'date' })}</div>${kit.fChips('method', 'Method', methods)}`)
        : kit.formCard('Breeding', `<div class="dates">${kit.fIn('d', 'First breeding', { type: 'date', max: todayYMD(), required: true })}${kit.fIn('d2', 'Again on', { type: 'date', max: todayYMD() })}</div>${kit.fChips('method', 'Method', methods)}
          ${due ? `<p class="f-note">${icon('baby')}<span>Due about <b>${esc(wday(due))}</b> (63 days)</span></p>` : ''}`)}
      ${form.status === 'confirmed_pregnant' ? `${pricesCard()}${wlCard()}<p class="f-hint">Saving adds the expected litter${due ? `, due ${esc(wday(due))}` : ''}.</p>` : ''}
      ${web ? kit.formCard('', kit.fChips('web', 'List on website as upcoming litter', [['yes', 'Yes'], ['no', 'Not yet']])) : ''}
      ${kit.formCard('', kit.fText('notes', 'Notes'))}
      ${warnHtml}${kit.saveBar(warn.length ? 'Save anyway' : 'Save')}`;
  } else {
    const fromChips = open.length ? kit.formCard('', kit.fChips('from', 'Pairing', [...open.map((q) => [q.id, `${name(q.dam_id)} × ${name(q.sire_id)} · ${(descriptor(PAIRING_STATUS, q.status)?.label || q.status).toLowerCase()}`]), ['none', 'None on record']])) : '';
    if (!form.from) { paint(`${ask}${fromChips}<p class="f-hint">Pick the pairing this litter came from, or None on record.</p>`); return; }
    const b = B.arrivedBred(form, p);
    const gap = b.fromPairing ? B.oddGap(b.bred, form.wd) : null;
    const back63 = B.bredBack(form.wd);
    const bredCard = !form.wd ? '' : b.fromPairing
      ? `<p class="f-note">${icon('heart')}<span>Bred <b>${esc(wday(b.bred))}</b>${b.again ? ` and ${esc(wday(b.again))}` : ''}, from the pairing${gap != null ? ` · ${gap} days before the whelp date, which is unusual: check both dates` : ''}</span></p>`
      : `<div class="stub-note">${icon('heart')}<span>Bred about <b>${esc(wday(back63))}</b>, 63 days before. Is that right?</span></div>
        ${kit.fChips('bredOk', '', [['yes', 'Yes'], ['no', 'No, change it']])}
        ${form.bredOk === 'no' ? `<div class="dates">${kit.fIn('bred', 'First breeding', { type: 'date', max: form.wd || todayYMD(), required: true })}${kit.fIn('bred2', 'Again on', { type: 'date', max: form.wd || todayYMD() })}</div>` : ''}`;
    body = `${fromChips}${who}
      ${kit.formCard('Whelping', `<div class="dates">${kit.fIn('wd', 'Whelp date', { type: 'date', max: todayYMD(), required: true })}</div>${bredCard}
        <div class="dates">${kit.fIn('m', 'Males (live)', { type: 'number' })}${kit.fIn('fem', 'Females (live)', { type: 'number' })}${kit.fIn('lost', 'Stillborn', { type: 'number' })}</div><p class="f-hint">Leave these empty and they fill in as you add each pup.</p>
        ${kit.fChips('delivery', 'Delivery', LITTER_DELIVERY_TYPE.map((x) => [x.value, x.label]), { toggle: true })}`)}
      ${pricesCard()}${wlCard()}
      ${kit.formCard('', `${kit.fIn('nick', 'Nickname', { ph: 'Optional, like “Snow litter”' })}${kit.fText('notes', 'Notes')}`)}
      ${warnHtml}${kit.saveBar('Save litter')}`;
  }
  paint(ask + body);
}

async function save() {
  if (isReadOnly()) { toast(`${readOnlyWhy()}: nothing is saved`); return; }
  const p = picked();
  if (kit.missing(() => B.formProblems(form, { pairing: picked(), today: todayYMD() }))) return;
  const dam = byId.get(p ? p.dam_id : form.dam), sire = byId.get(p ? p.sire_id : form.sire);
  try {
    const kennel_id = p?.kennel_id || await resolveKennelIdForWrite({ inheritFrom: [dam, sire] });
    if (form.arrived === 'no') {
      const { pairing, litter } = B.notYetRecords(form, { usual: form.prices === 'usual' ? usual() : null, websiteOffered: web });
      if (litter) await enforceLitterCap({ candidate: litter });
      const made = await pairingRepo.create({ ...pairing, kennel_id });
      if (litter) {
        const l = await litterRepo.create({ ...litter, kennel_id, pairing_id: made.id });
        settleForms();
        toastNext('Expected litter added');
        location.href = dog ? `dog.html?id=${enc(dog.id)}&s=breedings` : `litter.html?id=${enc(l.id)}`;
        return;
      }
      settleForms();
      toastNext('Pairing added');
      location.href = dog ? `dog.html?id=${enc(dog.id)}&s=breedings` : `pairing.html?id=${enc(made.id)}`;
      return;
    }
    const r = B.arrivedRecords(form, { pairing: p, usual: form.prices === 'usual' ? usual() : null });
    if (web && dam?.show_on_website) r.litter.show_on_website = true;
    await enforceLitterCap({ candidate: r.litter });
    let pairingId = p?.id;
    if (p) await pairingRepo.update(p.id, r.pairingChanges);
    else pairingId = (await pairingRepo.create({ ...r.newPairing, method: form.method || null, kennel_id })).id;
    const l = await litterRepo.create({ ...r.litter, kennel_id, pairing_id: pairingId });
    settleForms();
    toastNext(pups ? 'Litter added. Now add each pup' : 'Litter added');
    location.href = pups ? birthsOf(l.id) : `litter.html?id=${enc(l.id)}`;
  } catch (e) { toast(e.message || String(e)); }
}

function wire() {
  wireForm(screen, kit, {
    redraw: draw,
    // A date redraws what follows from it (the due date, the breeding worked back).
    onDate: () => {},
    onChange: (k) => {
      // A different pairing brings its own parents; the breeding check starts over.
      if (k === 'from' || k === 'arrived') form.bredOk = 'yes';
    }
  });
  screen.addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b || !screen.contains(b)) return;
    if (b.dataset.href) location.href = b.dataset.href;
    else if (b.hasAttribute('data-save')) save();
    else if (b.hasAttribute('data-cancel')) back();
  });
}

async function main() {
  const [all, allLitters, pairings] = await Promise.all([
    dogRepo.getAll({ includeArchived: true, includePedigreeOnly: true }),
    litterRepo.getAll({ includeArchived: true }),
    pairingRepo.getAll()
  ]);
  dogs = all;
  byId = new Map(all.map((d) => [d.id, d]));
  litters = allLitters;
  const id = param('dog');
  dog = id ? byId.get(id) || null : null;
  open = B.openPairings(dog ? pairings : inScopeOnly(pairings), litters, dog?.id || null);
  web = websiteLinkOffered();
  form = B.emptyForm(dog);
  form.from = B.startFrom(open, dog);
  pups = Boolean(param('pups'));
  if (pups) { form.arrived = 'yes'; mine = B.litterForPups(inScopeOnly(litters)); }
  if (web) form.web = byId.get(form.dam)?.show_on_website ? 'yes' : 'no';
  kit = formKit(form, ui);
  wire();
  document.title = `Add breeding${dog ? ` · ${nameOf(dog)}` : ''} — KennelOS`;
  Object.assign(screen.dataset, { shellTitle: 'Add breeding', shellSub: dog ? nameOf(dog) : '' });
  redrawAppbar();
  draw();
}

main().catch((e) => showError(e.message || String(e)));

