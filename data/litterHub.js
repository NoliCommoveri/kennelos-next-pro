// litterHub.js — what a litter's hub says and what its Edit saves (UI Redesign plan Phase 4,
// batch B, §5.9; the prototype's S.litter, litterStage, litterSections and S.litteredit), the
// screens being pages/litter.js and pages/litter-edit.js:
//   - litterName, litterHead: its name (nickname, else dam × sire) and the header card's lines;
//   - litterStage: the stage bar (Expected → Whelped → Weaning → Ready → Sold → Closed), its
//     line and the one or two moves that come next; picks change it to any stage;
//   - afterStage: the questions a move asks (§5.7 item 29): deposits (a website litter born
//     with no date), leaving the website (Sold or Closed) with the pups staying;
//   - litterTiles: the section tiles, in order, each with its line;
//   - blankLitter, draftFrom, candidateFrom, litterWarnings: Edit's fields as text, what's
//     stored, and what it warns about (warnings never block a save);
//   - pricingDraft, pricingChanges: the litter's own prices, one answer for both sexes until
//     she says they differ;
//   - oldAddressTarget: where the old page's addresses land.
// Pure: rows in, words out; `today` and the date words (`fmt`, `wday`) are passed in.
import { addDaysToYMD } from './dateUtils.js';
import { DUE_DAYS, NEW_PARENT } from './litterPairing.js';
import { litterPill, picksLine } from './breedingTab.js';
import { whelpLine } from './whelping.js';
import { litterCloseDue, daysBetween, lastWeights, homePups, ageDays } from './litterCheckin.js';
import { weighedLine } from './homeStages.js';
import { addedLine, bornLine } from './pupCounts.js';
import { ageText, plural, usd } from './dogLists.js';
import { LITTER_STATUS, LITTER_DELIVERY_TYPE, FOSTER_DIRECTION, FOSTER_SPLIT_BASIS, WHELPED_OR_LATER, descriptor } from './vocab.js';

export const READY_DAYS = 56;
const enc = encodeURIComponent;
const blank = (v) => v == null || v === '';
const label = (vocab, v) => (v ? descriptor(vocab, v)?.label || v : '');
const same = (d) => d;

export const isBorn = (l) => WHELPED_OR_LATER.includes(l?.status);
export const litterName = (l, nameOf) => l.nickname || `${nameOf(l.dam_id) || 'Unknown'} × ${nameOf(l.sire_id) || 'Unknown'}`;
export const bredOn = (p) => p?.planned_date || p?.last_observed_date || '';
export const dueOf = (l, pairing) => l.whelp_date || pairing?.expected_due_date || (bredOn(pairing) ? addDaysToYMD(bredOn(pairing), DUE_DAYS) : '');
// A pup still looking for its plan: available or undecided.
const isOpenPup = (d) => d.status === 'puppy' && ['available', 'undecided'].includes(d.disposition || 'undecided');

/** "Foster in · Jane Doe · 60% of sales to you" */
export function fosterLine(l, partner = '') {
  if (!l?.foster_direction) return '';
  const flat = l.foster_comp_model === 'flat_per_pup';
  const terms = flat ? (blank(l.foster_flat_fee_per_pup) ? '' : `${usd(l.foster_flat_fee_per_pup)} a pup`)
    : blank(l.foster_our_share_pct) ? '' : `${l.foster_our_share_pct}% of ${l.foster_split_basis === 'net' ? 'net' : 'sales'} to you`;
  return [label(FOSTER_DIRECTION, l.foster_direction).split(' — ')[0], partner, terms || 'terms not settled'].filter(Boolean).join(' · ');
}

/** The header card: pills, who was born, the dates, and the parents when it has a nickname.
 *  `counts` (here, and on the stage bar and tiles) is pupCounts.pupCount. */
export function litterHead(l, { nameOf, pups = [], counts = null, pairing = null, partner = '', fmt = same }) {
  const born = isBorn(l);
  const m = pups.filter((d) => d.sex === 'male').length, f = pups.filter((d) => d.sex === 'female').length;
  const alive = l.puppies_born_alive ?? l.puppies_born_total;
  const count = counts?.state === 'left' ? bornLine(counts) : counts?.state === 'open' && !pups.length ? '' : m || f ? `${m} M · ${f} F` : pups.length ? plural(pups.length, 'puppy', 'puppies') : blank(alive) ? 'No puppies entered yet' : plural(Number(alive), 'puppy', 'puppies');
  const due = dueOf(l, pairing), bred = bredOn(pairing) || (due ? addDaysToYMD(due, -DUE_DAYS) : '');
  return {
    pills: [...(l.is_archived ? [['Archived', 'gray']] : []), ...(l.foster_direction ? [[label(FOSTER_DIRECTION, l.foster_direction).split(' — ')[0], 'amber']] : [])],
    count: born ? count : '',
    foster: fosterLine(l, partner),
    dates: born
      ? [l.whelp_date ? `Whelped ${fmt(l.whelp_date)}` : 'Whelp date not set', l.estimated_ready_date ? `ready ${fmt(l.estimated_ready_date)}` : ''].filter(Boolean).join(' · ')
      : [bred ? `${pairing?.status === 'planned' ? 'Planned' : 'Bred'} ${fmt(bred)}` : '', due ? `due ${fmt(due)}` : 'Due date not set'].filter(Boolean).join(' · '),
    parents: l.nickname ? `${nameOf(l.dam_id) || 'Unknown'} × ${nameOf(l.sire_id) || 'Unknown'}` : ''
  };
}

/**
 * `whelping`: whelping.whelpInfo while it's being whelped.
 * The stage bar: { tone, label, line, btns, picks, note }. A btn is { label, icon, to (a
 * status) } or { label, icon, href }.
 */
export function litterStage(l, { roster = [], sales = [], births = [], counts = null, pairing = null, whelping = null, today, wday = same }) {
  const st = l.status || 'expected';
  const open = roster.filter(isOpenPup).length;
  const go = (to, text, icon = '') => ({ to, label: text, icon });
  let tone = 'green', line = '', btns = [];
  if (st === 'expected' && whelping) {
    tone = 'amber';
    line = whelpLine(whelping);
    btns = [{ label: 'Back to whelping', icon: 'baby', href: `litter.html?id=${enc(l.id)}&s=births` }];
  } else if (st === 'expected') {
    const due = dueOf(l, pairing), bred = bredOn(pairing) || (due ? addDaysToYMD(due, -DUE_DAYS) : '');
    const day = bred ? daysBetween(bred, today) : -1;
    line = [due ? `Due ${wday(due)}` : 'Due date not set', day >= 0 ? `day ${day} of ${DUE_DAYS}` : ''].filter(Boolean).join(' · ');
    btns = [{ label: 'Record the birth', icon: 'baby', href: `litter.html?id=${enc(l.id)}&s=births` }];
    tone = due && daysBetween(today, due) <= 7 ? 'amber' : 'blue';
  } else if (st === 'whelped') {
    line = l.whelp_date ? `Born ${wday(l.whelp_date)} · ${ageText(l.whelp_date, today)}` : 'Whelp date not set';
    btns = [...(['left', 'open'].includes(counts?.state) ? [{ label: counts.added.all ? 'Add the next pup' : 'Add the pups', icon: 'plus', href: `litter.html?id=${enc(l.id)}&s=births` }] : []), go('weaning', 'Start weaning')];
  } else if (st === 'weaning') {
    line = [l.whelp_date ? ageText(l.whelp_date, today) : '', `ready ${l.estimated_ready_date ? wday(l.estimated_ready_date) : 'not set'}`].filter(Boolean).join(' · ');
    btns = [go('ready', 'Mark ready', 'check')];
  } else if (st === 'ready') {
    const avail = roster.filter((d) => isOpenPup(d) && d.disposition === 'available').length;
    line = [l.estimated_ready_date ? `Ready ${wday(l.estimated_ready_date)}` : '', avail ? `${avail} available` : '', open > avail ? `${open - avail} undecided` : '', !open && roster.length ? 'every puppy has a plan' : ''].filter(Boolean).join(' · ');
    btns = open || !roster.length ? [] : [go('sold', 'Mark sold')];
    tone = open ? 'amber' : 'green';
  } else if (st === 'sold') {
    const back = roster.filter((d) => d.disposition === 'available').length;
    const due = litterCloseDue(l, roster, sales);
    line = due ? 'Every puppy is home' : back ? `${back} available again` : open ? `${open} still undecided` : 'Every puppy has a plan';
    btns = due ? [go('closed', 'Close the litter')] : back ? [go('ready', 'Back to Ready')] : [];
  } else {
    const back = roster.filter((d) => d.disposition === 'available').length;
    line = back ? `${back} available again` : l.whelp_date ? `Born ${wday(l.whelp_date)}` : '';
    btns = back ? [go('ready', 'Back to Ready')] : [];
    tone = 'gray';
  }
  return {
    tone, line, btns, label: st === 'expected' && whelping ? 'Whelping' : label(LITTER_STATUS, st),
    picks: LITTER_STATUS.map((s) => ({ to: s.value, label: s.label, on: s.value === st })),
    note: 'Moving back undoes nothing else: puppies, sales and dates stay.'
  };
}

/** Marked whelped (or past it) from Expected: it asks when they were born first. */
export const asksWhenBorn = (l, to) => !isBorn(l) && WHELPED_OR_LATER.includes(to);

/** What a move to `to` asks once it's saved: 'deposits', 'leaving' or ''. `onSite`: it's marked for her website. */
export function afterStage(before, after, onSite) {
  if (!onSite || before.status === after.status) return '';
  const ended = (s) => ['sold', 'closed'].includes(s);
  if (!isBorn(before) && isBorn(after) && !ended(after.status) && !after.accept_deposits_date) return 'deposits';
  return ended(after.status) && !ended(before.status) ? 'leaving' : '';
}
/** The pups staying with her, asked about when their litter leaves the website. */
export const stayingPups = (pups) => pups.filter((d) => !d.is_archived && !d.show_on_website && d.disposition === 'keeping');

/** The ready date a new whelp date gives: it follows while it was the 56-day one. */
export const readyFollows = (l, whelp) => (whelp && (blank(l.estimated_ready_date) || (l.whelp_date && l.estimated_ready_date === addDaysToYMD(l.whelp_date, READY_DAYS)))
  ? addDaysToYMD(whelp, READY_DAYS) : l.estimated_ready_date || '');

/** What a sale's families have paid so far: every payment and credit, a discount left out. */
export const paidIn = (st) => (st?.received || []).filter((r) => r.kind !== 'discount').reduce((n, r) => n + (r.amount || 0), 0);

const spent = (expenses) => expenses.filter((x) => !x.is_archived).reduce((n, x) => n + (Number(x.amount) || 0), 0);

/** "$3,200 male · $3,400 female · $500 deposit" */
export function priceLine(l) {
  const p = [l.expected_price_male, l.expected_price_female].map((v) => (blank(v) ? null : Number(v)));
  const d = [l.expected_deposit_male, l.expected_deposit_female].map((v) => (blank(v) ? null : Number(v)));
  const pair = ([m, f], w) => (m == null && f == null ? '' : m === f ? `${usd(m)}${w}` : [m == null ? '' : `${usd(m)} male`, f == null ? '' : `${usd(f)} female`].filter(Boolean).join(' · ') + w);
  return [pair(p, ''), pair(d, ' deposit')].filter(Boolean).join(' · ') || 'Not set yet';
}

/** The tiles: [{ key, icon, title, sub, href }]. */
export function litterTiles(l, { roster = [], pups = [], sales = [], births = [], counts = null, expenses = [], events = [], pupEvents = [], pairing = null, ready = [], turnNames = [], received = 0, stillDue = 0, printed = 0, partner = '', whelping = null, site = null, flags = {}, today, fmt = same }) {
  const born = isBorn(l), closed = l.status === 'closed';
  const out = [];
  const add = (key, icon, title, sub) => out.push({ key, icon, title, sub, href: `litter.html?id=${enc(l.id)}&s=${key}` });
  const home = homePups(roster, sales);
  if (whelping) add('puppies', 'paw-print', 'Puppies', `${plural(roster.length, 'puppy', 'puppies')} so far`);
  else if (!born) {
    const due = dueOf(l, pairing), bred = bredOn(pairing) || (due ? addDaysToYMD(due, -DUE_DAYS) : '');
    const day = bred ? daysBetween(bred, today) : -1;
    add('pregnancy', 'baby', 'Pregnancy', [day >= 0 ? `Day ${day} of ${DUE_DAYS}` : 'Not bred yet', due ? `due ${fmt(due)}` : ''].filter(Boolean).join(' · '));
  } else {
    const list = roster.length ? roster : pups;
    const gone = new Set(sales.filter((s) => s.status === 'delivered').map((s) => s.dog_id));
    const placed = list.filter((d) => d.disposition === 'placed' || gone.has(d.id)).length;
    add('puppies', 'paw-print', 'Puppies', (counts && addedLine(counts)) || (!list.length ? 'None entered yet' : placed && placed === list.length ? `${list.length} · all placed` : `${list.length} · ${placed} placed`));
    if (!closed && (home.length || ready.length)) add('gohome', 'car', 'Go-home', [l.estimated_ready_date ? `Ready ${fmt(l.estimated_ready_date)}` : 'Ready date not set', ready.length ? `${ready.filter((r) => !r.missing.length).length} of ${ready.length} done` : ''].filter(Boolean).join(' · '));
    if (!closed) {
      const weights = lastWeights(pupEvents);
      const weighed = weighedLine(home.map((d) => weights.get(d.id)?.date || ''), today, fmt);
      add('care', 'stethoscope', 'Puppy care', `Weights, shots, deworming${home.length ? ` · ${weighed ? weighed.replace(/^L/, 'l') : 'not weighed yet'}` : ''}`);
    }
  }
  if (flags.waitlist && !closed) add('picks', 'list-ordered', born ? 'Picks' : 'Waitlist', picksLine(l, turnNames) || (born ? 'Not open yet' : 'Preview picks'));
  if (born || events.length) add('history', 'history', 'History', events.length ? plural(events.filter((e) => !e.is_archived).length, 'event') : 'Nothing logged yet');
  if (!closed) add('pricing', 'tag', 'Pricing', priceLine(l));
  if (born) add('income', 'badge-dollar-sign', 'Income', received || stillDue ? `${usd(received)} of ${usd(received + stillDue)} in` : 'No sales yet');
  add('expenses', 'receipt', 'Expenses', usd(spent(expenses)));
  add('profile', 'id-card', 'Details', [born ? label(LITTER_DELIVERY_TYPE, l.delivery_type) || 'Delivery not recorded' : pairing ? 'From its pairing' : 'Parents and dates', partner && l.foster_direction ? partner : site == null ? '' : site ? 'on website' : 'hidden'].filter(Boolean).join(' · '));
  if (flags.puppyRecord && born && !closed) {
    const t = { key: 'records', icon: 'file-text', title: 'Puppy records', sub: home.length ? `${printed} of ${home.length} printed` : 'None yet', href: `litter.html?id=${enc(l.id)}&s=records` };
    if (['ready', 'sold'].includes(l.status)) out.unshift(t); else out.push(t);
  }
  return out;
}

// --- Edit ----------------------------------------------------------------------------------

const TEXT = ['nickname', 'pairing_id', 'dam_id', 'sire_id', 'status', 'whelp_date', 'estimated_ready_date', 'delivery_type',
  'litter_registration_number', 'photos_url', 'notes', 'feeding_schedule_override', 'accept_deposits_date',
  'foster_direction', 'foster_partner_contact_id', 'foster_comp_model', 'foster_split_basis', 'foster_split_notes'];
const COUNTS = ['puppies_born_total', 'puppies_born_alive', 'puppies_born_deceased', 'puppies_born_abnormalities'];
const NUMBERS = [...COUNTS, 'foster_our_share_pct', 'foster_flat_fee_per_pup'];
// Stored as null when empty (the rest as '').
const NULLS = new Set(['pairing_id', 'feeding_schedule_override', 'foster_direction', 'foster_partner_contact_id', 'foster_comp_model', 'foster_split_basis', 'foster_split_notes']);

/** The form's fields as text; `bred` is its pairing's breeding date. */
export function draftFrom(l, { pairing = null, marked = false } = {}) {
  const d = {};
  for (const k of [...TEXT, ...NUMBERS]) d[k] = blank(l[k]) ? '' : String(l[k]);
  d.show_on_website = marked;
  d.bred = bredOn(pairing);
  return d;
}
export const blankLitter = () => draftFrom({ status: 'expected' });

/** What a save writes. Fields the form didn't show keep what they have. */
export function candidateFrom(d, original = null, { shown = {} } = {}) {
  const out = {};
  for (const k of TEXT) {
    const v = ['notes'].includes(k) ? String(d[k] ?? '') : String(d[k] ?? '').trim();
    out[k] = v || (NULLS.has(k) ? null : '');
  }
  for (const k of NUMBERS) out[k] = blank(String(d[k] ?? '').trim()) ? null : Number(d[k]);
  out.show_on_website = Boolean(d.show_on_website);
  // Hidden questions keep the stored answer, never cleared by not being asked.
  const born = WHELPED_OR_LATER.includes(d.status);
  const hide = (keys) => { for (const k of keys) { if (original && k in original) out[k] = original[k]; else delete out[k]; } };
  if (!born) hide(['delivery_type']);
  if (shown.counts === false) hide(COUNTS);
  if (shown.foster === false) hide(TEXT.filter((k) => k.startsWith('foster_')).concat('foster_our_share_pct', 'foster_flat_fee_per_pup'));
  if (shown.feeding === false) hide(['feeding_schedule_override']);
  if (shown.website === false) hide(['show_on_website']);
  return out;
}

/** What the form warns about; none of it stops a save. */
export function litterWarnings(d, { dogsById = new Map(), pairing = null, nameOf = () => '', today, foster = false } = {}) {
  const out = [];
  if (pairing) {
    for (const r of ['dam', 'sire']) {
      const k = `${r}_id`;
      if (d[k] && d[k] !== NEW_PARENT && pairing[k] && d[k] !== pairing[k]) out.push(`Saving changes the pairing’s ${r} from ${nameOf(pairing[k]) || 'another dog'} to ${nameOf(d[k]) || 'another dog'}, to match this litter.`);
    }
  }
  if (dogsById.get(d.dam_id)?.sex === 'male') out.push('The dam you picked is recorded as male.');
  if (dogsById.get(d.sire_id)?.sex === 'female') out.push('The sire you picked is recorded as female.');
  const n = (k) => (blank(d[k]) ? null : Number(d[k]));
  const [total, alive, dead] = [n('puppies_born_total'), n('puppies_born_alive'), n('puppies_born_deceased')];
  if (total != null && alive != null && dead != null && alive + dead > total) out.push('Born alive and born deceased add up to more than the total.');
  if (d.whelp_date && WHELPED_OR_LATER.includes(d.status) && d.whelp_date > today) out.push('The whelp date hasn’t come yet, but the litter is marked born.');
  if (foster && d.foster_direction && !d.foster_partner_contact_id) out.push(d.foster_direction === 'foster_in' ? 'Pick the owner the dam belongs to.' : 'Pick who is raising the pups.');
  return out;
}

// --- Pricing -------------------------------------------------------------------------------

const PAIRS = { price: 'expected_price', deposit: 'expected_deposit', full: 'full_reg_surcharge', fullDep: 'full_reg_deposit_surcharge' };
const txt = (v) => (blank(v) ? '' : String(v));

export function pricingDraft(l) {
  const d = { split: 'same', open: l.accept_deposits_date || '', time: l.picks_open_time || '' };
  for (const [k, f] of Object.entries(PAIRS)) {
    d[`${k}M`] = txt(l[`${f}_male`]);
    d[`${k}F`] = txt(l[`${f}_female`]);
    // One answer for both only while they're the same (or one side is empty for all of them).
    if (k !== 'price' && d[`${k}M`] !== d[`${k}F`]) d.split = 'by_sex';
    d[k] = d[`${k}M`] || d[`${k}F`];
  }
  const c = l.cost_cover;
  d.coverHow = !c ? '' : c.none ? 'none' : c.percent ? 'percent' : c.amount ? 'amount' : '';
  d.cover = c?.percent || c?.amount ? String(c.percent || c.amount) : '';
  return d;
}

/** { changes } or { problem }. */
export function pricingChanges(d, { cover = false } = {}) {
  const changes = { accept_deposits_date: d.open || '', picks_open_time: d.time || '' };
  for (const [k, f] of Object.entries(PAIRS)) {
    const both = k !== 'price' && d.split !== 'by_sex';
    for (const [s, w] of [['M', 'male'], ['F', 'female']]) {
      const raw = String((both ? d[k] : d[`${k}${s}`]) ?? '').trim();
      if (raw !== '' && !(Number(raw) >= 0)) return { problem: 'Prices are numbers, like 3200' };
      changes[`${f}_${w}`] = raw === '' ? null : Number(raw);
    }
  }
  if (cover) {
    const v = Number(d.cover);
    if (['percent', 'amount'].includes(d.coverHow) && !(v > 0)) return { problem: 'Type the percent or amount' };
    changes.cost_cover = d.coverHow === 'none' ? { none: true } : d.coverHow ? { [d.coverHow]: v } : null;
  }
  return { changes };
}

// --- old addresses ---------------------------------------------------------------------------

/** Where an old litter address lands now, or null when it's the hub's own. */
export function oldAddressTarget(params) {
  const get = (k) => params.get(k);
  if (get('new')) return get('pairing') || get('whelp') ? `litter-edit.html?${params.toString()}` : 'breeding-add.html';
  const id = get('id');
  if (!id) return null;
  if (get('edit')) return `litter-edit.html?id=${enc(id)}`;
  if (get('openEvent')) return `dog-event.html?litter=${enc(id)}&id=${enc(get('openEvent'))}`;
  if (get('logEvent')) {
    const p = new URLSearchParams(params);
    p.delete('id');
    p.delete('s');
    return `dog-event.html?litter=${enc(id)}&${p.toString()}`;
  }
  return null;
}

/** The split basis in words, for Details. */
export const splitBasis = (v) => label(FOSTER_SPLIT_BASIS, v);
export { litterPill, ageDays };
