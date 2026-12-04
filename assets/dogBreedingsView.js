// dogBreedingsView.js — a dog's Breedings in the forest look (UI Redesign plan Phase 3, batch
// C, §5.8; the prototype's dogsec "breedings"; §5.7 items 17, 20, 22, 25):
// dog.html?id=&s=breedings (the old &s=litters and &s=pairings land here), loaded only when
// opened. Add breeding first (it asks whether the litter has arrived), then the groups, each
// newest first: Coming (pairings with no litter yet, her warnings on a planned one), Litters
// (a pairing with its litter is shown only as the litter), Outside studs (a female's bookings,
// with + New where the edition has stud services) and Didn't take. The rules are
// data/dogSections.breedingGroups.
import { litterRepo } from '../data/litterRepo.js';
import { pairingRepo } from '../data/pairingRepo.js';
import { dogRepo, dogName as nameOf } from '../data/dogRepo.js';
import { editionFlags } from '../data/editionConfig.js';
import { createKinship } from '../data/kinship.js';
import { pairingWarnings } from '../data/pairingWarnings.js';
import { breedingGroups, pctText } from '../data/dogSections.js';
import { plural } from '../data/dogLists.js';
import { PAIRING_STATUS, LITTER_STATUS, STUD_SERVICE_STATUS, STUD_SERVICE_TYPE, descriptor } from '../data/vocab.js';
import { row, group, empty, primary, pill, fmtDate } from './forestRows.js';

const enc = encodeURIComponent;
const PAIR_TONE = { planned: 'gray', bred: 'blue', confirmed_pregnant: 'green', whelped: 'green', not_pregnant: 'gray', failed: 'gray', cancelled: 'gray' };
const LITTER_TONE = { expected: 'blue', whelped: 'green', weaning: 'green', ready: 'amber', sold: 'gray', closed: 'gray' };
const STUD_TONE = { arranged: 'amber', in_progress: 'blue', completed: 'green', failed: 'gray', cancelled: 'gray' };
const label = (vocab, v) => (v ? descriptor(vocab, v)?.label || v : '');

export async function mountBreedings({ screen, paint, dog }) {
  const [litters, pairings, dogs, studServices] = await Promise.all([
    litterRepo.getAll(),
    pairingRepo.getForDog(dog.id),
    dogRepo.getAll({ includeArchived: true, includePedigreeOnly: true }),
    editionFlags.studServices ? import('../data/studServiceRepo.js').then((m) => m.studServiceRepo.getForDog(dog.id)) : []
  ]);
  const byId = new Map(dogs.map((d) => [d.id, d]));
  const name = (id) => nameOf(byId.get(id)) || 'Unknown';
  const g = breedingGroups(dog, { litters, pairings, studServices });
  const kin = g.coming.some((p) => p.status === 'planned') ? createKinship(dogs) : null;
  const who = nameOf(dog);
  const partner = (x) => (x.dam_id === dog.id ? x.sire_id : x.dam_id);
  const add = `breeding-add.html?dog=${enc(dog.id)}`;

  const pairingRow = (p) => {
    const w = kin && p.status === 'planned' ? pairingWarnings(kin, p.sire_id, p.dam_id, { recordedCoi: p.recorded_coi, nameOf: name }) : [];
    const when = p.last_observed_date ? `bred ${fmtDate(p.last_observed_date)}` : p.planned_date ? `planned for ${fmtDate(p.planned_date)}` : '';
    const coi = kin && kin.has(p.sire_id) && kin.has(p.dam_id) ? `COI ${pctText(kin.litterCoi(p.sire_id, p.dam_id, { recordedCoi: p.recorded_coi }).value)}` : '';
    return row({
      icon: w.length ? 'triangle-alert' : 'heart-handshake', tone: w.length ? 'red' : '',
      title: `${name(p.dam_id)} × ${name(p.sire_id)}`,
      extra: pill([label(PAIRING_STATUS, p.status), PAIR_TONE[p.status]]),
      sub: w.length ? w.map((x) => x.text).join(' · ') : [when, p.expected_due_date && !['not_pregnant', 'failed', 'cancelled'].includes(p.status) ? `due ${fmtDate(p.expected_due_date)}` : '', coi].filter(Boolean).join(' · '),
      href: `pairing.html?id=${enc(p.id)}`
    });
  };
  const litterRow = (l) => {
    const pups = Number(l.puppies_born_alive ?? l.puppies_born_total) || 0;
    return row({
      icon: 'paw-print',
      title: l.nickname || `${name(l.dam_id)} × ${name(l.sire_id)}`,
      extra: pill([label(LITTER_STATUS, l.status), LITTER_TONE[l.status]]),
      sub: [`With ${name(partner(l))}`, l.status !== 'expected' && l.whelp_date ? `whelped ${fmtDate(l.whelp_date)}${pups ? ` · ${plural(pups, 'puppy', 'puppies')}` : ''}` : l.whelp_date ? `due ${fmtDate(l.whelp_date)}` : 'due date not set'].join(' · '),
      href: `litter.html?id=${enc(l.id)}`
    });
  };
  const studRow = (s) => row({
    icon: 'concierge-bell', tone: s.status === 'arranged' ? 'amber' : '',
    title: `${who} × ${name(s.partner_dog_id)}`,
    extra: pill([label(STUD_SERVICE_STATUS, s.status), STUD_TONE[s.status]]),
    sub: [label(STUD_SERVICE_TYPE, s.type), s.sent_date ? `sent ${fmtDate(s.sent_date)}` : '', s.fee_amount ? `fee $${Number(s.fee_amount).toLocaleString('en-US')}` : ''].filter(Boolean).join(' · ') || 'Outside stud',
    href: `stud-service.html?id=${enc(s.id)}`
  });

  const outsideOk = editionFlags.studServices && dog.sex === 'female' && ['active_breeding', 'retired_breeding'].includes(dog.status);
  const newBooking = `stud-service.html?new=1&dog=${enc(dog.id)}`;
  const any = g.count || g.whelped.length;
  paint(any
    ? `${primary('Add breeding', add)}
      ${group('Coming', g.coming.map(pairingRow).join(''))}
      ${group('Litters', [...g.litters.map(litterRow), ...g.whelped.map(pairingRow)].join(''))}
      ${outsideOk || g.outside.length ? group('Outside studs', g.outside.map(studRow).join(''), outsideOk ? { add: newBooking, addLabel: 'New stud service' } : {}) : ''}
      ${group('Didn’t take', g.ended.map(pairingRow).join(''))}`
    : `${empty('paw-print', `No breedings for ${who} yet.`, { btn: 'Add breeding', href: add })}
      ${outsideOk ? `<section class="card"><div class="rows">${row({ icon: 'concierge-bell', title: 'Add stud service', sub: 'Breeding her to an outside stud', href: newBooking })}</div></section>` : ''}`);
}
