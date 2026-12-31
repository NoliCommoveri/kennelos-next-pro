// litterRepo.js — all Dexie access for the Litter table. A litter's own sire_id/
// dam_id are AUTHORITATIVE for the litter (Data Model §5.4); pairing_id is the
// canonical, nullable link to the pairing that produced it. The puppy roster is
// NOT stored here — it's derived (`Dog WHERE litter_id = this.id`).
import { db } from './db.js';
import { makeRepo, requireFields, notFound } from './repoBase.js';
import { LITTER_REFERENCES } from './referenceRegistry.js';
import { assertOwnKennel } from './kennelScope.js';
import { FOSTER_DIRECTION, FOSTER_COMP_MODEL, LITTER_DELIVERY_TYPE, LITTER_CSECTION_REASON, DAM_COMPLICATION } from './vocab.js';
import { enforceLitterCap } from './editionConfig.js';
import { pairingRepo } from './pairingRepo.js';

const base = makeRepo('litters', LITTER_REFERENCES);

// Required to save (Stage 3 Brief §3). Everything else is warn-only in the UI:
// sex mismatch, sync-and-warn against a linked pairing's parents, future whelp
// date past a whelped+ status, and born_alive+born_deceased > born_total.
const REQUIRED_FIELDS = {
  dam_id: 'Choose the dam.',
  sire_id: 'Choose the sire.',
  status: 'Status is required.'
};

const FOSTER_DIRECTIONS = FOSTER_DIRECTION.map((d) => d.value);
const FOSTER_COMP_MODELS = FOSTER_COMP_MODEL.map((m) => m.value);
const DELIVERY_TYPES = LITTER_DELIVERY_TYPE.map((d) => d.value);
const CSECTION_REASONS = LITTER_CSECTION_REASON.map((r) => r.value);
const DAM_COMPLICATIONS = DAM_COMPLICATION.map((c) => c.value);

function validateLitter(candidate) {
  requireFields(candidate, REQUIRED_FIELDS);
  // Foster (guide §4, version(2)): the only two hard foster rules. A set
  // foster_direction must be a known value, and a share % (documentation for the
  // owner/caretaker income split — the real payout is a `foster_split` Expense)
  // must be a sane 0–100. Everything else foster stays warn-only in the UI, in
  // keeping with the litter's deliberately loose validation below.
  if (candidate.foster_direction != null && candidate.foster_direction !== ''
      && !FOSTER_DIRECTIONS.includes(candidate.foster_direction)) {
    throw new Error('Choose which way the foster goes from the list.');
  }
  if (candidate.foster_comp_model != null && candidate.foster_comp_model !== ''
      && !FOSTER_COMP_MODELS.includes(candidate.foster_comp_model)) {
    throw new Error('Choose how the foster is paid from the list.');
  }
  if (candidate.delivery_type != null && candidate.delivery_type !== '' && !DELIVERY_TYPES.includes(candidate.delivery_type)) {
    throw new Error('Choose the kind of delivery from the list.');
  }
  // How the birth went (Line Management plan §3.4): a C-section's reason, and the dam's
  // complications, each from its list. The reason is kept if the delivery type changes
  // (she may correct the type back); screens ask it only for a C-section.
  if (candidate.csection_reason != null && candidate.csection_reason !== '' && !CSECTION_REASONS.includes(candidate.csection_reason)) {
    throw new Error('Choose the C-section reason from the list.');
  }
  if (candidate.dam_complications != null) {
    if (!Array.isArray(candidate.dam_complications)) throw new Error('Choose the dam’s complications from the list.');
    const bad = candidate.dam_complications.find((c) => !DAM_COMPLICATIONS.includes(c));
    if (bad != null) throw new Error('Choose the dam’s complications from the list.');
  }
  if (candidate.foster_our_share_pct != null && candidate.foster_our_share_pct !== '') {
    const p = Number(candidate.foster_our_share_pct);
    if (!Number.isFinite(p) || p < 0 || p > 100) {
      throw new Error('The foster share must be a number between 0 and 100.');
    }
  }
  if (candidate.foster_flat_fee_per_pup != null && candidate.foster_flat_fee_per_pup !== '') {
    const f = Number(candidate.foster_flat_fee_per_pup);
    if (!Number.isFinite(f) || f < 0) {
      throw new Error('The foster fee per pup must be 0 or more.');
    }
  }
  // No hard blocks beyond required fields — the pairing sync check and count
  // checks are deliberately warn-only so messy historical/imported litters stay
  // enterable (Stage 3 Brief §3). Status is not a locked state machine.
}

// What a litter save writes to its pairing (only what differs; nothing for none). FROM_LITTER
// tells pairingRepo not to carry the breeding date back (it's an option, not a field).
// The rules a save needs load with the first one that does, and are kept: a save inside a
// transaction can't wait for a file (readyForTransaction loads them first).
let pairingRules = null, countRules = null;
const FROM_LITTER = Object.freeze({ fromLitter: true });
async function carryToPairing(litter) {
  if (!litter.pairing_id) return;
  const pairing = await db.pairings.get(litter.pairing_id);
  pairingRules ||= await import('./litterPairing.js');
  const { pairingChangesFor } = pairingRules;
  const changes = pairingChangesFor(litter, pairing);
  if (Object.keys(changes).length) await pairingRepo.update(pairing.id, changes, FROM_LITTER);
}

export const litterRepo = {
  ...base,

  /** Before saving a litter inside a db.transaction. */
  async readyForTransaction() {
    pairingRules ||= await import('./litterPairing.js');
    countRules ||= await import('./pupCounts.js');
  },

  async create(data) {
    validateLitter(data);
    // Kennel scope (Multi-Kennel Scope Spec §4.3).
    await assertOwnKennel(data.kennel_id);
    // Edition cap hook (§3/§4 of the cap spec). Default (Pro/shared) is a no-op;
    // Lite throws CapExceededError here when creating a litter at the cap.
    await enforceLitterCap({ candidate: data });
    const saved = await base.create(data);
    await carryToPairing(saved);
    return saved;
  },

  async update(id, changes) {
    const existing = await db.litters.get(id);
    if (!existing) throw notFound('litters');
    validateLitter({ ...existing, ...changes });
    const saved = await base.update(id, changes);
    if (!saved.is_archived) await carryToPairing(saved);
    return saved;
  },

  // Its puppies_born_* counts after a change to its pups: hers stay until that many are added,
  // or `done` (she tapped Done adding), then they follow the pups (data/pupCounts.js).
  // `before`: its birth records before the change.
  async settleCounts(id, { before = null, done = false } = {}) {
    const litter = await db.litters.get(id);
    if (!litter) return;
    const [births, dogs] = await Promise.all([
      db.birth_records.where('litter_id').equals(id).toArray(),
      db.dogs.where('litter_id').equals(id).toArray()
    ]);
    countRules ||= await import('./pupCounts.js');
    const { countsToWrite } = countRules;
    const changes = countsToWrite(litter, { births, dogs, before, done });
    if (changes) await this.update(id, changes);
  },

  // The litter produced by a pairing (Data Model §5.3: derived, never stored on
  // Pairing). Returns the first match or null — the workflow creates one litter
  // per pairing, but the query tolerates more.
  async getForPairing(pairingId) {
    const rows = await db.litters.where('pairing_id').equals(pairingId).toArray();
    return rows[0] || null;
  },

  getAllForPairing(pairingId) {
    return db.litters.where('pairing_id').equals(pairingId).toArray();
  }
};

export { ReferenceBlockedError } from './repoBase.js';
