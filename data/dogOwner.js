// dogOwner.js — whose dog it is, on Add and Edit dog (Tester Findings plan N3): an outside or
// leased dog's owner and kennel, picked from what she has or typed in there. The page
// (pages/dog-edit.js) keeps what she types and draws it; this module:
//   - ownerProblems: the owner Save still needs, for the notes beside the boxes. Pure.
//   - ownerQuestions: a new person or kennel that looks like one she has. Pure.
//   - kennelOfOwner: the kennel an owner fills in, when their contact names one. Pure.
//   - saveDogWithOwner: the new kennel, the new contact (a breeder, linked to that kennel) and
//     the dog, saved together or not at all, so a dog that can't be saved leaves nobody behind.
import { db, dataTables } from './db.js';
import { contactRepo } from './contactRepo.js';
import { kennelRepo } from './kennelRepo.js';
import { dogRepo } from './dogRepo.js';
import { similarNamed } from './dogSearch.js';
import { OWNER_REQUIRED } from './dogForm.js';

/** The owner's or kennel's value while she's typing a new one. Never saved on a dog. */
export const NEW = '__new';

const trim = (v) => String(v ?? '').trim();
const same = (a, b) => trim(a).toLowerCase() === trim(b).toLowerCase();
const outside = (k) => Boolean(k) && !k.is_own_kennel && !k.is_archived;

/** An owner's kennel, when it's an outside one still in use; '' otherwise. */
export function kennelOfOwner(contact, kennelsById = new Map()) {
  return outside(kennelsById.get(contact?.kennel_id)) ? contact.kennel_id : '';
}

/** The owner a Save still needs: [] or one [form key, what to say]. */
export function ownerProblems(draft, typed = {}) {
  if (draft.owner_contact_id === NEW) return trim(typed.name) ? [] : [['typed.name', 'Type the owner’s name.']];
  return OWNER_REQUIRED.includes(draft.ownership_type) && !draft.owner_contact_id
    ? [['owner_contact_id', 'Who owns this dog? Pick them, or add a new contact.']] : [];
}

/**
 * What Save asks before it saves: { owner?, kennel? }, each { text, match }; {} when nothing.
 *   draft: the dog's draft; typed: { name, kennel } of a new owner and a new kennel
 *   notSame: { owner, kennel }: the typed names she said aren't the one she has
 */
export function ownerQuestions(draft, { typed = {}, contacts = [], kennels = [], notSame = {} } = {}) {
  const out = {};
  if (draft.owner_contact_id === NEW) {
    const name = trim(typed.name);
    if (name && !same(name, notSame.owner)) {
      const match = similarNamed(contacts.filter((c) => !c.is_archived), name, (c) => c.name);
      if (match) out.owner = { text: `Is that ${match.name}, already in your contacts?`, match };
    }
  }
  // A kennel is optional: none typed is none. The very same name is the kennel she has
  // (kennelRepo.findOrCreateOutside), so only a near one asks.
  const kennel = trim(typed.kennel);
  if (draft.kennel_id === NEW && kennel && !same(kennel, notSame.kennel)) {
    const match = similarNamed(kennels.filter(outside), kennel, (k) => k.kennel_name);
    if (match && !same(match.kennel_name, kennel)) out.kennel = { text: `Is that ${match.kennel_name}, already in your kennels?`, match };
  }
  return out;
}

/**
 * Save the dog (`id` for an edit, else a new one) with the owner and kennel she typed.
 *   candidate: the dog, its owner_contact_id / kennel_id maybe NEW
 *   typed: { name, phone, email, kennel }
 */
export async function saveDogWithOwner(candidate, typed = {}, id = null) {
  const write = (dog) => (id ? dogRepo.update(id, dog) : dogRepo.create(dog));
  if (candidate.owner_contact_id !== NEW && candidate.kennel_id !== NEW) return write(candidate);
  return db.transaction('rw', dataTables(), async () => {
    const dog = { ...candidate };
    if (dog.kennel_id === NEW) {
      dog.kennel_id = trim(typed.kennel) ? (await kennelRepo.findOrCreateOutside(typed.kennel)).kennel.id : null;
    }
    if (dog.owner_contact_id === NEW) {
      const kennel = dog.kennel_id ? await kennelRepo.getById(dog.kennel_id) : null;
      dog.owner_contact_id = (await contactRepo.create({
        name: trim(typed.name), phone: trim(typed.phone), email: trim(typed.email),
        contact_type: OWNER_REQUIRED.includes(dog.ownership_type) ? ['breeder'] : [],
        kennel_id: outside(kennel) ? kennel.id : null
      })).id;
    }
    return write(dog);
  });
}
