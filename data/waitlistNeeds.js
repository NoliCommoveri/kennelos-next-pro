// waitlistNeeds.js — what the Waitlist tab reads, in one place (UI Redesign plan Phase 5):
// everything the tab draws from, and the count on the tab's badge. The words and rules are data/waitlistTab.js. The badge is counted once a page has
// settled, and only when her records, the day or the kennel shown changed since (app.js).
import { resolveWaitlistKennel } from './waitlistKennel.js';
import { isWaitlistBadgeFresh, setWaitlistBadge } from './settings.js';
import { waitlistEntryRepo } from './waitlistEntryRepo.js';
import { waitlistOfferRepo } from './waitlistOfferRepo.js';
import { waitlistProgramRepo } from './waitlistProgramRepo.js';
import { contactRepo } from './contactRepo.js';
import { litterRepo } from './litterRepo.js';
import { dogRepo } from './dogRepo.js';
import { saleRepo } from './saleRepo.js';
import { waitlistConfig } from './waitlistRules.js';
import { duplicateDismissKeys } from './applicationDuplicates.js';
import { isDismissed } from './nudgeState.js';
import { kennelToday, kennelNow, todayYMD } from './dateUtils.js';
import { needsYou } from './waitlistTab.js';

/** Everything the tab draws from, for one kennel (waitlistTab.js `ctx`). */
export async function loadWaitlistTab(kennel) {
  const [entries, offers, programs, contacts, litters, dogs, sales] = await Promise.all([
    waitlistEntryRepo.getByKennel(kennel.id), waitlistOfferRepo.getByKennel(kennel.id), waitlistProgramRepo.getMapForKennel(kennel.id),
    contactRepo.getAll({ includeArchived: true }), litterRepo.getAll(), dogRepo.getAll({ includeArchived: true }), saleRepo.getAll({ includeArchived: true })
  ]);
  return {
    kennel, config: waitlistConfig(kennel), entries, offers, programs, contacts, contactsById: new Map(contacts.map((c) => [c.id, c])), litters, dogs, sales,
    today: kennelToday(kennel), now: kennelNow(kennel),
    dismissed: (key) => isDismissed(key),
    samePair: (a, b) => duplicateDismissKeys(a, b).some((k) => isDismissed(k))
  };
}

/** Counts the badge again when it may have changed. */
export async function refreshWaitlistBadge() {
  const today = todayYMD();
  if (isWaitlistBadgeFresh(today)) return;
  const { kennel } = await resolveWaitlistKennel(null);
  setWaitlistBadge(kennel ? needsYou(await loadWaitlistTab(kennel)).length : 0, today);
}
