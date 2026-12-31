// dogRelativesView.js — a dog's Relatives in the forest look (Line Management plan; UI Redesign
// plan Phase 3, batch C; the prototype's lineDogsec "relatives"): dog.html?id=&s=relatives,
// Pro (editionFlags.lineManagement, plan D9), loaded only when opened. Every other dog in her
// program, closest first: how they're related (a pill, red for a parent, offspring or full
// sibling, amber for a half sibling), the share of genes they're expected to have in common,
// and for an adult of the other sex what a litter of the two would be. Then the dogs with no
// shared ancestors on record. Each opens that dog. The figures are data/kinship.js's; the
// list is data/dogSections.relativesOf.
import { dogRepo } from '../data/dogRepo.js';
import { createKinship } from '../data/kinship.js';
import { isOwned } from '../data/dogHub.js';
import { relativesOf, pctText } from '../data/dogSections.js';
import { row, pill, empty } from './forestRows.js';

const enc = encodeURIComponent;
const cap = (s) => String(s || '').charAt(0).toUpperCase() + String(s || '').slice(1);
const name = (d) => d.call_name || d.registered_name || 'Unnamed dog';

export async function mountRelatives({ paint, dog }) {
  const dogs = await dogRepo.getAll({ includeArchived: true, includePedigreeOnly: true });
  const program = dogs.filter((d) => isOwned(d) && !d.is_archived);
  const kin = createKinship(dogs);
  const { related, none } = relativesOf(dog, program, kin);
  if (!related.length && !kin.hasParents(dog.id)) {
    paint(empty('users', `Add ${name(dog)}’s parents to see who’s related.`, { btn: 'Add parents', href: `dog.html?id=${enc(dog.id)}&s=pedigree` }));
    return;
  }
  const href = (d) => `dog.html?id=${enc(d.id)}`;
  paint(`<p class="lede">Every dog in your program, closest first. Related % is the share of genes they’re expected to have in common.</p>
    ${related.length ? `<section class="card"><div class="rows">${related.map((r) => row({
      title: name(r.dog), extra: pill([cap(r.role), r.tone]),
      sub: `Related ${pctText(r.value)}${r.coi != null ? ` · a litter would be ${pctText(r.coi)} COI` : ''}`,
      href: href(r.dog)
    })).join('')}</div></section>` : ''}
    ${none.length ? `<section class="card"><div class="section-h"><h2>No shared ancestors recorded</h2><span class="fcount">${none.length}</span></div><div class="rows">${none.map((d) => {
      const n = kin.pedigreeDepth(d.id).complete;
      return row({ title: name(d), sub: `${n} complete ${n === 1 ? 'generation' : 'generations'} entered`, href: href(d) });
    }).join('')}</div></section>` : ''}
    <p class="from">Ancestors that aren’t entered count as unrelated.</p>`);
}
