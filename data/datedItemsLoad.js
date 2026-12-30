// datedItemsLoad.js — reads what data/datedItems.js works from and returns the dates in her
// records, in the active kennel's scope. The Calendar and Home both load through here, so
// they can't disagree about what's due. An edition without a feature reads none of it.
import { dogRepo } from './dogRepo.js';
import { litterRepo } from './litterRepo.js';
import { pairingRepo } from './pairingRepo.js';
import { eventRepo } from './eventRepo.js';
import { saleRepo } from './saleRepo.js';
import { contactRepo } from './contactRepo.js';
import { kennelRepo } from './kennelRepo.js';
import { inScope, dogInScope, subjectInScope } from './kennelScope.js';
import { editionFlags } from './editionConfig.js';
import { isOpenSale } from './vocab.js';
import { todayYMD } from './dateUtils.js';
import { recordDates } from './datedItems.js';

const all = { includeArchived: true };
const none = Promise.resolve([]);

/** → { today, records, events (in scope, not archived), dogs, litters, pairings, dogsById, maps } */
export async function loadDated(today = todayYMD()) {
  const f = editionFlags;
  const [dogs, litters, pairings, events, sales, contacts, kennels, entries, offers, studServices, contracts] = await Promise.all([
    dogRepo.getAll(all), litterRepo.getAll(all), pairingRepo.getAll(all), eventRepo.getAll(), saleRepo.getAll(), contactRepo.getAll(all), kennelRepo.getAll(all),
    f.waitlist ? import('./waitlistEntryRepo.js').then((m) => m.waitlistEntryRepo.getAll()) : none,
    f.waitlist ? import('./waitlistOfferRepo.js').then((m) => m.waitlistOfferRepo.getAll()) : none,
    f.studServices ? import('./studServiceRepo.js').then((m) => m.studServiceRepo.getAll()) : none,
    f.contracts ? import('./contractRepo.js').then((m) => m.contractRepo.getAll()) : none,
  ]);
  const open = sales.filter((s) => isOpenSale(s) && inScope(s));
  const statements = open.length ? await (await import('./incomeView.js')).getSaleStatements(open, { today }) : new Map();
  const dogsById = new Map(dogs.map((d) => [d.id, d]));
  const maps = { dog: dogsById, litter: new Map(litters.map((l) => [l.id, l])), pairing: new Map(pairings.map((p) => [p.id, p])) };
  const records = recordDates({
    today, flags: f, dogs, litters, pairings, events, contacts, kennels, sales, statements, entries, offers, studServices, contracts, inScope, dogInScope,
  });
  return {
    today, records, dogs, litters, pairings, dogsById, maps,
    events: events.filter((e) => subjectInScope(e.subject_type, e.subject_id, maps)),
  };
}
