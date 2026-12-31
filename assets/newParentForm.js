// newParentForm.js — "+ New dam" and "+ New sire" on a breeding's form (Tester Findings plan §1d,
// B7; the prototype's parentSel, newParent and parentNeeds). The page keeps its own form; its dam
// and sire fields get one more choice at the foot of the list, and picking it opens a box under
// the field: call name, breed, Mine or Someone else's, and for somebody else's the owner and
// kennel as Add dog asks them. A name she already has asks "Is that Juniper, already in your
// dogs?" once she leaves the box. What Save makes is data/newParent.js.
//   const np = newParentForm({ form, kit: () => kit, keys, dogs, screen, redraw });
//   np.option(role), np.box(role)        the choice and the box, for the form's draw
//   np.changed(k, o), np.left(k), np.click(b)   for its onChange, onLeave and clicks
//   np.problems(roles), np.asks(roles)   what Save needs, and what it asks, first
//   np.parents(roles)                    the new ones, for newParent.saveWithParents
// The answers live in the page's form under "dam__name" and so on, so leaving asks as usual.
import { contactRepo } from '../data/contactRepo.js';
import { kennelRepo } from '../data/kennelRepo.js';
import { editionFlags } from '../data/editionConfig.js';
import { breedChoices, nameKey } from '../data/dogSearch.js';
import { dogName } from '../data/dogRepo.js';
import { NEW, kennelOfOwner, ownerQuestions } from '../data/dogOwner.js';
import { NEW_PARENT, blankParent, parentLike, parentProblems, typedOf, ownerDraft } from '../data/newParent.js';
import { esc } from './ui.js';
import { icon } from './icon.js';

const ROLES = ['dam', 'sire'];
const HER = { dam: 'her', sire: 'him' };
const LABEL = { dam: '+ New dam', sire: '+ New sire' };

export async function newParentForm({ form, kit, keys = { dam: 'dam', sire: 'sire' }, dogs, screen, redraw }) {
  const [contacts, kennels, own] = await Promise.all([contactRepo.getAll({ includeArchived: true }), kennelRepo.getAll({ includeArchived: true }), kennelRepo.getBreedVocabulary()]);
  const byId = new Map(dogs.map((d) => [d.id, d])), contactsById = new Map(contacts.map((c) => [c.id, c])), kennelsById = new Map(kennels.map((k) => [k.id, k]));
  const breeds = breedChoices({ dogs, pool: own });
  const at = (role, k) => `${role}__${k}`;
  const asking = { dam: {}, sire: {} }, notSame = { dam: {}, sire: {} }, filled = { dam: '', sire: '' };
  const on = (role) => form[keys[role]] === NEW_PARENT;
  const answers = (role) => Object.fromEntries(Object.entries(blankParent()).map(([k, v]) => [k, form[at(role, k)] ?? v]));
  const live = (roles) => roles.filter(on);
  const focusSoon = (k) => setTimeout(() => screen.querySelector(`[data-fv="${k}"]`)?.focus(), 0);
  const breedOf = (role) => (on(role) ? form[at(role, 'breed')] : byId.get(form[keys[role]])?.breed) || '';

  function start(role) {
    if (form[at(role, 'whose')]) { focusSoon(at(role, 'name')); return; }
    const breed = (role === 'sire' && breedOf('dam')) || own[0] || breeds[0] || '';
    for (const [k, v] of Object.entries(blankParent(breed))) form[at(role, k)] = v;
    focusSoon(at(role, 'name'));
  }
  const question = (text, buttons, ic) => `<div class="stub-note" role="alert" data-npask>${icon(ic)}<span>${esc(text)} ${buttons.map(([attr, t]) => `<button type="button" class="link" ${attr}>${esc(t)}</button>`).join(' · ')}</span></div>`;
  function owner(role) {
    const K = kit(), s = answers(role), q = asking[role], a = (k) => at(role, k);
    const people = contacts.filter((c) => !c.is_archived || c.id === s.owner_contact_id).sort((x, y) => String(x.name).localeCompare(String(y.name))).map((c) => [c.id, c.name || 'Unnamed']);
    const outside = kennels.filter((k) => !k.is_own_kennel && (!k.is_archived || k.id === s.kennel_id)).map((k) => [k.id, k.kennel_name]);
    return `${K.fSel(a('owner_contact_id'), 'Owner', [['', 'Choose the owner'], ...people, [NEW, '+ New contact']], { required: true })}
      ${s.owner_contact_id === NEW ? `${K.fIn(a('typed.name'), 'Owner’s name', { required: true })}<div class="dates">${K.fIn(a('typed.phone'), 'Phone', { type: 'tel' })}${K.fIn(a('typed.email'), 'Email', { type: 'email' })}</div>` : ''}
      ${q.owner ? question(q.owner.text, [[`data-npuse="${role}|owner"`, 'Use this contact'], [`data-npnew="${role}|owner"`, 'Someone new']], 'user-round') : ''}
      ${editionFlags.multiKennel ? `${K.fSel(a('kennel_id'), 'Kennel', [['', 'None'], ...outside, [NEW, '+ New kennel']])}${s.kennel_id === NEW ? K.fIn(a('typed.kennel'), 'Kennel name') : ''}
        ${q.kennel ? question(q.kennel.text, [[`data-npuse="${role}|kennel"`, 'Use this kennel'], [`data-npnew="${role}|kennel"`, 'A different one']], 'building-2') : ''}` : ''}`;
  }
  function fillKennel(role) {
    const k = at(role, 'kennel_id');
    if (!editionFlags.multiKennel || (form[k] && form[k] !== filled[role])) return;
    filled[role] = form[k] = kennelOfOwner(contactsById.get(form[at(role, 'owner_contact_id')]), kennelsById);
  }

  return {
    on,
    breedOf,
    option: (role) => [NEW_PARENT, LABEL[role]],
    /** The dog a side is, when there is one yet: the one picked, or the pedigree one she named. */
    dogId: (role) => (on(role) ? form[at(role, 'bring')] || '' : form[keys[role]] || ''),
    box(role) {
      if (!on(role)) return '';
      const K = kit(), s = answers(role), a = (k) => at(role, k), like = parentLike(role, s, dogs), from = byId.get(s.bring);
      const who = from
        ? `<div class="stub-note">${icon('git-fork')}<span><b>${esc(dogName(from))}</b>, from your pedigrees. <button type="button" class="link" data-npother="${role}">A different dog</button></span></div>`
        : `${K.fIn(a('name'), 'Call name', { required: true })}${like ? question(`Is that ${dogName(like)}, ${like.pedigree_only ? 'in your pedigrees' : 'already in your dogs'}?`, [[`data-nplike="${role}|${esc(like.id)}"`, `Use ${HER[role]}`], [`data-npunlike="${role}"`, 'A different dog']], 'dog') : ''}`;
      return `<div class="new-parent">${who}
        ${K.fIn(a('breed'), 'Breed', { required: true, attrs: `list="${role}-breeds"` })}<datalist id="${role}-breeds">${breeds.map((b) => `<option value="${esc(b)}"></option>`).join('')}</datalist>
        ${editionFlags.externalOwnership ? K.fChips(a('whose'), '', [['mine', 'Mine'], ['other', 'Someone else’s']]) : ''}
        ${s.whose === 'other' ? owner(role) : ''}</div>`;
    },
    changed(k, { typing = false } = {}) {
      if (typing) return;
      for (const role of ROLES) {
        if (k === keys[role]) { if (on(role)) start(role); return; }
        if (!k.startsWith(`${role}__`)) continue;
        const q = k.slice(role.length + 2);
        if (q === 'whose') asking[role] = {};
        if (q === 'owner_contact_id') { delete asking[role].owner; fillKennel(role); if (form[k] === NEW) focusSoon(at(role, 'typed.name')); }
        if (q === 'kennel_id') { delete asking[role].kennel; filled[role] = ''; if (form[k] === NEW) focusSoon(at(role, 'typed.kennel')); }
      }
    },
    /** Leaving the call name box looks for a dog she already has by it. */
    left: (k) => ROLES.some((r) => k === at(r, 'name')),
    click(b) {
      const d = b.dataset;
      const set = (role, o) => { for (const [k, v] of Object.entries(o)) form[at(role, k)] = v; };
      if (d.nplike) {
        const [role, id] = d.nplike.split('|'), dog = byId.get(id);
        if (dog.pedigree_only) set(role, { bring: id, ...(dog.breed ? { breed: dog.breed } : {}) }); else form[keys[role]] = id;
      } else if (d.npunlike) set(d.npunlike, { notLike: nameKey(form[at(d.npunlike, 'name')]) });
      else if (d.npother) set(d.npother, { bring: '', notLike: nameKey(form[at(d.npother, 'name')]) });
      else if (d.npuse || d.npnew) {
        const [role, which] = (d.npuse || d.npnew).split('|'), { match } = asking[role][which] || {};
        delete asking[role][which];
        if (!match) return false;
        if (d.npnew) notSame[role][which] = form[at(role, which === 'owner' ? 'typed.name' : 'typed.kennel')];
        else if (which === 'owner') { set(role, { owner_contact_id: match.id }); fillKennel(role); } else { set(role, { kennel_id: match.id }); filled[role] = ''; }
      } else return false;
      redraw();
      return true;
    },
    problems: (roles = ROLES) => live(roles).flatMap((r) => parentProblems(r, answers(r), dogs).map(([k, t]) => [at(r, k), t])),
    /** True when an owner or kennel typed looks like one she has: it's asked in place. */
    asks(roles = ROLES) {
      let any = false;
      for (const r of live(roles)) {
        const s = answers(r);
        asking[r] = s.whose === 'other' ? ownerQuestions(ownerDraft(s), { typed: typedOf(s), contacts, kennels, notSame: notSame[r] }) : {};
        any ||= Boolean(asking[r].owner || asking[r].kennel);
      }
      if (any) { redraw(); screen.querySelector('[data-npask]')?.scrollIntoView({ block: 'center' }); }
      return any;
    },
    parents: (roles = ROLES) => Object.fromEntries(live(roles).map((r) => [r, answers(r)]))
  };
}
