// familyMerge.js — a family's details as changed by the breeder, and two applications that are
// one family, side by side (UI Redesign plan Phase 5, §5.10 batch B; the prototype's
// S.personedit, S.samefam and the card of S.dupes). Pure: pages/waitlist-details.js draws it, and
// assets/applicationMergeUI.js (the same merge elsewhere) shares placeText and mergeOutcome.
//   detailsDraft, detailsProblems, detailsSave   Their details
//   canArchive, canDelete                        what its foot offers
//   mergeTable, mergeQuestions, mergeAnswers     the pair, what to choose, and the merge's input
// What a merge writes is applicationDuplicates.js and waitlistActions.mergeApplications.
import { anchorDate, familyDetails, isFamilyPageOnly, prefValueText, FAMILY_DETAIL_KEYS } from './waitlistRules.js';
import { applicationConflicts, paidFeeCredit } from './applicationDuplicates.js';
import { answerText } from './waitlistForm.js';
import { normEmail, normPhone } from './contactSearch.js';

const clean = (v) => String(v ?? '').trim();
const LABEL = { name: 'Name', email: 'Email', phone: 'Phone', address: 'Address' };
// An application calls their address where they live.
const ANSWER = { name: 'name', email: 'email', phone: 'phone', address: 'location' };

// --- Their details ------------------------------------------------------------------------------
export const detailsDraft = (entry, contact) => familyDetails(entry, contact);
/** [[field, what's wrong]]. */
export function detailsProblems(form) {
  const out = [];
  if (!clean(form.name)) out.push(['name', 'Add their name']);
  if (clean(form.email) && !/^[^\s@<>"]+@[^\s@<>"]+\.[^\s@<>"]+$/.test(clean(form.email))) out.push(['email', 'Check this email']);
  return out;
}
/** What waitlistActions.saveEntryEdits takes: `details` for the contact a family is linked to,
 *  or `changes` to the application itself while it has none. Null when nothing changed. */
export function detailsSave(entry, contact, form) {
  const was = familyDetails(entry, contact);
  const changed = FAMILY_DETAIL_KEYS.filter((k) => clean(form[k]) !== was[k]);
  if (!changed.length) return null;
  if (contact) return { changes: {}, details: Object.fromEntries(changed.map((k) => [k, clean(form[k])])) };
  return { changes: { application: { ...(entry.application || {}), ...Object.fromEntries(changed.map((k) => [ANSWER[k], clean(form[k])])) } }, details: null };
}
/** A family still in line leaves the list first, so their turn and place are settled there. */
export const canArchive = (e) => !['approved', 'active'].includes(e.status);
export const canDelete = (e) => !isFamilyPageOnly(e);

// --- one family, two applications ---------------------------------------------------------------
/** Where an application stands, in words. */
export function placeText(e, fmtDate) {
  if (e.status === 'active') return `on the list since ${fmtDate(anchorDate(e))}`;
  if (e.status === 'approved') return `approved ${fmtDate(e.approved_date)}, fee not received yet`;
  return `applied ${fmtDate(e.applied_date)}, not reviewed yet`;
}
/** What merging does: [{ who, text }], `who` the name a line opens with, or ''. */
export function mergeOutcome(keep, drop, { offers = [], name, fmtDate, fmtMoney }) {
  const n = offers.filter((o) => o.entry_id === drop.id && !o.is_archived).length, fee = paidFeeCredit(drop);
  const keepPaid = Boolean((keep.fee_received_date && keep.fee_payment_method !== 'Waived') || keep.fee_paid_online?.date);
  return [
    { who: name(keep), text: ` keeps their own place: ${placeText(keep, fmtDate)}.` },
    { who: name(drop), text: `’s application (applied ${fmtDate(drop.applied_date)}) is deleted. This can’t be undone.` },
    n && { who: '', text: `Its ${n === 1 ? 'offer moves' : `${n} offers move`} to the one you keep.` },
    drop.status_token && { who: '', text: `The status-page link sent for the one you delete stops working.${keep.status_token ? ' They use the kept one’s link.' : ''}` },
    fee && { who: '', text: `The ${fmtMoney(fee.amount)} they paid on it becomes a credit on the one you keep${keepPaid
      ? '. They paid the fee twice: the credit counts toward their deposit and what they owe. If you’d rather refund it, remove the credit after you refund.'
      : ', toward their application fee and what they owe.'}` }
  ].filter(Boolean);
}

const sameDetail = (k, a, b) => (k === 'email' ? normEmail(a) === normEmail(b) : k === 'phone' ? (normPhone(a) || a) === (normPhone(b) || b) : a.toLowerCase() === b.toLowerCase());
/** The pair side by side: [[label, a, b]], rows blank on both left out. */
export function mergeTable(a, b, { contactsById, wants, purpose, fmtDate }) {
  const da = familyDetails(a, contactsById.get(a.contact_id)), db = familyDetails(b, contactsById.get(b.contact_id));
  const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
  return [
    ...['email', 'phone', 'address'].map((k) => [LABEL[k], da[k], db[k]]),
    ['Wants', wants(a), wants(b)],
    ['Purpose', purpose(a), purpose(b)],
    ['Place', cap(placeText(a, fmtDate)), cap(placeText(b, fmtDate))]
  ].filter(([, x, y]) => x || y);
}
/** What they disagree on, for the breeder to choose: [{ key, label, a, b }]. Who they are is
 *  asked once, whether it's on a contact card, the application or both. `contactConflicts` are
 *  recordMerge's for the two cards (a, b), given only when those are merged too. */
export function mergeQuestions(a, b, { contactsById, questions = new Map(), contactConflicts = [], kennelName = (id) => id, labelOf = (q) => q.label }) {
  const da = familyDetails(a, contactsById.get(a.contact_id)), db = familyDetails(b, contactsById.get(b.contact_id));
  const who = FAMILY_DETAIL_KEYS.filter((k) => da[k] && db[k] && !sameDetail(k, da[k], db[k])).map((k) => ({ key: `detail.${k}`, label: LABEL[k], a: da[k], b: db[k] }));
  const mine = new Set(Object.values(ANSWER));
  const show = (c, v) => (c.answer ? answerText(questions.get(c.answer) || { type: 'short_text' }, v) : prefValueText(c.key, v)) || '—';
  const app = applicationConflicts(a, b, { labelOf: (id) => (questions.has(id) ? labelOf(questions.get(id)) : id) })
    .filter((c) => !mine.has(c.answer)).map((c) => ({ key: c.key, label: c.label, a: show(c, c.keep), b: show(c, c.drop) }));
  const card = contactConflicts.filter((c) => !FAMILY_DETAIL_KEYS.includes(c.key))
    .map((c) => ({ key: `contact.${c.key}`, label: c.label, a: String(c.ref === 'kennel' ? kennelName(c.keep) : c.keep), b: String(c.ref === 'kennel' ? kennelName(c.drop) : c.drop) }));
  return [...who, ...app, ...card];
}
/** mergeApplications' options from the choices: `keep` is the side kept ('a' or 'b'), `picks`
 *  { question key: side }; a question not answered goes with the side kept. */
export function mergeAnswers(a, b, { contactsById, keep, picks = {}, questions }) {
  const side = (key) => picks[key] || keep, word = (key) => (side(key) === keep ? 'keep' : 'drop');
  const choices = {}, contactChoices = {}, details = {};
  for (const { key } of questions) {
    if (key.startsWith('detail.')) {
      const k = key.slice(7);
      choices[`application.${ANSWER[k]}`] = word(key);
      contactChoices[k] = word(key);
    } else if (key.startsWith('contact.')) contactChoices[key.slice(8)] = word(key);
    else choices[key] = word(key);
  }
  const by = { a: familyDetails(a, contactsById.get(a.contact_id)), b: familyDetails(b, contactsById.get(b.contact_id)) };
  for (const k of FAMILY_DETAIL_KEYS) {
    const v = by[side(`detail.${k}`)][k] || by.a[k] || by.b[k];
    if (v) details[k] = v;
  }
  return { choices, contactChoices, details };
}
