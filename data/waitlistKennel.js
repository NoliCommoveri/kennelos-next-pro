// waitlistKennel.js — which kennel's waitlist a page shows (every waitlist page, the tab's
// badge and Kels). One list per kennel, so a page always shows exactly one.
import { ownKennels, getActiveKennelId } from './kennelScope.js';
import { getMyKennelId } from './settings.js';
import { waitlistEntryRepo } from './waitlistEntryRepo.js';
import { WAITLIST_OPEN_STATUSES } from './vocab.js';

// The one asked for (one of her own), else the kennel she's switched to, else the one with
// the most families waiting, else her own from setup. → { kennel, own }; kennel is null only
// when she has none.
export async function resolveWaitlistKennel(requestedId) {
  const own = (await ownKennels()).sort((a, b) => (a.kennel_name || '').localeCompare(b.kennel_name || ''));
  const pick = (id) => own.find((k) => k.id === id) || null;
  const explicit = pick(requestedId) || pick(getActiveKennelId());
  if (explicit) return { kennel: explicit, own };
  const counts = new Map();
  for (const e of await waitlistEntryRepo.getAll()) {
    if (WAITLIST_OPEN_STATUSES.includes(e.status)) counts.set(e.kennel_id, (counts.get(e.kennel_id) || 0) + 1);
  }
  const busiest = [...own].sort((a, b) => (counts.get(b.id) || 0) - (counts.get(a.id) || 0))[0];
  const kennel = (busiest && counts.get(busiest.id) ? busiest : null) || pick(getMyKennelId()) || own[0] || null;
  return { kennel, own };
}
