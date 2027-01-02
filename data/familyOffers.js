// familyOffers.js — Offers & passes on a waitlist family's page, its words and rules (UI Redesign
// plan Phase 5, §5.10 batch B, piece 1; D53; the prototype's PSEC.offers and litterRows). Pure:
// assets/familyOffersScreen.js draws it and does what's tapped. `ctx` is waitlistTab.js's, with
// { pairings, allLitters } (archived ones too, for the names of old turns).
//   standing       the lines under their numbers
//   litterRows     each open and coming litter: in line, or why not, and "Not this litter"
//   turnRows       every turn they've had, with Undo, Don't count and Changed their mind
//   readyCard      "Ready now?" and its answer
//   doing, closed  what Do something offers a family on the list, and one whose run has ended
//   placeWords     what a typed place means (the number itself is never kept)
import {
  placeRange, placeSpot, passesUsed, maxPassesFor, countsAsPass, isMovedByBreeder, readyCheck, readyFromDate, isManuallyPaused, isReadyHeld, isListeningFor,
  isPicksOpen, isWaitlistLitter, upcomingItems, eligiblePupsFor, isPupAvailable, prepassFor, prepassTargets, isPrepassedRow, undoPassBlocker, heldPickOf, isHeldPick, sideSaleOf,
  passReasons, turnIdOf, deadlineLabel, canUndoRemoval, canUndoDecline, canUndoExpire, isFamilyPageOnly, REMOVAL_UNDO_DAYS
} from './waitlistRules.js';
import { RELEASED_SALE_STATUSES, WAITLIST_OPEN_STATUSES } from './vocab.js';
import { addDaysToYMD } from './dateUtils.js';
import { DUE_DAYS } from './litterPairing.js';
import { say, day, nameOf, pupName, litterName, listeningLine, canReopen } from './waitlistTab.js';

const dated = (ctx, ymd) => (ymd ? `${say(ymd)}${ymd.slice(0, 4) === ctx.today.slice(0, 4) ? '' : `, ${ymd.slice(0, 4)}`}` : '');
const programOf = (ctx, e) => ctx.programs.get(e.waitlist_program_id) || null;
const lists = (ctx) => ({ sales: ctx.sales, dogs: ctx.dogs });
const isLive = (ctx, e) => e.status === 'active' && !e.is_archived && !isFamilyPageOnly(e);
const theirs = (ctx, e) => ctx.offers.filter((o) => o.entry_id === e.id && !o.is_archived);

/** A family's reason, in their words when they gave some. */
export const reasonText = (r) => (!r ? '' : r.text ? `“${r.text}”` : r.label || '');

/** The lines under their numbers: [text]. Never the date that holds a moved place (D53). */
export function standing(ctx, e) {
  if (!isLive(ctx, e)) return [];
  const p = programOf(ctx, e), since = e.fee_received_date || e.approved_date;
  const counts = passCounts(ctx, e);
  const program = p && (!counts ? 'passes aren’t held against them' : p.priority === 'ahead' ? 'ahead of standard families' : '');
  return [
    [since && `In line since ${dated(ctx, since)}`, program && `${p.name}: ${program}`].filter(Boolean).join(' · '),
    counts && passesUsed(e, ctx.offers) && passesUsed(e, ctx.offers) + 1 >= maxPassesFor(ctx.config, p) ? 'Next pass removes them from the list.' : ''
  ].filter(Boolean);
}
export const isMoved = (ctx, e) => isLive(ctx, e) && isMovedByBreeder(e);

// --- Their litters ------------------------------------------------------------------------------
// Why no turn reaches them on any litter now, or ''.
function heldWhy(ctx, e) {
  const held = heldPickOf(ctx.offers, e.id), side = sideSaleOf(e, ctx.sales);
  if (held) return `${pupName(ctx, held.chosen_dog_id)} is held for them`;
  if (side) return `Buying ${pupName(ctx, side.dog_id)}`;
  if (isManuallyPaused(e, ctx.today)) return 'Paused';
  if (isReadyHeld(e, ctx.today, ctx.config)) {
    const from = readyFromDate(e);
    return ctx.today < from ? `Ready from ${dated(ctx, from)}` : 'Waiting on Ready now?';
  }
  return '';
}
function pupWhy(ctx, e, l) {
  const pups = ctx.dogs.filter((d) => d.litter_id === l.id);
  if (!pups.some((d) => isPupAvailable(d, ctx.sales))) return 'No pup open yet';
  return eligiblePupsFor(e, l, pups, ctx.sales, { today: ctx.today, config: ctx.config }).length ? '' : 'No open pup matches what they want';
}
// Their turn on this litter: [text, tone] for one they have or had, or null.
function turnPill(ctx, e, l) {
  const on = theirs(ctx, e).filter((o) => o.litter_id === l.id);
  const open = on.find((o) => o.outcome === 'open');
  if (open) return isHeldPick(open) ? ['Pup held', 'violet'] : ['Their turn now', 'amber'];
  const o = on.filter((x) => ['accepted', 'passed', 'no_response'].includes(x.outcome) || x.backed_out_date)
    .sort((a, b) => (a.outcome_date || a.offered_date || '').localeCompare(b.outcome_date || b.offered_date || '')).at(-1);
  if (!o) return null;
  if (o.backed_out_date) return ['Backed out', 'gray'];
  if (o.outcome === 'accepted') return ['Took a pup', 'green'];
  return [isPrepassedRow(o) ? 'Said no' : o.outcome === 'passed' ? 'Passed' : 'No answer', 'gray'];
}
function dueOn({ litter, pairing }) {
  const bred = pairing?.planned_date || pairing?.last_observed_date;
  return litter?.whelp_date || pairing?.expected_due_date || (bred ? addDaysToYMD(bred, DUE_DAYS) : '');
}
function comingWhen(ctx, x) {
  const { litter, pairing } = x, due = dueOn(x);
  if (litter && litter.status !== 'expected') return `${litter.whelp_date ? `Born ${say(litter.whelp_date)}, p` : 'P'}icks not open`;
  if (!litter && pairing?.status === 'planned') return pairing.planned_date ? `Planned for ${dated(ctx, pairing.planned_date)}` : 'Planned';
  return due ? `Due ${dated(ctx, due)}` : 'On the way';
}
/** Every litter with picks open, then the ones to come: [{ key, name, pill, sub, tap, no }].
 *  `key` is litter:<id> or pairing:<id>; `tap`: 'no' records Not this litter, 'back' takes it
 *  back (`no` is what they said), '' opens nothing. */
export function litterRows(ctx, e) {
  if (!isLive(ctx, e)) return [];
  const pairings = ctx.pairings || [];
  const can = prepassTargets(e, { litters: ctx.litters, pairings, offers: ctx.offers });
  const open = ctx.litters.filter((l) => isWaitlistLitter(l, ctx.kennel) && isPicksOpen(l)).sort((a, b) => (a.whelp_date || '9999').localeCompare(b.whelp_date || '9999'));
  const held = heldWhy(ctx, e), stage = { early_litter: 0, pairing: 1, planned_pairing: 2 };
  const coming = upcomingItems(ctx.kennel, { litters: ctx.litters, pairings, dogs: ctx.dogs, sales: ctx.sales })
    .sort((a, b) => stage[a.kind] - stage[b.kind] || (dueOn(a) || '9999').localeCompare(dueOn(b) || '9999'));
  return [...open.map((litter) => ({ litter, when: 'Picks open' })),
    ...coming.map((x) => ({ litter: x.litter, pairing: x.pairing, when: comingWhen(ctx, x) }))
  ].map(({ litter, pairing, when }) => {
    const it = litter || pairing, base = { key: `${litter ? 'litter' : 'pairing'}:${it.id}`, name: litterName(ctx, it), sub: when, tap: '', no: null };
    const turn = litter && turnPill(ctx, e, litter);
    if (turn) return { ...base, pill: turn };
    const no = litter ? prepassFor(e, litter) : (e.prepasses || []).find((p) => p.pairing_id === pairing.id);
    if (no) return { ...base, pill: ['Said no', 'amber'], sub: [when, reasonText(no.reason)].filter(Boolean).join(' · '), tap: 'back', no };
    const why = !isListeningFor(e, it) ? listeningLine(ctx, e) : held || (litter && litter.status !== 'expected' ? pupWhy(ctx, e, litter) : '');
    return { ...base, pill: why ? ['Not in line', 'gray'] : ['In line', 'green'], sub: [when, why].filter(Boolean).join(' · '),
      tap: (litter ? can.litters : can.pairings).some((x) => x.id === it.id) ? 'no' : '' };
  });
}
/** Whether a pass counts for them: their program may not hold it against them. */
export const passCounts = (ctx, e) => countsAsPass('passed', { config: ctx.config, program: programOf(ctx, e) });
/** What was said, for a litter they said no to. */
export const saidLine = (ctx, e, no) => `${no.by === 'breeder' ? 'Told you' : 'Said on their status page'}${no.date ? ` ${say(no.date)}` : ''}. Left out of their turn when it comes${passCounts(ctx, e) ? ', and it counts as a pass then' : ''}.`;
/** The reasons to tap, and whether their own words are taken too (Other is on). */
export function noReasons(ctx) {
  const all = passReasons(ctx.config);
  return { taps: all.filter((r) => r.id !== 'other'), own: all.some((r) => r.id === 'other') };
}
/** What undoing takes: { litter_id } or { pairing_id }, as the saved answer is kept (one given
 *  on the pairing carries over to its litter). */
export const noTarget = (no) => (no.litter_id ? { litter_id: no.litter_id } : { pairing_id: no.pairing_id });

// --- Turns --------------------------------------------------------------------------------------
const FORGIVEN = /Pass not counted: you gave|Pass forgiven by you/;
function outcome(ctx, o, pup) {
  const name = pup ? pupName(ctx, pup) : '';
  if (isPrepassedRow(o)) return ['Said no ahead of their turn', 'gray', 'arrow-right'];
  if (o.backed_out_date) return [name ? `Backed out of ${name}` : 'Backed out', 'gray', 'x'];
  if (o.outcome === 'accepted') return [`Took ${name || 'a pup'}`, 'green', 'check'];
  if (o.outcome === 'passed') return ['Passed', 'gray', 'arrow-right'];
  if (o.outcome === 'no_response') return [name ? 'No deposit by the deadline' : 'No answer by the deadline', 'amber', 'clock'];
  return ['Called off', 'gray', 'x'];
}
/** Their turns that have ended, newest first: [{ id, name, out: [text, tone, icon], counted, forgiven,
 *  sub, undo, back, forgive }]; the last three are the offer each one acts on, or null. The
 *  turn they hold now is a row of its own (familyHub.turnNeeds). */
export function turnRows(ctx, e) {
  const mine = theirs(ctx, e), groups = new Map();
  for (const o of mine) {
    const k = isPrepassedRow(o) ? `no:${o.id}` : turnIdOf(o);
    groups.set(k, [...(groups.get(k) || []), o]);
  }
  const litters = new Map([...(ctx.allLitters || ctx.litters)].map((l) => [l.id, l]));
  const ended = [...groups.entries()].filter(([, os]) => !os.some((o) => o.outcome === 'open')).map(([id, os]) => {
    const lead = os.find((o) => o.outcome === 'accepted') || os.find((o) => o.backed_out_date) || os.find((o) => o.outcome === 'passed') || os.find((o) => o.outcome === 'no_response') || os[0];
    return { id, os, lead, at: lead.offered_date || lead.outcome_date || '', made: lead.created_at || '' };
  }).sort((a, b) => b.at.localeCompare(a.at) || b.made.localeCompare(a.made));
  // Undo gives back the last turn they had, and never while they hold one.
  const last = mine.some((o) => o.outcome === 'open') ? null : ended.find((t) => !isPrepassedRow(t.lead) && t.lead.outcome !== 'voided');
  const byPasses = e.status === 'removed' && e.removed_reason === 'second_pass';
  return ended.map((t) => {
    const { lead, os } = t, counted = os.find((o) => o.counts_as_pass === true), no = isPrepassedRow(lead);
    const names = [...new Set(os.map((o) => litters.get(o.litter_id)).filter(Boolean).map((l) => litterName(ctx, l)))];
    const by = lead.respond_by_date ? `answer by ${deadlineLabel(lead.respond_by_date, lead.respond_by_time, say)}` : '';
    return {
      id: t.id, name: names.join(', ') || 'An earlier litter', out: outcome(ctx, lead, os.find((o) => o.chosen_dog_id)?.chosen_dog_id),
      counted: Boolean(counted), forgiven: !counted && os.some((o) => FORGIVEN.test(o.notes || '')),
      sub: [no ? (t.at ? `Their turn came ${dated(ctx, t.at)}` : '') : lead.offered_date ? `Offered ${dated(ctx, lead.offered_date)}` : '', no ? '' : by, reasonText(lead.pass_reason)].filter(Boolean).join(' · '),
      undo: t === last && !undoPassBlocker(lead, e, ctx.today) ? lead.id : null,
      back: no && isLive(ctx, e) ? lead.id : null,
      // A family removed for their passes comes back with Undo removal instead.
      forgive: counted && !byPasses ? counted.id : null
    };
  });
}

// --- "Ready now?" -------------------------------------------------------------------------------
/** null, or { asked, then } while it's unanswered, or { icon, tone, title, sub } for an answer
 *  that still holds (a pause says its own date under Do something). */
export function readyCard(ctx, e) {
  const rc = isLive(ctx, e) ? readyCheck(e, ctx.today, ctx.config) : null;
  if (!rc) return null;
  const was = e.ready_check || {};
  if (rc.answer === 'yes') return { icon: 'circle-check', tone: 'green', title: 'Ready now: yes', sub: was.answered_date ? `Answered ${dated(ctx, was.answered_date)}` : '' };
  if (rc.answer === 'no') {
    if (!was.until || was.until < ctx.today || isManuallyPaused(e, ctx.today)) return null;
    return { icon: 'clock', tone: 'amber', title: `Not ready until ${dated(ctx, was.until)}`, sub: was.reason ? `“${was.reason}”` : '' };
  }
  const how = ctx.config.ready_no_answer;
  return { asked: dated(ctx, rc.asked), then: rc.answer_by ? `removed if no answer by ${dated(ctx, rc.answer_by)}` : how === 'unpause' ? 'in line as normal' : 'no turns until they answer' };
}

// --- Do something -------------------------------------------------------------------------------
/** What a family on the list can be given: { offer, sell, paused, leaving }. `leaving` is what
 *  taking them off ends, to ask about first. */
export function doing(ctx, e) {
  const open = theirs(ctx, e).filter((o) => o.outcome === 'open'), side = sideSaleOf(e, ctx.sales);
  const names = [...new Set(open.map((o) => litterName(ctx, ctx.litters.find((l) => l.id === o.litter_id) || {})))];
  const pick = open.find((o) => o.chosen_dog_id);
  return {
    offer: !open.length && !side, sell: !side,
    paused: isManuallyPaused(e, ctx.today) ? { until: dated(ctx, e.paused_until), why: String(e.pause_reason || '').trim() } : null,
    leaving: [
      open.length && (pick ? `${pupName(ctx, pick.chosen_dog_id)}, the pup they picked, is let go. Their turn ends and isn’t a pass.` : `Their turn on ${names.join(', ')} ends and isn’t a pass.`),
      side && `Their sale of ${pupName(ctx, side.dog_id)}, still waiting on its deposit, is cancelled.`
    ].filter(Boolean)
  };
}
/** How a fee that's still due can close: [[what, label]]. */
export const CLOSE_WAYS = [['withdraw', 'Withdrawn'], ['expire', 'Fee never came']];

/** A run that has ended: { undo: { title, sub } | null, offList, backOut, again: { title } | null }. */
export function closed(ctx, e) {
  const on = canUndoRemoval(e, ctx.today) ? ['Undo removal', e.removed_date, e.removed_reason === 'second_pass' ? 'Back at their old place; their last pass won’t count' : 'Back at their old place']
    : canUndoDecline(e, ctx.today) ? ['Undo decline', e.declined_date, 'Back to their application']
      : canUndoExpire(e, ctx.today) ? ['Reopen their application', e.expired_date, 'Waiting for their fee again']
        : canReopen(ctx, e) ? ['Undo withdrawal', e.withdrawn_date, { applied: 'Back to their application', approved: 'Waiting for their fee again' }[e.withdrawn_from] || 'Back at their old place'] : null;
  const sale = e.status === 'placed' && ctx.sales.find((s) => s.id === e.placed_sale_id && !s.is_archived && !RELEASED_SALE_STATUSES.includes(s.status));
  const going = sale && sale.status !== 'delivered';
  // Already back on the list as a newer application: nothing to start.
  const back = e.contact_id && ctx.entries.some((x) => x.id !== e.id && !x.is_archived && x.contact_id === e.contact_id && WAITLIST_OPEN_STATUSES.includes(x.status));
  return {
    undo: on && !e.is_archived ? { title: on[0], sub: `${on[2]} · until ${say(addDaysToYMD(on[1], REMOVAL_UNDO_DAYS))}` } : null,
    offList: Boolean(sale) && !isFamilyPageOnly(e), pup: sale ? pupName(ctx, sale.dog_id) : '', backOut: Boolean(going),
    again: back || e.is_archived || WAITLIST_OPEN_STATUSES.includes(e.status) ? null : { title: e.status === 'placed' ? 'Another pup' : 'Apply again' }
  };
}

// --- Change position ----------------------------------------------------------------------------
export const rangeFor = (ctx, e) => placeRange(e, ctx.entries, ctx.programs, lists(ctx));
/** { ok, text } for what's typed: who they'd stand between, or what can be typed. */
export function placeWords(ctx, e, raw) {
  const range = rangeFor(ctx, e), typed = String(raw ?? '').trim(), n = Number(typed);
  const top = range.programsAhead ? `Families in a program that goes ahead stay first, so #${range.from} is the top for them.` : '';
  if (!typed) return { ok: false, text: top || `Type any place from #${range.from} to #${range.to}.` };
  if (n === range.current) return { ok: false, text: `They’re #${n} now.` };
  const spot = placeSpot(e, ctx.entries, n, ctx.programs, lists(ctx));
  if (!spot) return { ok: false, text: n < range.from && top ? top : `Type a place from #${range.from} to #${range.to}.` };
  return { ok: true, text: `#${n}: ${spot.after ? `after ${nameOf(ctx, spot.after)}` : 'first on the list'}, ${spot.before ? `before ${nameOf(ctx, spot.before)}` : 'last on the list'}` };
}
/** When a turn that's back is due, for the toast. */
export const dueWords = (o) => deadlineLabel(o.respond_by_date, o.respond_by_time, day);
