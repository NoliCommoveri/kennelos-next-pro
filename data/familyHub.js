// familyHub.js — a waitlist family's own page, its words and rules (UI Redesign plan Phase 5,
// §5.10 batch B; the prototype's S.person and its Application). Pure: pages/waitlist-family.js
// hands in waitlistTab.js's `ctx`, the entry, and what it read about the sale and credits.
//   pillsFor, placeFor    the card at the top
//   waitingFor            what needs an answer, each row with where it's settled
//   turnNeeds             the ones about a turn or a pup, which Offers & passes shows too
//   tilesFor              the page's parts
//   appFacts, otherAnswers, stillToAnswer, changesLine   Application
// Parts that aren't rebuilt yet open the old family page (waitlistTab.actHref); batch B's later
// pieces point them here one by one.
import {
  openTurns, heldPickOf, isTurnOverdue, deadlineLabel, overallPositions, prefPlaces, passesUsed, maxPassesFor, isManuallyPaused, isReadyHeld, readyFromDate, readyCheck,
  isListenOnly, isFamilyPageOnly, resolveBreed, kennelBreeds, sideSaleOf, lostSaleFamily, feeOutcome, unreadActivity, turnIdOf, PREF_FIELD_LABEL
} from './waitlistRules.js';
import { creditTotal } from './receivedCredits.js';
import { formQuestions, entryQuestions, unansweredShown, answerText, POLICIES_READ_LOCK } from './waitlistForm.js';
import { applicationMatches, matchReasonText } from './applicationDuplicates.js';
import { isHeldEmail } from './waitlistOutbox.js';
import { WAITLIST_OPEN_STATUSES, WAITLIST_READY_TIMING, WAITLIST_ENTRY_STATUS, descriptor } from './vocab.js';
import { say, day, money, nameOf, pupName, litterName, listeningLine, canReopen, turnLine, requestsOf, actHref, familyHref, offersHref, WANTS, USE, GROUP_LABEL } from './waitlistTab.js';

const enc = encodeURIComponent;
const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
const dated = (ctx, ymd) => (ymd ? `${say(ymd)}${ymd.slice(0, 4) === ctx.today.slice(0, 4) ? '' : `, ${ymd.slice(0, 4)}`}` : '');
const TONE = { applied: 'violet', approved: 'amber', active: 'green', placed: 'gray', removed: 'red' };
const several = (ctx) => kennelBreeds(ctx.kennel, ctx.dogs).length > 1;
const isOpen = (e) => WAITLIST_OPEN_STATUSES.includes(e.status);
export const applicationHref = (e) => `${familyHref(e)}&s=application`;
export const applicationEditHref = (e) => `waitlist-application.html?id=${enc(e.id)}`;
/** Their fee, changing it, and one of their credits (a new one without an id). */
export const feeHref = (e) => `${familyHref(e)}&s=fee`;
export const feeEditHref = (e) => `${familyHref(e)}&s=feeedit`;
export const creditHref = (e, id = '') => `${familyHref(e)}&s=credit${id ? `&credit=${enc(id)}` : ''}`;
/** Their details, and what's at its foot: Same family as (then the other one), Add to Do not sell. */
export const editHref = (e) => `waitlist-details.html?id=${enc(e.id)}`;
export const sameHref = (e, other = null, merging = false) => `${editHref(e)}&s=same${other ? `&with=${enc(other.id)}` : ''}${merging ? '&merge=1' : ''}`;
export const dnsHref = (e) => `${editHref(e)}&s=dns`;

// --- the card at the top ------------------------------------------------------------------------
/** [[text, tone, icon?]]: where they stand, their program, a pause, the litters they wait for. */
export function pillsFor(ctx, e) {
  const out = [isFamilyPageOnly(e) ? ['Family page only', 'blue'] : [GROUP_LABEL[e.status] || e.status, TONE[e.status] || 'gray']];
  const p = ctx.programs.get(e.waitlist_program_id);
  if (p) out.push([p.name, 'violet', 'award']);
  if (isOpen(e)) {
    if (isManuallyPaused(e, ctx.today)) out.push([`Paused to ${say(e.paused_until)}`, 'amber']);
    else if (e.status === 'active' && isReadyHeld(e, ctx.today, ctx.config) && ctx.today < readyFromDate(e)) out.push([`Ready from ${say(readyFromDate(e))}`, 'amber']);
    if (isListenOnly(e)) out.push([listeningLine(ctx, e), 'blue']);
    if (breedUnknown(ctx, e)) out.push(['Breed matches no pup', 'red']);
  } else if (canReopen(ctx, e)) out.push(['Can undo', 'amber']);
  if (e.is_archived) out.push(['Archived', 'gray']);
  return out;
}
export const breedUnknown = (ctx, e) => Boolean(e.pref_breed) && resolveBreed(e.pref_breed, kennelBreeds(ctx.kennel, ctx.dogs)) === null;

/** Their numbers, for a family on the list: [[number, what it counts]], the passes last. */
export function placeFor(ctx, e) {
  if (e.status !== 'active' || e.is_archived) return [];
  const numbering = { sales: ctx.sales, dogs: ctx.dogs };
  const no = overallPositions(ctx.entries, ctx.kennel.id, ctx.programs, numbering).get(e.id);
  if (!no) return [];
  const places = prefPlaces(ctx.entries, ctx.kennel.id, ctx.programs, ctx.config, numbering).get(e.id) || {};
  const out = [[`#${no}`, 'overall']];
  if (places.sex) out.push([`#${places.sex}`, `for ${WANTS[e.pref_sex].toLowerCase()}s`]);
  // Several answers narrow it: the place among families who'd take the same pup, when it differs.
  const narrowed = places.all || (places.sex ? null : places.breed || places.purposes || places.colors);
  if (narrowed && narrowed !== no && narrowed !== places.sex) out.push([`#${narrowed}`, 'for what they want']);
  out.push([`${passesUsed(e, ctx.offers)} of ${maxPassesFor(ctx.config, ctx.programs.get(e.waitlist_program_id))}`, 'passes used']);
  return out;
}

// --- what needs an answer -----------------------------------------------------------------------
/** A turn they hold, a pup held for its deposit, a pup they lost and a sale outside their turn:
 *  { turn, held, lost, side }, each a row or null. */
export function turnNeeds(ctx, e) {
  if (e.is_archived) return {};
  const act = actHref(e, 'interact'), need = (icon, tone, title) => ({ icon, tone, title, sub: '', href: act });
  const turn = openTurns(ctx.offers, ctx.kennel.id).find((t) => t.entry_id === e.id), held = heldPickOf(ctx.offers, e.id), side = sideSaleOf(e, ctx.sales);
  const pick = turn?.offers.some((o) => o.chosen_dog_id), line = turn && turnLine(ctx, turn);
  const late = held && held.respond_by_date && held.respond_by_date < ctx.today;
  const mine = ctx.offers.filter((o) => o.entry_id === e.id);
  const lost = ctx.sales.find((s) => (s.id === e.placed_sale_id || mine.some((o) => o.sale_id === s.id)) && lostSaleFamily(s, [e], mine));
  return {
    turn: turn ? need(pick ? 'wallet' : 'clock', isTurnOverdue(turn, ctx.now) ? 'red' : 'amber', pick ? cap(line) : `Offered ${line}`) : null,
    held: held ? need('hand-coins', late ? 'red' : 'violet', `${pupName(ctx, held.chosen_dog_id)} held · deposit ${late ? 'was due' : 'due'} ${deadlineLabel(held.respond_by_date, held.respond_by_time, day)}`) : null,
    lost: lost ? need('triangle-alert', 'red', `Lost ${pupName(ctx, lost.dog_id)} · put them back in line`) : null,
    side: side ? need('wallet', 'blue', `${pupName(ctx, side.dog_id)}: deposit due${side.side_deposit_due ? ` ${day(side.side_deposit_due)}` : ''}`) : null
  };
}
/** [{ icon, tone, title, sub, href }], most pressing first. */
export function waitingFor(ctx, e) {
  if (e.is_archived) return [];
  const { turn, held, lost, side } = turnNeeds(ctx, e);
  const out = [turn, held].filter(Boolean);
  const add = (icon, tone, title, href, sub = '') => out.push({ icon, tone, title, href, sub });
  const act = actHref(e, 'interact');
  if (e.back_out_request && !e.back_out_request.decided) add('circle-alert', 'red', 'Asks to back out', act, e.back_out_request.reason?.label || '');
  if (lost) out.push(lost);
  if (e.status === 'approved') {
    const late = e.fee_due_date && e.fee_due_date < ctx.today;
    add('wallet', late ? 'red' : 'amber', e.fee_amount == null ? 'No fee to pay · add them to the list' : `${money(e.fee_amount)} fee ${late ? 'was due' : 'due'}${e.fee_due_date ? ` ${day(e.fee_due_date)}` : ''}`, feeHref(e));
  }
  if (e.status === 'applied') add('inbox', 'violet', 'Application waiting for your review', applicationHref(e));
  const rc = e.status === 'active' ? readyCheck(e, ctx.today, ctx.config) : null;
  if (rc && !rc.answer && isReadyHeld(e, ctx.today, ctx.config)) add('info', 'amber', 'Ready now? No answer yet', offersHref(e), `Asked ${say(rc.asked)}`);
  if ((e.messages || []).some(isHeldEmail)) add('mail', 'amber', 'An email to them is waiting for you', actHref(e, 'history'));
  for (const r of requestsOf(e)) add('message-square-text', 'blue', `Asks: ${r.word}`, act, r.sum);
  if (side) out.push(side);
  if (isOpen(e)) {
    for (const m of applicationMatches(e, ctx.entries, { contactsById: ctx.contactsById, dismissed: ctx.samePair }).slice(0, 3)) {
      add('copy', 'amber', `${m.strength === 'certain' ? 'Likely' : 'Maybe'} the same family as ${nameOf(ctx, m.entry)}`, sameHref(e, m.entry), cap(matchReasonText(m)));
    }
  }
  return out;
}

// --- the parts ----------------------------------------------------------------------------------
/** Their turns, oldest first: [{ on, out, pup }]; the offers of one turn count once. */
function turnsOf(ctx, e) {
  const by = new Map();
  for (const o of ctx.offers) {
    if (o.entry_id !== e.id || o.is_archived) continue;
    const k = turnIdOf(o);
    by.set(k, [...(by.get(k) || []), o]);
  }
  return [...by.values()].map((os) => {
    const took = os.find((o) => o.outcome === 'accepted'), open = os.find((o) => o.outcome === 'open');
    const lead = took || open || os.find((o) => o.outcome === 'passed') || os.find((o) => o.outcome === 'no_response') || os[0];
    return { on: lead.offered_date || '', out: lead.outcome, pup: (took || os.find((o) => o.chosen_dog_id))?.chosen_dog_id || null };
  }).sort((a, b) => a.on.localeCompare(b.on));
}
function turnWord(ctx, t) {
  const pup = t.pup ? pupName(ctx, t.pup) : '';
  if (t.out === 'accepted') return pup ? `Took ${pup}` : 'Took a pup';
  if (t.out === 'passed') return 'Passed';
  if (t.out === 'no_response') return pup ? 'No deposit by the deadline' : 'No answer by the deadline';
  return 'Called off';
}
function offersSub(ctx, e, sale) {
  if (e.status === 'active') {
    // A turn they hold is already a row above.
    const last = turnsOf(ctx, e).filter((t) => t.out !== 'open').at(-1);
    return last ? [turnWord(ctx, last), say(last.on)].filter(Boolean).join(' · ') : (e.prepasses || []).length ? 'Said no to a litter' : 'Turns, litters, pause';
  }
  if (e.status === 'placed') return sale ? `Took ${pupName(ctx, sale.dog_id)}` : 'Placed';
  const n = passesUsed(e, ctx.offers);
  return `${n} ${n === 1 ? 'pass' : 'passes'}`;
}
export function feeSub(ctx, e) {
  const online = e.fee_paid_online;
  if (e.status === 'applied') return online ? `${online.amount != null ? `${money(online.amount)} ` : ''}paid online` : 'Not requested';
  const how = feeOutcome(e), p = ctx.programs.get(e.waitlist_program_id);
  if (how === 'waived') return p && Number(p.fee_override) === 0 && p.fee_override !== null && p.fee_override !== '' ? `Waived (${p.name})` : 'Waived';
  if (how === 'paid') return `${money(e.fee_amount)} paid`;
  if (how === 'none' || e.fee_amount == null) return 'No fee';
  return e.status === 'approved' && e.fee_due_date ? `Due ${say(e.fee_due_date)}` : 'Not paid';
}
function talkSub(e) {
  const l = e.messages || [], last = l.at(-1), unread = unreadActivity(e).length;
  const on = last?.at ? say(last.at) : '';
  if (unread) return [`${unread} new`, on].filter(Boolean).join(' · ');
  return on ? `Email, text or copy · last ${on}` : 'Email, text or copy';
}
/** [{ href, icon, title, sub }]. `sale`: { sale, home } for a pup they bought or picked;
 *  `online`: their status page is live; `invoicing`: the edition has invoices. */
export function tilesFor(ctx, e, { sale = null, online = false, invoicing = false } = {}) {
  const t = [];
  const add = (href, icon, title, sub) => t.push({ href, icon, title, sub });
  const pageOnly = isFamilyPageOnly(e), still = stillToAnswer(ctx, e).length;
  if (!pageOnly) {
    add(applicationHref(e), 'file-text', 'Application', still ? `${still} still to answer` : e.applied_date ? `Applied ${dated(ctx, e.applied_date)}` : 'What they asked for');
    if (e.status !== 'applied') add(offersHref(e), 'list-ordered', 'Offers & passes', offersSub(ctx, e, sale?.sale));
    add(feeHref(e), 'badge-dollar-sign', 'Fee', feeSub(ctx, e));
  } else {
    const all = creditTotal(e);
    if (all > 0) add(feeHref(e), 'hand-coins', 'Credits', `${money(all)} received`);
  }
  if (sale) add(`sale.html?id=${enc(sale.sale.id)}`, 'tag', 'Sale', [pupName(ctx, sale.sale.dog_id), sale.home].filter(Boolean).join(' · '));
  add(actHref(e, unreadActivity(e).length ? 'history' : 'interact'), 'message-square-text', 'Communicate', talkSub(e));
  if (online) add(actHref(e, 'interact'), 'globe', pageOnly ? 'Family page' : 'Status page', 'What they see, and their link');
  if (invoicing && (sale || !['applied', 'declined'].includes(e.status))) add(actHref(e, 'history'), 'receipt', 'Invoices & receipts', sale ? `${pupName(ctx, sale.sale.dog_id)} · fee, deposit, payments` : 'The application fee');
  add(actHref(e, 'history'), 'history', 'History', 'Everything with them, newest first');
  return t;
}
/** Their other times on this list: [{ title, sub, href }]. */
export function otherTimes(ctx, e) {
  if (!e.contact_id) return [];
  return ctx.entries.filter((x) => x.id !== e.id && !x.is_archived && x.contact_id === e.contact_id)
    .sort((a, b) => String(b.applied_date || b.created_at || '').localeCompare(String(a.applied_date || a.created_at || '')))
    .map((x) => {
      const pup = x.placed_sale_id && ctx.sales.find((s) => s.id === x.placed_sale_id)?.dog_id;
      return { title: pup ? `Took ${pupName(ctx, pup)}` : descriptor(WAITLIST_ENTRY_STATUS, x.status).label, sub: x.applied_date ? `Applied ${dated(ctx, x.applied_date)}` : '', href: familyHref(x) };
    });
}

// --- Application --------------------------------------------------------------------------------
const reason = (r) => (r ? [r.label, r.text && `“${r.text}”`].filter(Boolean).join(': ') : '');
/** Litters they said no to ahead of their turn, by name, with why. */
export const saidNo = (ctx, e) => (e.prepasses || []).map((p) => {
  const l = p.litter_id && ctx.litters.find((x) => x.id === p.litter_id), pr = p.pairing_id && (ctx.pairings || []).find((x) => x.id === p.pairing_id);
  const what = l || pr ? litterName(ctx, l || pr) : p.pairing_id ? 'an upcoming pairing' : 'a litter';
  return [what, reason(p.reason)].filter(Boolean).join(' · ');
});
function readyText(ctx, e) {
  if (!e.ready_timing) return 'Not answered';
  const from = readyFromDate(e);
  return [descriptor(WAITLIST_READY_TIMING, e.ready_timing).label, from && ctx.today < from && `no turns until ${say(from)}`].filter(Boolean).join(' · ');
}
/** [[label, text]], blank ones left out. */
export function appFacts(ctx, e) {
  const list = (v) => (Array.isArray(v) ? v : [v]).filter(Boolean);
  const p = ctx.programs.get(e.waitlist_program_id);
  return [
    ['Applied', e.applied_date ? `${say(e.applied_date)}, ${e.applied_date.slice(0, 4)}` : ''],
    ['Heard about you', String(e.application?.heard_from || '').trim()],
    ['Wants', WANTS[e.pref_sex] || 'Either'],
    ['Breed', e.pref_breed && (several(ctx) || breedUnknown(ctx, e)) ? `${e.pref_breed}${breedUnknown(ctx, e) ? ' (matches no pup)' : ''}` : ''],
    ['Purpose', list(e.pref_purposes).map((x) => USE[x]).filter(Boolean).join(', ') || 'Not answered'],
    ['Colors', list(e.pref_colors).join(', ')],
    ['Ready', readyText(ctx, e)],
    ['Litters', isListenOnly(e) ? listeningLine(ctx, e) : 'Any'],
    ['Not this litter', saidNo(ctx, e).join(', ')],
    ['Program', p?.name || '']
  ].filter(([, v]) => v);
}
// Name, email and phone are at the top of their page; these have a place of their own here.
const ELSEWHERE = new Set(['phone', 'household', 'heard_from']);
// A built-in question reads about the family here, not to them (D53); your own stay as typed.
const ABOUT = { 'Tell us about your family': 'About the family', [POLICIES_READ_LOCK.label]: 'Read your policies' };
export const questionLabel = (q) => ABOUT[q.label] || q.label;
/** Their answers to the rest of the form: [[question, answer]]. */
export function otherAnswers(ctx, e) {
  const app = e.application || {};
  return entryQuestions(e, formQuestions(ctx.config)).filter((q) => !ELSEWHERE.has(q.id) && !['name', 'email'].includes(q.key || q.id))
    .map((q) => [questionLabel(q), answerText(q, app[q.id])]).filter(([, v]) => v.trim());
}
/** Questions their answers now ask and they haven't answered, while they're still waiting. */
export const stillToAnswer = (ctx, e) => (isOpen(e) ? unansweredShown(e, formQuestions(ctx.config)).map((q) => q.label) : []);
/** { title, sub } for the answers changed since they applied, or null. */
export function changesLine(e) {
  const log = e.pref_change_log || [];
  if (!log.length) return null;
  const last = log.at(-1).date, what = [...new Set(log.map((c) => (PREF_FIELD_LABEL[c.field] || c.field).toLowerCase()))];
  return { title: `Answers changed ${log.length} time${log.length > 1 ? 's' : ''} since they applied`, sub: [last && `Last ${say(last)}`, what.join(', ')].filter(Boolean).join(' · ') };
}
