// familyFee.js — Fee on a waitlist family's page, its words and rules (UI Redesign plan Phase 5,
// §5.10 batch B, piece 1; §5.7 item 38; the prototype's PSEC.fee, S.feeedit and S.feecredit).
// Pure: assets/familyFeeScreen.js draws it and saves. `ctx` is waitlistTab.js's.
//   feeCard                        the card at the top
//   receiveDraft, creditOnFee      marking it received
//   canEditFee, feeDraft, feeProblems, feeSave, placeLine    Edit fee
//   creditRows, usedLine, creditDraft, creditProblems, creditSave    their credits
// What's left of a credit is worked out (receivedCredits.allocateCredits), never typed.
import { feeOutcome, feeForEntry, canUndoFeeReceived, isMovedByBreeder, overallPositions, readyFromDate } from './waitlistRules.js';
import { creditsOf, newCredit, allocateCredits, feeCharge, CREDIT_USE_VALUES } from './receivedCredits.js';
import { CREDIT_USES } from './vocab.js';
import { say, day, money, pupName } from './waitlistTab.js';

const num = (v) => Number(v) || 0;
const dated = (ctx, ymd) => (ymd ? `${say(ymd)}${ymd.slice(0, 4) === ctx.today.slice(0, 4) ? '' : `, ${ymd.slice(0, 4)}`}` : '');
const list = (...parts) => parts.filter(Boolean).join(' · ');
/** What happens to the fee if they buy: [value, label] (vocab.FEE_CREDIT_POLICY). */
export const KEEP = [['credited_to_purchase', 'Counts toward the price'], ['non_refundable', 'Not refundable'], ['refundable', 'Refundable']];
/** What a credit pays toward: [value, label], in the order it's used. */
export const USES = [['fee', 'Application fee'], ['deposit', 'Deposit'], ['price', 'Rest of the price'], ['extras', 'Add-ons and transport']];

/** Approved, with a fee still to come in. */
export const isDue = (e) => e.status === 'approved' && !e.is_archived && !e.fee_received_date;
export const owesFee = (e) => num(e.fee_amount) > 0;
export const canUndo = (ctx, e) => canUndoFeeReceived(e, ctx.offers, ctx.today, ctx.sales);
/** The fee they'd owe again if joining with no fee is undone, or null. */
export const feeAgain = (ctx, e) => (owesFee(e) ? num(e.fee_amount) : feeForEntry(ctx.config, ctx.programs.get(e.waitlist_program_id)) || null);
/** Paid by the link made for this fee, it's marked received by itself (waitlistFeeLinks.checkFeePayments). */
export const paysOnline = (ctx, e) => isDue(e) && Boolean(ctx.config.online && ctx.kennel.waitlist_fee_account_id)
  && (ctx.config.fee_links || []).some((l) => l?.ref && l.account_id === ctx.kennel.waitlist_fee_account_id && Number(l.amount) === Number(e.fee_amount));

/** { amount, pill: [text, tone], lines }. `pupId`: the pup they bought or picked. */
export function feeCard(ctx, e, { pupId = null } = {}) {
  const how = feeOutcome(e), p = ctx.programs.get(e.waitlist_program_id), online = e.fee_paid_online;
  const closed = !['applied', 'approved', 'active', 'placed'].includes(e.status);
  const since = e.fee_received_date && (e.status === 'active' ? `On the list since ${dated(ctx, e.fee_received_date)}` : `Joined ${dated(ctx, e.fee_received_date)}`);
  const kept = e.fee_credit_policy === 'credited_to_purchase' ? (pupId ? `Credited toward ${pupName(ctx, pupId)}` : 'Credited toward purchase price')
    : e.fee_credit_policy === 'refundable' ? 'Refundable' : e.fee_credit_policy === 'non_refundable' ? 'Not credited toward purchase price' : '';
  if (how === 'waived') return { amount: money(0), pill: [p ? `Waived (${p.name})` : 'Waived', 'violet'], lines: [since] };
  if (how === 'none') return { amount: money(0), pill: ['No fee', 'gray'], lines: [since] };
  if (how === 'paid') {
    return { amount: money(e.fee_amount), pill: ['Paid', 'green'], lines: [
      list(`Received ${dated(ctx, e.fee_received_date)}`, e.fee_payment_method, e.fee_payment_reference),
      e.fee_processing_amount != null ? `Paid online${e.fee_paid_amount != null ? `: ${money(e.fee_paid_amount)}` : ''}. The payment service kept ${money(e.fee_processing_amount)}.` : '',
      num(e.fee_credit_amount) > 0 ? `${money(Math.min(num(e.fee_credit_amount), num(e.fee_amount)))} of it came from their credit` : '',
      kept
    ].filter(Boolean) };
  }
  // Nothing received.
  if (online) {
    return { amount: money(online.amount ?? e.fee_amount ?? feeAgain(ctx, e)), pill: ['Paid online', 'green'], lines: [
      `Paid online ${dated(ctx, online.date)}${online.fee != null ? `. The payment service kept ${money(online.fee)}.` : ''}`,
      e.status === 'applied' ? 'Approving puts them on the list from that day' : 'They aren’t on the list: refund it if it’s owed'] };
  }
  if (e.status === 'applied') {
    const fee = feeForEntry(ctx.config, p);
    return fee ? { amount: money(fee), pill: ['Not requested', 'gray'], lines: ['Requested on approval'] }
      : { amount: money(0), pill: fee === 0 && p ? [`Waived (${p.name})`, 'violet'] : ['No fee', 'gray'], lines: ['Position assigned on approval'] };
  }
  if (!owesFee(e)) return { amount: money(0), pill: ['No fee', 'gray'], lines: isDue(e) ? [`Approved ${dated(ctx, e.approved_date)}`] : [] };
  if (closed) return { amount: money(e.fee_amount), pill: ['Not paid', 'gray'], lines: [] };
  const late = e.fee_due_date && e.fee_due_date < ctx.today;
  return { amount: money(e.fee_amount), pill: [e.fee_due_date ? `${late ? 'Was due' : 'Due'} ${day(e.fee_due_date)}` : 'Not paid', late ? 'red' : 'amber'],
    lines: [`${e.approved_date ? `Requested ${dated(ctx, e.approved_date)}. ` : ''}Position begins on receipt.`, kept].filter(Boolean) };
}

// --- marking it received ------------------------------------------------------------------------
/** The part of a fee their credits pay, for the amount typed. */
export const creditOnFee = (e, amount = e.fee_amount) => allocateCredits(creditsOf(e), feeCharge({ ...e, fee_amount: amount, fee_received_date: null })).byKey.fee || 0;
/** A fee their credit covers came in the day the credit did. */
export function receiveDraft(ctx, e) {
  const covered = owesFee(e) && creditOnFee(e) >= num(e.fee_amount);
  return { how: '', amount: owesFee(e) ? String(e.fee_amount) : '', date: (covered && creditsOf(e)[0]?.date) || ctx.today, ref: '' };
}
export const receiveProblems = (f) => [
  !(num(f.amount) > 0) && ['amount', 'Add the amount'],
  !f.date && ['date', 'Add the date']
].filter(Boolean);

// --- Edit fee -----------------------------------------------------------------------------------
/** Before approval the fee isn't set yet; a closed application with nothing received has none to fix. */
export const canEditFee = (e) => isDue(e) || Boolean(e.fee_received_date);
/** Which boxes Edit fee has. A waived fee has only the day they joined. */
export const feeFields = (e) => ({ fee: feeOutcome(e) !== 'waived', due: !e.fee_received_date, got: Boolean(e.fee_received_date) });
export const feeDraft = (e) => ({
  amount: e.fee_amount == null ? '' : String(e.fee_amount), due: e.fee_due_date || '', on: e.fee_received_date || '',
  how: e.fee_payment_method || '', ref: e.fee_payment_reference || '', keep: e.fee_credit_policy || ''
});
export function feeProblems(e, f) {
  const has = feeFields(e), typed = String(f.amount).trim();
  return [
    has.fee && (typed ? !(Number(typed) >= 0) : owesFee(e)) && ['amount', 'Add the amount, or 0 for no fee'],
    has.got && !f.on && ['on', 'Add the date']
  ].filter(Boolean);
}
/** The fields that changed, or null. */
export function feeSave(e, f) {
  const has = feeFields(e), was = feeDraft(e), out = {};
  const put = (k, field, v = f[k] || null) => { if (String(f[k]).trim() !== String(was[k])) out[field] = v; };
  if (has.fee) {
    const typed = String(f.amount).trim();
    // No fee is a blank amount everywhere (waitlistRules.feeForEntry).
    if (typed !== was.amount) out.fee_amount = num(typed) > 0 ? Number(typed) : null;
    put('keep', 'fee_credit_policy');
  }
  if (has.due) put('due', 'fee_due_date');
  if (has.got) {
    put('on', 'fee_received_date');
    if (has.fee) { put('how', 'fee_payment_method', f.how); put('ref', 'fee_payment_reference', f.ref.trim()); }
  }
  return Object.keys(out).length ? out : null;
}
const placeWith = (ctx, e, on) => overallPositions(ctx.entries.map((x) => (x.id === e.id ? { ...e, fee_received_date: on } : x)), ctx.kennel.id, ctx.programs, { sales: ctx.sales, dogs: ctx.dogs }).get(e.id);
/** What the date typed does to a family on the list: their place, and when turns can start. */
export function placeLine(ctx, e, on) {
  if (e.status !== 'active' || e.is_archived || !on) return '';
  const now = placeWith(ctx, e, e.fee_received_date), then = placeWith(ctx, e, on);
  const place = isMovedByBreeder(e) ? 'You moved them, so their place stays.' : now === then ? 'This date is their place in line.' : `Saving moves them from #${now} to #${then}.`;
  const from = readyFromDate({ ...e, fee_received_date: on });
  return `${place}${from && from !== readyFromDate(e) && from > ctx.today ? ` No turns until ${dated(ctx, from)}.` : ''}`;
}

// --- credits ------------------------------------------------------------------------------------
/** [{ id, title, sub }], oldest first. `alloc`: incomeView.getEntryCredit's credit. */
export function creditRows(ctx, e, alloc) {
  return creditsOf(e).map((c) => {
    const used = alloc?.perCredit?.[c.id] || 0;
    const uses = c.applies_to.length === CREDIT_USES.length ? '' : `for ${USES.filter(([v]) => c.applies_to.includes(v)).map(([, l]) => l.toLowerCase()).join(', ')}`;
    return { id: c.id, title: `${money(c.amount)} credit`, sub: list(c.date && `Received ${dated(ctx, c.date)}`, c.method, c.note, uses, used > 0 && (used >= c.amount ? 'all used' : `${money(used)} used`)) };
  });
}
/** What their credits have paid so far, by what it went to. */
export function usedLine(alloc) {
  const use = { fee: 'fee', deposit: 'deposit', balance: 'price' };
  const by = USES.map(([v, l]) => [l.toLowerCase(), Object.entries(alloc?.byKey || {}).filter(([k]) => (use[k] || 'extras') === v).reduce((t, [, n]) => t + n, 0)]).filter(([, n]) => n > 0);
  return by.length ? `Used so far: ${by.map(([l, n]) => `${money(n)} on ${l}`).join(', ')}.` : '';
}
export const creditOf = (e, id) => creditsOf(e).find((c) => c.id === id) || null;
export const creditDraft = (ctx, c) => (c ? { amount: String(c.amount), date: c.date || '', how: c.method || '', note: c.note || '', uses: [...c.applies_to] }
  : { amount: '', date: ctx.today, how: '', note: '', uses: [...CREDIT_USE_VALUES] });
export const creditProblems = (f) => [
  !(num(f.amount) > 0) && ['amount', 'Add the amount'],
  !f.date && ['date', 'Add the date'],
  !f.uses.length && ['uses', 'Pick what it can pay toward']
].filter(Boolean);
/** The credit to save. One carried from a lost pup keeps the sale it came from. */
export function creditSave(c, f) {
  const made = newCredit({ amount: f.amount, date: f.date, method: f.how, note: f.note.trim(), applies_to: f.uses });
  return c ? { ...made, id: c.id, ...(c.from_sale_id ? { from_sale_id: c.from_sale_id } : {}) } : made;
}
