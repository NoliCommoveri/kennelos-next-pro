// waitlistTab.js — the Waitlist tab's words and rules (UI Redesign plan Phase 5, §5.10 batch A;
// the prototype's needsYou, S.waitlist, S.wllist). Pure: the page (pages/waitlist.js) and the
// tab's badge (data/waitlistNeeds.js) hand in what they loaded. `ctx` everywhere here:
//   { kennel, config, entries, offers, programs (Map), contactsById (Map), litters, dogs, sales,
//     today, now, dismissed(key) → bool, samePair(aId, bId) → bool }
// Dates are said by `say` (short: "Nov 3") and `day` (with the weekday: "Fri, Nov 20").
import {
  numberedList, openTurns, nextTurn, nextTurns, isHeldPick, heldPickOf, isAwaitingDeposit, isTurnOverdue, deadlineLabel, turnGroups, groupsText, splitPrepassed,
  waitlistLitters, isPupAvailable, isPupReserved, isFamilyPageOnly, holdsPlace, passesUsed, maxPassesFor, readyCheck, readyFromDate, isReadyHeld, isManuallyPaused,
  isListenOnly, entryName, unlinkedListSales, anchorDate, isMovedByBreeder, resolveBreed, kennelBreeds, canUndoRemoval, canUndoDecline, canUndoExpire,
  canUndoWithdrawal, overdueFees, PICKS_STANDING_LABEL
} from './waitlistRules.js';
import { picksStanding } from './waitlistStanding.js';
import { openSaleFamilies } from './waitlistFamilyRules.js';
import { duplicateApplicationPairs, matchReasonText } from './applicationDuplicates.js';
import { pendingExtraRequests } from './familyExtras.js';
import { pendingPickupRequests } from './familyPickup.js';
import { WAITLIST_ENTRY_STATUS, WAITLIST_REMOVED_REASON, descriptor } from './vocab.js';

const fmt = (ymd, opt) => (/^\d{4}-\d{2}-\d{2}/.test(ymd || '') ? new Date(`${String(ymd).slice(0, 10)}T12:00:00`).toLocaleDateString('en-US', opt) : '');
export const say = (ymd) => fmt(ymd, { month: 'short', day: 'numeric' });
export const day = (ymd) => fmt(ymd, { weekday: 'short', month: 'short', day: 'numeric' });
export const money = (n) => `$${Number(n || 0).toLocaleString('en-US', { minimumFractionDigits: Number(n) % 1 ? 2 : 0, maximumFractionDigits: 2 })}`;
const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const enc = encodeURIComponent;
export const familyHref = (e) => `waitlist-family.html?id=${enc(e.id)}`;
/** Its Offers & passes: their litters, turns, place, pause and leaving. */
export const offersHref = (e) => `${familyHref(e)}&s=offers`;
/** Where something waiting for an answer is settled: the old family page, until batch B's later pieces
 *  move each part onto the new one. */
export const actHref = (e, tab = '') => `waitlist-entry.html?id=${enc(e.id)}${tab ? `#${tab}` : ''}`;

export const nameOf = (ctx, e) => (e ? entryName(e, ctx.contactsById.get(e.contact_id)) : 'A family');
export const dogOf = (ctx, id) => ctx.dogs.find((d) => d.id === id) || null;
export const pupName = (ctx, id) => dogOf(ctx, id)?.call_name || 'a pup';
export function litterName(ctx, l) {
  if (!l) return 'A litter';
  return l.nickname || `${dogOf(ctx, l.dam_id)?.call_name || 'Dam'} × ${dogOf(ctx, l.sire_id)?.call_name || 'Sire'}`;
}
const litterById = (ctx, id) => ctx.litters.find((l) => l.id === id);
const entryById = (ctx, id) => ctx.entries.find((e) => e.id === id);

/** What she wants to know they want: "female · Pet · Black". Breed only when she has several. */
export const WANTS = { male: 'Male', female: 'Female', any: 'Either' };
export const USE = { pet: 'Pet', performance: 'Performance', show: 'Show', breeding: 'Breeding', co_own: 'Co-own' };
const uses = (e) => (Array.isArray(e.pref_purposes) ? e.pref_purposes : []).map((p) => USE[p]).filter(Boolean);
export function wantsLine(ctx, e) {
  const several = kennelBreeds(ctx.kennel, ctx.dogs).length > 1;
  // Neither purpose nor timing: a family she typed in and hasn't asked .
  const unasked = !uses(e).length && !e.ready_timing;
  const sex = WANTS[e.pref_sex] || 'Either';
  return [unasked && sex === 'Either' ? '' : `Wants ${sex.toLowerCase()}`, several && e.pref_breed, unasked ? 'Not asked yet' : uses(e).join(', '), (e.pref_colors || []).join(', ')].filter(Boolean).join(' · ');
}

// --- turns -------------------------------------------------------------------------------------
const ruleOpts = (ctx) => ({ today: ctx.today, config: ctx.config, programsById: ctx.programs, kennelId: ctx.kennel.id });
const ownLitters = (ctx) => ctx.litters.filter((l) => l.kennel_id === ctx.kennel.id);
export const turnsNow = (ctx) => openTurns(ctx.offers, ctx.kennel.id);
/** Who can be offered a turn now, in line order (one family, unless turns run at the same time). */
export function canStart(ctx) {
  const args = [ctx.entries, ctx.offers, ownLitters(ctx), ctx.dogs, ctx.sales, ruleOpts(ctx)];
  if (ctx.config.turns_at_once) return nextTurns(...args);
  if (turnsNow(ctx).length) return [];
  const n = nextTurn(...args);
  return n ? [n] : [];
}
const pupsOffered = (ctx, t) => [...new Set(t.offers.flatMap((o) => o.eligible_dog_ids || []))]
  .map((id) => dogOf(ctx, id)).filter((d) => d && isPupAvailable(d, ctx.sales)).map((d) => d.call_name).filter(Boolean);
const pickOf = (t) => t.offers.find((o) => o.chosen_dog_id) || null;
export const answerBy = (t) => deadlineLabel(t.respond_by_date, t.respond_by_time, day);
/** What a turn covers: its pups by group when turns run at the same time, else its litters. */
export function turnCovers(ctx, t) {
  const name = (id) => litterName(ctx, litterById(ctx, id));
  if (ctx.config.turns_at_once && turnsNow(ctx).length > 1) return groupsText(turnGroups(t, ctx.dogs), name);
  return [...new Set(t.offers.map((o) => name(o.litter_id)))].join(', ');
}
export function turnLine(ctx, t) {
  const pick = pickOf(t), late = isTurnOverdue(t, ctx.now);
  if (pick) return `picked ${pupName(ctx, pick.chosen_dog_id)} · deposit ${late ? 'was due' : 'due'} ${answerBy(t)}`;
  const pups = pupsOffered(ctx, t);
  return `${pups.length ? pups.join(', ') : turnCovers(ctx, t)} · ${late ? 'answer was due' : 'answer by'} ${answerBy(t)}`;
}
/** A family who can start: their place, the pups they match, by litter. */
export function startCard(ctx, n) {
  const { offer } = splitPrepassed(n.entry, n.litters);
  const ls = offer.length ? offer : n.litters;
  const several = ls.length > 1;
  return {
    entry: n.entry, name: nameOf(ctx, n.entry), litters: ls.map((x) => x.litter),
    line: ls.map((x) => {
      const pups = (x.eligibleDogs || []).map((d) => d.call_name).filter(Boolean).join(', ');
      return pups ? `${pups}${several || openLitters(ctx).length > 1 ? ` (${litterName(ctx, x.litter)})` : ''}` : litterName(ctx, x.litter);
    }).join(', ')
  };
}
const openLitters = (ctx) => ownLitters(ctx).filter((l) => l.picks_opened_date && !l.is_archived && !l.waitlist_off);

// --- a family who bought and is still here (§5.7 item 33) ---------------------------------------
export const boughtKey = (entryId, saleId) => `waitlist-unlinked-sale:${entryId}:${saleId}`;
/** [{ entry, sale, page: may become a family page only }], less the ones she put away. */
export function bought(ctx) {
  const pages = openSaleFamilies(ctx.entries, ctx.kennel.id, { sales: ctx.sales, dogs: ctx.dogs, litters: ctx.litters, offers: ctx.offers });
  const out = new Map(pages.map((x) => [boughtKey(x.entry.id, x.sale.id), { ...x, page: true }]));
  for (const x of unlinkedListSales(ctx.entries, ctx.sales, ctx.offers)) {
    const k = boughtKey(x.entry.id, x.sale.id);
    if (!out.has(k)) out.set(k, { ...x, page: false });
  }
  return [...out].filter(([k]) => !ctx.dismissed(k)).map(([, v]) => v);
}

// --- what families asked for -------------------------------------------------------------------
const waits = (r) => Boolean(r) && !r.decided;
const REQUESTS = [
  ['pause_request', 'pause', (r) => `Pause until ${say(r.until)}`],
  ['unpause_request', 'end their pause', () => 'Back in line today'],
  ['pref_change_request', 'answers', () => 'Changes to what they’re waiting for'],
  ['listen_change_request', 'litters', (r) => (r.listen_mode === 'all' ? 'Wait for all litters again' : r.listen_mode === 'except' ? 'Skip some litters' : 'Wait only for some litters')],
  ['name_request', 'name', (r) => `Call ${r.from_name || 'their pup'} “${r.name}”`],
  ['companion_request', 'Companion link', () => 'Send them their link']
];
export function requestsOf(e) {
  const out = [];
  for (const [field, word, sum] of REQUESTS) if (waits(e[field])) out.push({ word, sum: sum(e[field]) });
  for (const r of pendingExtraRequests(e)) out.push({ word: r.kind === 'cancel' ? 'cancel an extra' : 'extra', sum: r.name });
  for (const r of pendingPickupRequests(e)) out.push({ word: 'pickup', sum: r.kind === 'cancel' ? 'Cancel their pickup' : r.kind === 'address' ? 'Meet at their place' : 'A pickup time' });
  return out;
}

/** Everything waiting on her, most pressing first: [{ icon, tone, title, sub, href | go }].
 *  `go` is a part of the tab itself ('apps', 'fees', 'next', 'bought:<entry>:<sale>'). */
export function needsYou(ctx) {
  const out = [];
  const add = (icon, tone, title, sub, to) => out.push({ icon, tone, title, sub, ...to });
  const live = ctx.entries.filter((e) => !e.is_archived);
  const turns = turnsNow(ctx);
  for (const t of turns) {
    const e = entryById(ctx, t.entry_id), pick = pickOf(t), late = isTurnOverdue(t, ctx.now), tone = late ? 'red' : 'amber';
    if (pick) add('wallet', tone, `${nameOf(ctx, e)} · picked ${pupName(ctx, pick.chosen_dog_id)}`, `Deposit ${late ? 'was due' : 'due'} ${answerBy(t)}`, e ? { href: actHref(e) } : {});
    else add('clock', tone, `${nameOf(ctx, e)}’s turn`, turnLine(ctx, t), e ? { href: actHref(e) } : {});
  }
  for (const n of canStart(ctx)) {
    const c = startCard(ctx, n);
    add('list-ordered', 'blue', `${turns.length ? 'Can start now' : 'Next turn'}: ${c.name}`, `${c.line} · not offered yet`, { go: `next:${n.entry.id}` });
  }
  for (const o of ctx.offers.filter((x) => x.kennel_id === ctx.kennel.id && isHeldPick(x))) {
    const e = entryById(ctx, o.entry_id), late = o.respond_by_date && o.respond_by_date < ctx.today;
    add('hand-coins', late ? 'red' : 'violet', `${nameOf(ctx, e)} · ${pupName(ctx, o.chosen_dog_id)} held`, `Deposit ${late ? 'was due' : 'due'} ${deadlineLabel(o.respond_by_date, o.respond_by_time, day)}`, e ? { href: actHref(e) } : {});
  }
  for (const { entry: e, sale } of bought(ctx)) {
    add('link', 'amber', `${nameOf(ctx, e)} bought ${pupName(ctx, sale.dog_id)} and is still on the list`, `${sale.sale_date ? `Sold ${say(sale.sale_date)} · ` : ''}link them, or not the same family`, { go: `bought:${e.id}:${sale.id}` });
  }
  for (const e of live.filter((x) => waits(x.back_out_request))) add('circle-alert', 'red', `${nameOf(ctx, e)} · backing out`, e.back_out_request.reason?.label || 'Asked to back out', { href: actHref(e) });
  for (const e of live.filter((x) => x.status === 'active')) {
    const rc = readyCheck(e, ctx.today, ctx.config);
    if (!rc || rc.answer || !isReadyHeld(e, ctx.today, ctx.config)) continue;
    add('info', 'amber', `${nameOf(ctx, e)} · Ready now? no answer`, `Asked ${say(rc.asked)} · ${rc.answer_by ? `removed after ${say(rc.answer_by)}` : 'paused until they answer'}`, { href: offersHref(e) });
  }
  const apps = applications(ctx);
  if (apps.length) add('inbox', 'violet', `${plural(apps.length, 'new application')} to review`, apps.map((e) => nameOf(ctx, e)).join(', '), { go: 'apps' });
  const late = new Set(overdueFees(live, ctx.today).map((e) => e.id));
  for (const e of feesDue(ctx)) {
    add('wallet', late.has(e.id) ? 'red' : 'amber', e.fee_amount == null ? `${nameOf(ctx, e)} · add to the list` : `${nameOf(ctx, e)} · ${money(e.fee_amount)} fee`, feeLine(ctx, e, { amount: false }), { go: 'fees' });
  }
  for (const e of live) for (const r of requestsOf(e)) add('message-square-text', 'blue', `${nameOf(ctx, e)} · ${r.word}`, r.sum, { href: actHref(e) });
  for (const p of duplicateApplicationPairs(live.filter((e) => e.kennel_id === ctx.kennel.id), { contactsById: ctx.contactsById, dismissed: ctx.samePair })) {
    const reason = matchReasonText(p);
    add('copy', 'amber', `${nameOf(ctx, p.b)} may have applied twice`, `${reason.charAt(0).toUpperCase()}${reason.slice(1)} as an older application`.replace(/^The same/, 'Same'), { href: `waitlist-details.html?id=${enc(p.b.id)}&s=same&with=${enc(p.a.id)}` });
  }
  return out;
}

// --- applications and fees ----------------------------------------------------------------------
const byDate = (k) => (a, b) => (a[k] || '').localeCompare(b[k] || '') || (a.created_at || '').localeCompare(b.created_at || '');
export const applications = (ctx) => ctx.entries.filter((e) => !e.is_archived && e.status === 'applied').sort(byDate('applied_date'));
export const feesDue = (ctx) => ctx.entries.filter((e) => !e.is_archived && e.status === 'approved').sort(byDate('approved_date'));
export function feeLine(ctx, e, { amount = true } = {}) {
  const late = e.fee_due_date && e.fee_due_date < ctx.today;
  return [amount && e.fee_amount != null && money(e.fee_amount), e.approved_date && `approved ${say(e.approved_date)}`, e.fee_due_date && `${late ? 'was due' : 'due'} ${day(e.fee_due_date)}`]
    .filter(Boolean).join(' · ').replace(/^a/, (c) => (amount ? c : c.toUpperCase()));
}
/** The line of an application she reads first: their own words, else their home. */
export function appQuote(e) {
  const a = e.application || {};
  const t = String(a.about || '').trim() || [a.household, a.home, a.other_pets].map((x) => String(x || '').trim()).filter(Boolean).join(' · ');
  return t.length > 220 ? `${t.slice(0, 219).trimEnd()}…` : t;
}
/** Applications closed in the last 7 days that she can reopen, from Applications ('applied') or
 *  Fees due ('approved'): [{ entry, line }] (§5.7 item 39). */
export function closedLately(ctx, from) {
  const how = (e) => {
    if (e.status === 'declined') return from === 'applied' && canUndoDecline(e, ctx.today) ? ['Declined', e.declined_date] : null;
    if (e.status === 'expired') return from === 'approved' && canUndoExpire(e, ctx.today) ? ['Fee never came', e.expired_date] : null;
    if (e.status === 'withdrawn') return e.withdrawn_from === from && canUndoWithdrawal(e, ctx.today) ? ['Withdrawn', e.withdrawn_date] : null;
    return null;
  };
  return ctx.entries.map((e) => [e, how(e)]).filter(([, h]) => h).sort((a, b) => b[1][1].localeCompare(a[1][1])).map(([entry, [w, d]]) => ({ entry, line: `${w} · ${say(d)}` }));
}

// --- Selling now --------------------------------------------------------------------------------
const DISP = { undecided: ['Undecided', 'amber'], keeping: ['Keeping', 'green'], available: ['Available', 'blue'], placed: ['Placed', 'green'], health_hold: ['Health hold', 'amber'] };
export function sellCards(ctx) {
  const turns = turnsNow(ctx);
  return waitlistLitters(ctx.kennel, ctx.litters).map((l) => {
    const pups = ctx.dogs.filter((d) => d.litter_id === l.id && !d.is_archived && !d.pedigree_only);
    const open = pups.filter((d) => isPupAvailable(d, ctx.sales));
    const reserved = pups.filter(isPupReserved);
    const here = turns.filter((t) => t.offers.some((o) => o.litter_id === l.id));
    const undecided = pups.some((d) => d.status === 'puppy' && (d.disposition || 'undecided') === 'undecided');
    if (!(open.length || reserved.length || here.length || (undecided && !l.picks_opened_date))) return null;
    if (!l.picks_opened_date && !open.length && !undecided && !here.length) return null;
    const offered = pups.filter((d) => ['placed', 'available'].includes(d.disposition));
    // Taken: placed, or sold to someone whose sale hasn't set the pup's plan.
    const isTaken = (d) => d.disposition === 'placed' || (d.disposition === 'available' && !open.includes(d));
    const taken = offered.filter(isTaken).length;
    const word = (d) => {
      if (turns.some((t) => pickOf(t)?.chosen_dog_id === d.id)) return ['Picked', 'violet'];
      if (ctx.offers.some((o) => isHeldPick(o) && o.chosen_dog_id === d.id)) return ['Held', 'violet'];
      if (isTaken(d)) return DISP.placed;
      if (d.disposition === 'available' && here.some((t) => t.offers.some((o) => (o.eligible_dog_ids || []).includes(d.id)))) return ['Offered', 'blue'];
      return DISP[d.disposition || 'undecided'] || DISP.undecided;
    };
    const picks = !l.picks_opened_date ? { icon: 'eye', title: 'Preview and open picks', sub: 'Who’s in line, and what opening does', open: true }
      : { icon: 'list-ordered', title: 'Picks', sub: here.length > 1 ? `${here.map((t) => nameOf(ctx, entryById(ctx, t.entry_id))).join(' and ')} deciding`
        : here.length ? `${nameOf(ctx, entryById(ctx, here[0].entry_id))}’s turn · answer by ${answerBy(here[0])}`
          : turns.length && !ctx.config.turns_at_once ? `Waits for ${nameOf(ctx, entryById(ctx, turns[0].entry_id))}’s turn to end` : 'No open turn' };
    return {
      litter: l, name: litterName(ctx, l),
      pill: !l.picks_opened_date ? ['Picks not open', 'gray'] : open.length || here.length ? ['Picks open', 'green'] : ['Picks complete', 'gray'],
      line: !l.picks_opened_date ? plural(pups.length, 'pup')
        : `Picks opened ${say(l.picks_opened_date)} · ${taken} of ${plural(offered.length, 'pup')} taken${l.estimated_ready_date ? ` · ready ${say(l.estimated_ready_date)}` : ''}`,
      pct: offered.length ? Math.round((taken / offered.length) * 100) : null,
      pups: pups.map((d) => ({ id: d.id, name: d.call_name || 'Pup', pill: word(d) })), picks
    };
  }).filter(Boolean).sort((a, b) => Number(!a.litter.picks_opened_date) - Number(!b.litter.picks_opened_date)
    || (a.litter.whelp_date || '9999').localeCompare(b.litter.whelp_date || '9999'));   // selling first, then oldest
}
/** The next litter on the way, for its tile. */
export const nextExpected = (ctx) => waitlistLitters(ctx.kennel, ctx.litters).filter((l) => l.status === 'expected')
  .sort((a, b) => (a.whelp_date || '9999').localeCompare(b.whelp_date || '9999'))[0] || null;

// --- The list -----------------------------------------------------------------------------------
export const GROUPS = ['active', 'approved', 'applied', 'placed', 'removed', 'withdrawn', 'declined', 'expired'];
export const GROUP_LABEL = Object.fromEntries(WAITLIST_ENTRY_STATUS.map((s) => [s.value, s.value === 'expired' ? 'Fee never came' : s.label]));
const REASON = (r) => descriptor(WAITLIST_REMOVED_REASON, r)?.label || '';

/** The families in groups, On the list first with their numbers (a family keeps theirs until
 *  their pup goes home): [{ entry, group, no, pos… }]. */
export function listRows(ctx) {
  const numbered = numberedList(ctx.entries, ctx.kennel.id, ctx.programs, { sales: ctx.sales, dogs: ctx.dogs });
  const no = new Map(numbered.map((e, i) => [e.id, i + 1]));
  const rest = ctx.entries.filter((e) => !e.is_archived && !no.has(e.id) && !isFamilyPageOnly(e)).sort((a, b) => (b.updated_at || '').localeCompare(a.updated_at || ''));
  return [...numbered, ...rest].map((entry) => {
    const n = no.get(entry.id) || null;
    return { entry, group: n ? 'active' : entry.status, no: n, joined: anchorDate(entry) || entry.applied_date || '', name: nameOf(ctx, entry), pills: rowPills(ctx, entry), line: rowLine(ctx, entry, n) };
  });
}
/** "Only from Willow", "Not from Ash": who a family is listening for, by name. */
export function listeningLine(ctx, e) {
  const names = [...new Set([...(e.listen_dam_ids || []), ...(e.listen_sire_ids || [])].map((id) => dogOf(ctx, id)?.call_name).filter(Boolean))];
  const except = e.listen_mode === 'except';
  if (!names.length) return except ? 'Skips some litters' : 'Listening only';
  return `${except ? 'Not from' : 'Only from'} ${names.join(' or ')}`;
}
function rowPills(ctx, e) {
  const out = [];
  const p = ctx.programs.get(e.waitlist_program_id);
  if (p) out.push([p.name, 'violet', 'award']);
  if (holdsPlace(e, { sales: ctx.sales, dogs: ctx.dogs })) out.push([`Took ${pupName(ctx, ctx.sales.find((s) => s.id === e.placed_sale_id)?.dog_id)}`, 'green']);
  if (e.status === 'active') {
    if (isManuallyPaused(e, ctx.today)) out.push([`Paused to ${say(e.paused_until)}`, 'amber']);
    if (isReadyHeld(e, ctx.today, ctx.config)) out.push([ctx.today < readyFromDate(e) ? `Ready from ${say(readyFromDate(e))}` : 'Ready now? no answer', 'amber']);
    if (isListenOnly(e)) out.push([listeningLine(ctx, e), 'blue']);
    if (e.pref_breed && resolveBreed(e.pref_breed, kennelBreeds(ctx.kennel, ctx.dogs)) === null) out.push(['Breed matches no pup', 'red']);
    const used = passesUsed(e, ctx.offers);
    if (used) out.push([`${used} of ${maxPassesFor(ctx.config, p)} passes`, 'gray']);
    const held = heldPickOf(ctx.offers, e.id);
    const picked = !held && ctx.offers.find((o) => o.entry_id === e.id && !o.is_archived && isAwaitingDeposit(o));
    if (held) out.push([`${pupName(ctx, held.chosen_dog_id)} held`, 'violet']);
    else if (picked) out.push([`Picked ${pupName(ctx, picked.chosen_dog_id)}`, 'amber']);
    else if (turnsNow(ctx).some((t) => t.entry_id === e.id)) out.push(['Has an offer', 'amber']);
    else {
      const st = picksStanding(e, { offers: ctx.offers, litters: ctx.litters, pups: ctx.dogs, sales: ctx.sales, today: ctx.today, config: ctx.config });
      if (st && PICKS_STANDING_LABEL[st]) out.push([PICKS_STANDING_LABEL[st], 'gray']);
    }
    if (isMovedByBreeder(e)) out.push(['Moved by you', 'gray']);
  } else if (canReopen(ctx, e)) out.push(['Can undo', 'amber']);
  return out;
}
export const canReopen = (ctx, e) => canUndoRemoval(e, ctx.today) || canUndoDecline(e, ctx.today) || canUndoExpire(e, ctx.today) || canUndoWithdrawal(e, ctx.today);
function rowLine(ctx, e, n) {
  const pup = e.status === 'placed' && !n ? ctx.sales.find((s) => s.id === e.placed_sale_id) : null;
  const joined = anchorDate(e);
  const when = ['active', 'placed'].includes(e.status) && joined ? `joined ${say(joined)}` : e.status === 'approved' ? feeLine(ctx, e) : e.applied_date ? `applied ${say(e.applied_date)}` : '';
  return [pup && `Took ${pupName(ctx, pup.dog_id)}`, e.status === 'removed' && REASON(e.removed_reason), wantsLine(ctx, e), when].filter(Boolean).join(' · ');
}
export function listFilterDef(ctx) {
  return {
    date: 'Joined',
    get: {
      date: (r) => r.joined,
      Status: (r) => GROUP_LABEL[r.group],
      Wants: (r) => WANTS[r.entry.pref_sex] || 'Either',
      Use: (r) => uses(r.entry),
      Flags: (r) => [
        r.entry.status === 'active' && (isManuallyPaused(r.entry, ctx.today) || isReadyHeld(r.entry, ctx.today, ctx.config)) && 'Paused',
        isListenOnly(r.entry) && 'Listening only', passesUsed(r.entry, ctx.offers) > 0 && 'Has a pass',
        ctx.programs.has(r.entry.waitlist_program_id) && 'In a program'
      ].filter(Boolean)
    },
    text: (r) => `${r.name} ${r.entry.application?.name || ''} ${ctx.contactsById.get(r.entry.contact_id)?.email || r.entry.application?.email || ''} ${r.entry.pref_breed || ''}`,
    today: ctx.today
  };
}
/** Families with a page and no place: [{ entry, name, line, pill }]. */
export function pageOnly(ctx) {
  return ctx.entries.filter((e) => !e.is_archived && isFamilyPageOnly(e)).sort((a, b) => (b.updated_at || '').localeCompare(a.updated_at || '')).map((entry) => {
    const sale = ctx.sales.find((s) => s.id === entry.placed_sale_id);
    const state = entry.status !== 'placed' ? 'backed out' : sale?.status === 'delivered' ? 'home' : ['returned', 'cancelled', 'voided'].includes(sale?.status) ? `sale ${sale.status}` : 'not home yet';
    return { entry, name: nameOf(ctx, entry), line: [sale && pupName(ctx, sale.dog_id), state].filter(Boolean).join(' · ') };
  });
}

// --- Programs ----------------------------------------------------------------------------------
const set = (v) => v != null && v !== '';
export const SAME = 'Same as everyone';
export const PROGRAM_RULES = [
  { k: 'fee', label: 'Application fee', own: ['Fee ($)', 'number', 0], opts: [[SAME, { fee_override: null }], ['Waived', { fee_override: 0 }]], value: (p) => (!set(p.fee_override) ? SAME : Number(p.fee_override) === 0 ? 'Waived' : money(p.fee_override)), change: (n) => ({ fee_override: n }) },
  { k: 'priority', label: 'Priority', opts: [['Standard', { priority: 'standard' }], ['Ahead of standard', { priority: 'ahead' }]], value: (p) => (p.priority === 'ahead' ? 'Ahead of standard' : 'Standard') },
  { k: 'respond', label: 'Time to answer an offer', own: ['Days', 'number', 1], opts: [[SAME, { respond_days_override: null }], ['5 days', { respond_days_override: 5 }], ['7 days', { respond_days_override: 7 }]], value: (p) => (set(p.respond_days_override) ? plural(Number(p.respond_days_override), 'day') : SAME), change: (n) => ({ respond_days_override: n }) },
  { k: 'passes', label: 'Do passes count toward removal?', own: ['Passes before removal', 'number', 1], opts: [['Yes', { passes_count: true, max_passes_override: null }], ['No', { passes_count: false, max_passes_override: null }]], value: (p) => (p.passes_count === false ? 'No' : set(p.max_passes_override) ? `Yes, after ${p.max_passes_override}` : 'Yes'), change: (n) => ({ passes_count: true, max_passes_override: n }) },
  { k: 'pause', label: 'Pause without losing position', opts: [['Yes', { pause_allowed: true }], ['No', { pause_allowed: false }]], value: (p) => (p.pause_allowed ? 'Yes' : 'No') }
];
/** What she typed as her own value: { changes } or { error }. */
export function ownRule(rule, text) {
  const n = Number(String(text).replace(/[$,\s]/g, ''));
  if (String(text).trim() === '' || !Number.isFinite(n) || n < rule.own[2]) return { error: rule.k === 'fee' ? 'Type an amount, like 150' : 'Type a number, 1 or more' };
  if (rule.k !== 'fee' && !Number.isInteger(n)) return { error: 'Type a whole number' };
  return { changes: rule.change(n) };
}
export function programLine(p) {
  return [
    !set(p.fee_override) ? '' : Number(p.fee_override) === 0 ? 'Fee waived' : `${money(p.fee_override)} fee`,
    p.priority === 'ahead' ? 'ahead of standard' : '', set(p.respond_days_override) ? `${plural(Number(p.respond_days_override), 'day')} to answer` : '',
    p.passes_count === false ? 'passes don’t count' : set(p.max_passes_override) ? `${plural(Number(p.max_passes_override), 'pass', 'passes')} before removal` : '',
    p.pause_allowed ? 'may pause' : ''
  ].filter(Boolean).join(' · ').replace(/^./, (c) => c.toUpperCase()) || 'Same rules as everyone';
}

// --- Add family ----------------------------------------------------------------------------------
export const emptyFamily = (today) => ({ name: '', email: '', phone: '', address: '', pick: '', who: '', sex: 'any', breed: '', use: [], ready: '', listen: 'all', dam: '', sire: '', program: '', fee: 'paid', paid: today, from: '', notes: '' });
export function familyProblems(f, { today }) {
  const out = [];
  if (!f.pick && !f.name.trim()) out.push(['name', 'Add their name']);
  if (!f.pick && f.email.trim() && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(f.email.trim())) out.push(['email', 'That email doesn’t look right']);
  if (f.listen === 'some' && !f.dam && !f.sire) out.push(['dam', 'Pick a dam or a sire, or choose Any']);
  if (f.fee === 'paid' && f.paid && f.paid > today) out.push(['paid', 'That date hasn’t come yet']);
  return out;
}
/** The application record her form makes (waitlistActions.addTypedFamily saves it). */
export function familyRecord(f, { contact = null, kennelId, today }) {
  const v = (s) => String(s || '').trim();
  return {
    kennel_id: kennelId, status: 'applied', applied_date: f.fee === 'paid' && f.paid ? f.paid : today,
    ...(contact ? { contact_id: contact.id } : {}),
    application: contact
      ? { name: contact.name || '', email: contact.email || '', phone: contact.phone || '', location: contact.address || '', heard_from: v(f.from) }
      : { name: v(f.name), email: v(f.email), phone: v(f.phone), location: v(f.address), heard_from: v(f.from) },
    waitlist_program_id: f.program || null, pref_sex: f.sex, pref_breed: f.breed || '', pref_purposes: f.use, ready_timing: f.ready || null,
    ...(f.listen === 'some' ? { listen_mode: 'selected', listen_dam_ids: f.dam ? [f.dam] : [], listen_sire_ids: f.sire ? [f.sire] : [] } : {}),
    notes: v(f.notes)
  };
}
/** Where they'd land: their number if they joined on `date`. */
export function placeIfJoined(ctx, { programId = null, date }) {
  const me = { id: ' new', kennel_id: ctx.kennel.id, status: 'active', waitlist_program_id: programId || null, fee_received_date: date, fee_received_at: '9999' };
  return numberedList([...ctx.entries.filter((e) => e.id !== me.id), me], ctx.kennel.id, ctx.programs, { sales: ctx.sales, dogs: ctx.dogs }).findIndex((e) => e.id === me.id) + 1;
}
