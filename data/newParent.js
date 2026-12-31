// newParent.js — "+ New dam" and "+ New sire" (Tester Findings plan §1d, B7): a parent who isn't
// in KennelOS yet, added on Add breeding, Edit pairing or Edit litter without leaving the form.
// The boxes are assets/newParentForm.js. A few answers make the dog: call name, breed, whose she
// is, and for somebody else's its owner and kennel (data/dogOwner.js); the rest waits for the
// dog's own page.
//   - blankParent: the answers as they start; parentLike: a dog she already has by that name, or
//     one known only from a pedigree; parentProblems: what Save still needs;
//   - roomForParents: Lite's dog cap, asked before anything is made;
//   - saveWithParents: the dogs, their owners and kennels, and then the breeding itself, saved
//     together or not at all.
import { db, dataTables } from './db.js';
import { dogRepo, dogName } from './dogRepo.js';
import { kennelRepo, withSeededTests } from './kennelRepo.js';
import { litterRepo } from './litterRepo.js';
import { pairingRepo } from './pairingRepo.js';
import { CapExceededError } from './repoBase.js';
import { dogCapStatus } from './editionConfig.js';
import { resolveKennelIdForWrite } from './kennelScope.js';
import { nameKey } from './dogSearch.js';
import { NEW_PARENT } from './litterPairing.js';
import { NEW, ownerProblems, saveDogWithOwner } from './dogOwner.js';

export { NEW, NEW_PARENT };
export const SEX = { dam: 'female', sire: 'male' };
const trim = (v) => String(v ?? '').trim();
/** A dog's id, or '' for none and for a new one. */
export const realDog = (v) => (v && v !== NEW_PARENT ? v : '');

/** One new parent's answers as they start. `bring`: the pedigree dog she said it is; `notLike`: the name she said isn't one she has. */
export const blankParent = (breed = '') => ({
  name: '', breed, whose: 'mine', bring: '', notLike: '',
  owner_contact_id: '', kennel_id: '', 'typed.name': '', 'typed.phone': '', 'typed.email': '', 'typed.kennel': ''
});
export const typedOf = (s) => ({ name: s['typed.name'], phone: s['typed.phone'], email: s['typed.email'], kennel: s['typed.kennel'] });
/** The owner half of a new parent, as dogOwner.js reads a dog's draft. */
export const ownerDraft = (s) => ({ ownership_type: 'external', owner_contact_id: s.owner_contact_id, kennel_id: s.kennel_id });

/**
 * A dog of that sex she already has under the name typed (call name or registered name), or a
 * pedigree-only one whose name is it or ends in it; else null. Pups count only once she's keeping them.
 */
export function parentLike(role, s, dogs) {
  const key = nameKey(s.name);
  if (!key || s.bring || s.notLike === key) return null;
  const all = dogs.filter((d) => [SEX[role], 'unknown'].includes(d.sex) && !d.is_archived && (d.pedigree_only || d.status !== 'puppy' || d.disposition === 'keeping'));
  const same = (d) => [d.call_name, d.registered_name].some((n) => n && nameKey(n) === key);
  return all.find((d) => !d.pedigree_only && same(d)) || all.find((d) => d.pedigree_only && same(d))
    || all.find((d) => d.pedigree_only && [d.call_name, d.registered_name].some((n) => n && nameKey(n).split(' ').pop() === key)) || null;
}

/** What Save still needs for one new parent: [[box, text]]. */
export function parentProblems(role, s, dogs) {
  return [
    ...(s.bring ? [] : !trim(s.name) ? [['name', 'Add the call name']] : parentLike(role, s, dogs) ? [['name', 'Pick one below.']] : []),
    ...(trim(s.breed) ? [] : [['breed', 'Pick the breed']]),
    ...(s.whose === 'other' ? ownerProblems(ownerDraft(s), typedOf(s)) : [])
  ];
}

/** Lite's cap, before a second new dog is refused after the first is in. */
export async function roomForParents(parents) {
  const mine = Object.values(parents).filter((s) => s && s.whose === 'mine').length;
  const cap = mine ? await dogCapStatus() : null;
  if (cap && cap.current + mine > cap.cap) throw new CapExceededError('dogs', cap.current, cap.cap);
}

async function make(role, s, kennelId, kennels) {
  const mine = s.whose === 'mine';
  const was = s.bring ? await dogRepo.getById(s.bring) : null;
  const typed = { call_name: trim(s.name), breed: trim(s.breed) };
  const base = {
    sex: SEX[role], status: mine ? 'active_breeding' : 'external_reference', ownership_type: mine ? 'owned' : 'external',
    // From a pedigree: her names stay as they are there, and only a gap is filled in.
    ...(was ? { call_name: was.call_name || was.registered_name, breed: typed.breed, pedigree_only: false } : typed)
  };
  if (mine) {
    const own = { ...base, kennel_id: kennelId };
    return was ? dogRepo.update(was.id, own) : dogRepo.create(withSeededTests(own, kennels));
  }
  return saveDogWithOwner({ ...base, owner_contact_id: s.owner_contact_id || null, kennel_id: s.kennel_id || null }, typedOf(s), was?.id || null);
}

/**
 * Make the new parents, then run `write(ids)` ({ dam?, sire? }: the ids they got, and `byId`,
 * the dogs), all in one save. `parents`: { dam?, sire? } of blankParent's shape.
 * → { result, names }, the names for the toast.
 */
export async function saveWithParents(parents, write, { inheritFrom = [] } = {}) {
  const roles = ['dam', 'sire'].filter((r) => parents[r]);
  await roomForParents(parents);
  const kennelId = roles.some((r) => parents[r].whose === 'mine') ? await resolveKennelIdForWrite({ inheritFrom }) : null;
  const kennels = await kennelRepo.getAll();
  await Promise.all([litterRepo.readyForTransaction(), pairingRepo.readyForTransaction()]);
  return db.transaction('rw', dataTables(), async () => {
    const ids = {}, byId = {}, names = [];
    for (const r of roles) {
      let s = parents[r];
      // The same new person typed for both is one contact.
      const same = r === 'sire' && ids.dam && [parents.dam, s].every((x) => x.whose === 'other' && x.owner_contact_id === NEW) && nameKey(parents.dam['typed.name']) === nameKey(s['typed.name']);
      if (same) s = { ...s, owner_contact_id: byId[ids.dam].owner_contact_id };
      const dog = await make(r, s, kennelId, kennels);
      ids[r] = dog.id; byId[dog.id] = dog; names.push(dogName(dog));
    }
    return { result: await write(ids, byId), names };
  });
}

/** "Pairing added · Juniper and Oak added to your dogs". */
export const withNew = (text, names) => (names.length ? `${text ? `${text} · ` : ''}${names.join(' and ')} added to your dogs` : text);
