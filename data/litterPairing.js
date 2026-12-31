// litterPairing.js — the litter leads its pairing (UI Redesign plan §5.7 item 22; End-State
// guide §5.3/§5.4 as NEXT.md "Guide changes waiting" rewrites them). Once a pairing has its
// litter, the pairing is shown only as the litter, so what she changes on the litter is
// carried to the pairing on every save, and the one thing the pairing still owns (when she
// bred) is carried the other way:
//   - pairingChangesFor(litter, pairing): what a litter save writes to the pairing named by its
//     pairing_id: its parents; its status (Expected keeps Planned, Bred or an ending, else makes Confirmed pregnant;
//     any later stage is Whelped); an expected litter's due date (its whelp_date) as the
//     pairing's due date; an actual pairing type once it's past planned. Only what differs.
//   - litterChangesFor(before, after, litter): what a pairing save writes to its expected
//     litter: a changed first breeding date moves the due date 63 days on, unless she set the
//     due date herself (it isn't 63 days from the old breeding date).
//   - endsAllowed(litter): a pairing with its litter can only end (Not pregnant, Failed,
//     Cancelled) while the litter is expected.
// Pure; litterRepo and pairingRepo apply them (no screen decides this).
import { addDaysToYMD } from './dateUtils.js';

// A form's dam or sire while a new one is typed in (data/newParent.js). Never saved.
export const NEW_PARENT = '__add';
/** Two parents that are one dog; two new ones are two. */
export const sameParent = (a, b) => Boolean(a) && a === b && a !== NEW_PARENT;
export const DUE_DAYS = 63;
export const ENDING_STATUSES = ['not_pregnant', 'failed', 'cancelled'];
const blank = (v) => v == null || v === '';

/** The pairing status a litter's stage means. */
export function pairingStatusFor(litterStatus, current) {
  if (!litterStatus) return current;
  // Bred stays Bred until she confirms; a Planned pairing whose litter is set up ahead (a
  // foster arrangement) stays Planned; an ended pairing stays ended while its litter is still
  // expected (Today's nudge offers to archive the litter).
  if (litterStatus === 'expected') return ['planned', 'bred', ...ENDING_STATUSES].includes(current) ? current : 'confirmed_pregnant';
  return 'whelped';
}

/** What a saved litter changes on its pairing: {} when nothing (or no pairing). */
export function pairingChangesFor(litter, pairing) {
  if (!litter || !pairing || litter.pairing_id !== pairing.id) return {};
  const want = {};
  if (!blank(litter.sire_id)) want.sire_id = litter.sire_id;
  if (!blank(litter.dam_id)) want.dam_id = litter.dam_id;
  const status = pairingStatusFor(litter.status, pairing.status);
  if (status) want.status = status;
  if (status && status !== 'planned' && pairing.pairing_type !== 'actual') want.pairing_type = 'actual';
  if (litter.status === 'expected' && !blank(litter.whelp_date)) want.expected_due_date = litter.whelp_date;
  const out = {};
  for (const [k, v] of Object.entries(want)) if ((pairing[k] ?? '') !== (v ?? '')) out[k] = v;
  return out;
}

// The first breeding, which the due date counts from.
const firstOn = (p) => p.planned_date || p.last_observed_date || '';

/** What a saved pairing changes on its expected litter: {} when nothing. */
export function litterChangesFor(before, after, litter) {
  if (!before || !after || !litter || litter.status !== 'expected' || litter.pairing_id !== after.id) return {};
  const was = firstOn(before), now = firstOn(after);
  if (was === now || !now) return {};
  const due = addDaysToYMD(now, DUE_DAYS);
  // With no breeding date before, a due date the two share was never counted from one.
  const followed = blank(litter.whelp_date) || (was && litter.whelp_date === addDaysToYMD(was, DUE_DAYS));
  return followed && litter.whelp_date !== due ? { whelp_date: due } : {};
}

/** The statuses a pairing with this litter may move to: every one while it's expected; after that not the endings. */
export function endsAllowed(litter) {
  return !litter || litter.status === 'expected';
}
