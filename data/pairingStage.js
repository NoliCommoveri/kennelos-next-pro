// pairingStage.js — a pairing moved to a stage, and what that does to its litter (UI Redesign
// plan Phase 4, batch C; the Pairing hub's stage bar, and a new pairing saved past Planned):
//   - Bred or Confirmed pregnant fill the breeding and due dates still missing
//     (pairingHub.stageDates).
//   - Confirmed pregnant adds the expected litter, or brings back the one an ending took off.
//   - Whelped, with the day they were born, records the litter (on that same one, if there is); the litter then carries
//     Whelped to the pairing (litterRepo).
//   - Not pregnant, Failed or Cancelled archives a litter still expected.
// Our stud on somebody else's dam: the litter is her owner's, so none is made.
import { pairingRepo } from './pairingRepo.js';
import { litterRepo } from './litterRepo.js';
import { enforceLitterCap } from './editionConfig.js';
import { resolveKennelIdForWrite } from './kennelScope.js';
import { todayYMD, addDaysToYMD } from './dateUtils.js';
import { ENDING_STATUSES } from './litterPairing.js';
import { READY_DAYS } from './litterHub.js';
import { stageDates, typeFor } from './pairingHub.js';

/** → { pairing, litter: the one added, brought back, born or taken off (or null), did: 'added'|'back'|'born'|'off'|'' } */
export async function movePairing(pairing, to, { ourStud = false, born = '', delivery = '', today = todayYMD() } = {}) {
  const litters = await litterRepo.getAllForPairing(pairing.id);
  const live = litters.find((l) => !l.is_archived) || null;
  const changes = { status: to, pairing_type: typeFor(to, pairing.pairing_type), ...stageDates(pairing, to, today) };
  const base = async () => ({
    pairing_id: pairing.id, dam_id: pairing.dam_id, sire_id: pairing.sire_id,
    kennel_id: pairing.kennel_id || await resolveKennelIdForWrite({}),
    ...(pairing.show_on_website == null ? {} : { show_on_website: Boolean(pairing.show_on_website) })
  });
  const makes = !ourStud && !live && (to === 'confirmed_pregnant' || (to === 'whelped' && born));
  const old = makes ? litters.find((l) => l.status === 'expected') : null;
  // At her edition's limit nothing changes: the litter is checked before the pairing is saved.
  if (makes && !old) await enforceLitterCap({ candidate: { status: to === 'whelped' ? 'whelped' : 'expected' } });

  const saved = await pairingRepo.update(pairing.id, changes);
  let litter = null, did = '';
  if (makes && old) {
    litter = await litterRepo.unarchive(old.id);
    did = 'back';
    if (to === 'whelped') {
      litter = await litterRepo.update(old.id, { status: 'whelped', whelp_date: born, estimated_ready_date: addDaysToYMD(born, READY_DAYS), ...(delivery ? { delivery_type: delivery } : {}) });
      did = 'born';
    }
  }
  else if (makes && to === 'confirmed_pregnant') {
    const due = saved.expected_due_date || null;
    litter = await litterRepo.create({ ...(await base()), status: 'expected', whelp_date: due, estimated_ready_date: due ? addDaysToYMD(due, READY_DAYS) : null });
    did = 'added';
  } else if (makes) {
    litter = await litterRepo.create({ ...(await base()), status: 'whelped', whelp_date: born, estimated_ready_date: addDaysToYMD(born, READY_DAYS), ...(delivery ? { delivery_type: delivery } : {}) });
    did = 'born';
  } else if (live?.status === 'expected' && ENDING_STATUSES.includes(to)) {
    for (const l of litters.filter((x) => !x.is_archived && x.status === 'expected')) await litterRepo.archive(l.id);
    litter = live;
    did = 'off';
  }
  return { pairing: await pairingRepo.getById(pairing.id), litter, did };
}
