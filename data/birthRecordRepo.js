// birthRecordRepo.js — all Dexie access for `birth_records`, one per pup born (Line
// Management plan §3.4, D5; rules in data/birthRecords.js). Every write lets the litter's
// puppies_born_* counts follow its records (litterRepo.settleCounts), so older builds, reports
// and the tidy-up keep reading them; numbers she typed stay until that many pups are added. A live pup
// becomes a Dog with makeDog; a stillborn pup never does.
import { db } from './db.js';
import { makeRepo, notFound } from './repoBase.js';
import { BIRTH_RECORD_REFERENCES } from './referenceRegistry.js';
import { cleanBirthRecord, birthRecordProblem, nextBirthOrder, sortBirthRecords, dogFromBirthRecord } from './birthRecords.js';
import { litterRepo } from './litterRepo.js';
import { dogRepo } from './dogRepo.js';

const base = makeRepo('birth_records', BIRTH_RECORD_REFERENCES);

const forLitter = (litterId, { includeArchived = true } = {}) => db.birth_records.where('litter_id').equals(litterId).toArray()
  .then((rows) => (includeArchived ? rows : rows.filter((r) => !r.is_archived)));

async function check(row, exceptId = null) {
  const problem = birthRecordProblem(row);
  if (problem) throw new Error(problem);
  if (!(await db.litters.get(row.litter_id))) throw new Error('That litter isn\'t on this device.');
  if (row.dog_id) {
    const other = (await db.birth_records.where('dog_id').equals(row.dog_id).toArray()).find((r) => r.id !== exceptId && !r.is_archived);
    if (other) throw new Error('That dog already has a birth record.');
  }
}

export const birthRecordRepo = {
  ...base,

  // A new pup is numbered after the last unless it says its place.
  async create(data) {
    const row = cleanBirthRecord(data);
    const before = await forLitter(row.litter_id);
    if (row.birth_order == null) row.birth_order = nextBirthOrder(before);
    await check(row);
    const made = await base.create(row);
    await litterRepo.settleCounts(made.litter_id, { before });
    return made;
  },

  async update(id, changes) {
    const existing = await db.birth_records.get(id);
    if (!existing) throw notFound('birth_records');
    const next = cleanBirthRecord({ ...existing, ...changes });
    await check(next, id);
    const before = await forLitter(next.litter_id);
    const moved = existing.litter_id !== next.litter_id ? await forLitter(existing.litter_id) : null;
    const saved = await base.update(id, next);
    await litterRepo.settleCounts(saved.litter_id, { before });
    if (moved) await litterRepo.settleCounts(existing.litter_id, { before: moved });
    return saved;
  },

  // archive / unarchive go through update, so the counts follow.
  archive(id) { return this.update(id, { is_archived: true }); },
  unarchive(id) { return this.update(id, { is_archived: false }); },

  async hardDelete(id) {
    const existing = await db.birth_records.get(id);
    const before = existing ? await forLitter(existing.litter_id) : [];
    await base.hardDelete(id);
    if (existing) await litterRepo.settleCounts(existing.litter_id, { before });
  },

  // A litter's records in birth order (archived left out unless asked).
  async forLitter(litterId, { includeArchived = false } = {}) {
    return sortBirthRecords(await forLitter(litterId, { includeArchived }));
  },

  // The record a dog was born as, or undefined.
  async forDog(dogId) {
    return (await db.birth_records.where('dog_id').equals(dogId).toArray()).find((r) => !r.is_archived);
  },

  // A live pup becomes a Dog (D5): made from the litter with the pup's sex and color, then
  // linked. `fields` are hers (call name, …). → { record, dog }
  async makeDog(id, fields = {}) {
    const record = await db.birth_records.get(id);
    if (!record) throw notFound('birth_records');
    const litter = await db.litters.get(record.litter_id);
    const dam = litter?.dam_id ? await db.dogs.get(litter.dam_id) : null;
    const dog = await dogRepo.create(dogFromBirthRecord(record, litter, dam, fields));
    return { record: await this.update(id, { dog_id: dog.id }), dog };
  }
};
