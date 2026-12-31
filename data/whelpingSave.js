// whelpingSave.js — what the whelping screens write (Tester Findings plan §1d, B4; the screens
// are assets/litterWhelpingView.js, the rules data/whelping.js). Each call saves the birth record
// (Pro), the dog, its birth weight and abnormality events, and the litter's counts together or
// not at all:
//   - savePup: a new pup (no `pup`), or one with every answer as it stands; only what changed is
//     written, so it can run on each letter she types. Marking a pup Stillborn takes its dog off
//     and keeps the birth record; alive again makes the dog again;
//   - removePup: tapped by mistake;
//   - finishWhelping: the litter and its pairing Whelped, the pups' birth date the litter's, its
//     counts from the pups;
//   - startWhelping: the Expected litter (and its pairing) from Add breeding's Start.
import { db, dataTables } from './db.js';
import { litterRepo } from './litterRepo.js';
import { pairingRepo } from './pairingRepo.js';
import { dogRepo } from './dogRepo.js';
import { eventRepo } from './eventRepo.js';
import { birthRecordRepo } from './birthRecordRepo.js';
import { editionFlags } from './editionConfig.js';
import { addDaysToYMD } from './dateUtils.js';
import { baseFromLitter } from './puppyDefaults.js';
import { birthMode, clock, pupName } from './litterPups.js';
import { weightDetails } from './litterCheckin.js';
import { countFields } from './pupCounts.js';
import { READY_DAYS } from './litterHub.js';
import { DUE_DAYS } from './litterPairing.js';
import { priceFields } from './addBreeding.js';
import { whelpPups, bredKnown, startRecords } from './whelping.js';

const FROM_LITTER = { fromLitter: true };
const BIRTH_WEIGHT = 'Birth weight';
const same = (a, b) => JSON.stringify(a ?? '') === JSON.stringify(b ?? '');
const changed = (row, want) => Object.fromEntries(Object.entries(want).filter(([k, v]) => !same(row[k], v)));

async function together(work) {
  await litterRepo.readyForTransaction();
  return db.transaction('rw', dataTables(), work);
}
async function read(litterId) {
  const litter = await litterRepo.getById(litterId);
  if (!litter) throw new Error('This litter is no longer here. It may have been deleted in another tab or on another device.');
  const [births, dogs] = await Promise.all([editionFlags.lineManagement ? birthRecordRepo.forLitter(litterId) : [], dogRepo.getByLitter(litterId)]);
  const pups = dogs.filter((d) => !d.pedigree_only);
  return { litter, births, dogs: pups, records: birthMode({ lineManagement: editionFlags.lineManagement, births, pups }) === 'records' };
}
const birthEvents = async (dogId) => (await eventRepo.getForSubject('dog', dogId, { includeArchived: true }))
  .filter((e) => (e.event_type === 'weight_check' && e.title === BIRTH_WEIGHT) || e.event_type === 'abnormalities');

// Its weight at birth and each abnormality, as events on the dog, as Births adds them.
async function syncEvents(dogId, a) {
  const have = await birthEvents(dogId), weights = have.filter((e) => e.event_type === 'weight_check');
  const on = { subject_type: 'dog', subject_id: dogId };
  if (!a.wt) for (const e of weights) await eventRepo.hardDelete(e.id);
  else if (!weights.length) await eventRepo.create({ ...on, event_type: 'weight_check', event_date: a.day, title: BIRTH_WEIGHT, details: weightDetails(a.wt) });
  else {
    const c = changed(weights[0], { event_date: a.day, details: weightDetails(a.wt) });
    if (Object.keys(c).length) await eventRepo.update(weights[0].id, c);
  }
  const found = have.filter((e) => e.event_type === 'abnormalities');
  for (const e of found) {
    if (!a.abn.includes(e.details?.type)) await eventRepo.hardDelete(e.id);
    else if (e.event_date !== a.day) await eventRepo.update(e.id, { event_date: a.day });
  }
  for (const type of a.abn) if (!found.some((e) => e.details?.type === type)) await eventRepo.create({ ...on, event_type: 'abnormalities', event_date: a.day, title: type, details: { type } });
}
async function dropDog(dogId) {
  for (const e of await birthEvents(dogId)) await eventRepo.hardDelete(e.id);
  await dogRepo.hardDelete(dogId);
}
async function takeOff(rec, dog) {
  const saved = await birthRecordRepo.update(rec.id, { dog_id: null });
  await dropDog(dog.id);
  return saved;
}
// Numbered by day and time, so one added late takes its place.
async function renumber(litterId) {
  const { births, dogs, records } = await read(litterId);
  if (!records) return;
  const list = whelpPups({ births, dogs });
  for (const [i, x] of list.entries()) if (x.rec && x.rec.birth_order !== i + 1) await birthRecordRepo.update(x.rec.id, { birth_order: i + 1 });
}
// Where no birth records are kept, the litter's counts follow its dogs.
async function followDogs(litterId) {
  const { litter, dogs, records } = await read(litterId);
  if (records) return;
  if (dogs.length) await litterRepo.settleCounts(litterId, { done: true });
  else if (Object.values(countFields(litter)).some((v) => v != null)) await litterRepo.update(litterId, countFields(null));
}

/**
 * Save one pup. `pup`: its row from whelpPups, null for a new one. `a`: { sex, wt (ounces or
 * null), day, at ("03:05"), collar, alive, name, abn[], registry, color: { id, name } (left out:
 * the color stays as it is) }. → its key.
 */
export async function savePup(litterId, pup, a) {
  return together(async () => {
    const { litter, dogs, records } = await read(litterId);
    const dam = litter.dam_id ? await dogRepo.getById(litter.dam_id) : null;
    let rec = pup?.rec ? await birthRecordRepo.getById(pup.rec.id) : null;
    let dog = rec ? dogs.find((d) => d.id === rec.dog_id) || null : pup?.dog ? dogs.find((d) => d.id === pup.dog.id) || null : null;
    if (pup && !rec && !dog) throw new Error('This pup was removed.');
    const alive = a.alive !== false, sex = a.sex || 'unknown', time = clock(a.at);
    // One already there as a dog stays one; a new pup is a record where they're kept.
    const keepsRecord = Boolean(rec) || (!pup && records);
    const others = dogs.filter((d) => d.id !== dog?.id);
    const fields = {
      call_name: dog && !a.name && !a.collar && /^puppy \d+$/i.test(dog.call_name) ? dog.call_name : pupName(a.name, a.collar, others, others.length + 1),
      sex, date_of_birth: a.day, collar_color: a.collar || null, registry: a.registry || '',
      ...(a.color ? { color_id: a.color.id || null, color_markings: a.color.name || '' } : {}),
      ...(keepsRecord ? {} : { birth_time: time || null })
    };
    if (keepsRecord) {
      // Its dog goes first, so the litter's counts never see one pup as two.
      if (!alive && dog) { rec = await takeOff(rec, dog); dog = null; }
      const want = { sex, birth_weight: a.wt || null, birth_time: time || null, abnormalities: a.abn, born_alive: alive, died_on: alive ? null : a.day, ...(alive ? {} : { dog_id: null }), ...(a.color ? { color_id: a.color.id || null } : {}) };
      if (!rec) rec = await birthRecordRepo.create({ litter_id: litterId, ...want });
      else {
        const c = changed(rec, want);
        if (Object.keys(c).length) rec = await birthRecordRepo.update(rec.id, c);
      }
      if (alive && !dog) ({ record: rec, dog } = await birthRecordRepo.makeDog(rec.id, fields));
    } else if (!dog) dog = await dogRepo.create({ ...baseFromLitter(litter, dam), disposition: 'undecided', ...fields });
    if (dog) {
      const c = changed(dog, fields);
      if (Object.keys(c).length) dog = await dogRepo.update(dog.id, c);
      await syncEvents(dog.id, a);
    }
    await renumber(litterId);
    await followDogs(litterId);
    return rec?.id || dog.id;
  });
}

/** Take a pup off the litter: its record, its dog and what this screen added to it. */
export async function removePup(litterId, pup) {
  return together(async () => {
    if (pup.rec && pup.dog) await takeOff(pup.rec, pup.dog);
    else if (pup.dog) await dropDog(pup.dog.id);
    if (pup.rec) await birthRecordRepo.hardDelete(pup.rec.id);
    await renumber(litterId);
    await followDogs(litterId);
  });
}

/** Mark whelped. `f`: whelping.finishDefaults' answers; `usual`: her usual prices for the breed. */
export async function finishWhelping(litterId, f, { usual = null, setPrices = false } = {}) {
  return together(async () => {
    const { litter, births, dogs, records } = await read(litterId);
    const pairing = litter.pairing_id ? await pairingRepo.getById(litter.pairing_id) : null;
    const live = whelpPups({ births, dogs }).filter((x) => x.alive).length, lost = Number(f.lost) || 0;
    await litterRepo.update(litterId, {
      status: 'whelped', whelp_date: f.born, estimated_ready_date: addDaysToYMD(f.born, READY_DAYS),
      nickname: String(f.nick || '').trim(),
      ...(f.delivery ? { delivery_type: f.delivery } : {}),
      ...(editionFlags.waitlist ? { waitlist_off: f.wl === 'no' } : {}),
      ...(setPrices ? priceFields(f, usual) : {}),
      ...(records ? {} : { puppies_born_total: live + lost, puppies_born_alive: live, puppies_born_deceased: lost })
    });
    if (pairing && !bredKnown(pairing, f.born)) {
      const bred = f.bredOk === 'no' ? f.bred : addDaysToYMD(f.born, -DUE_DAYS);
      await pairingRepo.update(pairing.id, { planned_date: bred, last_observed_date: bred }, FROM_LITTER);
    }
    for (const d of dogs) if (d.status === 'puppy' && d.date_of_birth !== f.born) await dogRepo.update(d.id, { date_of_birth: f.born });
    await litterRepo.settleCounts(litterId, { done: true });
    return litterRepo.getById(litterId);
  });
}

/** Start: the pairing (made or marked Confirmed pregnant) and its Expected litter. Call it inside a transaction. */
export async function startWhelping(form, { pairing = null, kennelId, today, onSite = null }) {
  const r = startRecords(form, { pairing, today, onSite });
  if (pairing) await pairingRepo.update(pairing.id, r.pairingChanges, FROM_LITTER);
  const pairingId = pairing?.id || (await pairingRepo.create({ ...r.newPairing, kennel_id: kennelId })).id;
  return litterRepo.create({ ...r.litter, kennel_id: kennelId, pairing_id: pairingId });
}
