// litterPups.js — a litter's pups as its Births and Puppies screens use them (UI Redesign
// plan Phase 4, §5.7 items 28 and 29):
//   - birthMode: Births keeps a record per pup (Pro's Line Management) unless the litter's
//     pups were added before it did; then, and in Lite, a pup is added as a dog;
//   - freeCollars, pupName: the collar colors not worn yet, and the name a pup starts with;
//   - birthLine: "Pup #3 · born 6:42 am · 14.5 oz · Cleft palate";
//   - moveBirthDates: a whelp date set or corrected carries to the pups that had the old one.
import { COLLAR_COLOR } from './vocab.js';
import { litterCollars, collarLabel } from './collarColor.js';

export const birthMode = ({ lineManagement, births, pups }) => (lineManagement && (births.length || !pups.length) ? 'records' : 'dogs');

export function freeCollars(pups) {
  const worn = new Set([...litterCollars(pups).values()].filter((c) => c.set).map((c) => c.collar));
  return COLLAR_COLOR.filter((c) => !worn.has(c.value));
}
/** Her name for the pup, else its collar's, else the next "Puppy N". */
export function pupName(typed, collar, pups, n = 1) {
  const t = String(typed || '').trim();
  if (t) return t;
  if (collar) return `${collarLabel(collar)} collar`;
  const used = new Set(pups.map((d) => String(d.call_name || '').toLowerCase()));
  let i = Math.max(n, 1);
  while (used.has(`puppy ${i}`)) i++;
  return `Puppy ${i}`;
}

/** "06:42" → "6:42 am" (a birth's time is kept as she'd say it). */
export function clock(hhmm) {
  const m = /^(\d{2}):(\d{2})$/.exec(hhmm || '');
  if (!m) return '';
  const h = Number(m[1]);
  return `${h % 12 || 12}:${m[2]} ${h < 12 ? 'am' : 'pm'}`;
}

export const birthLine = (r) => (r ? [`Pup #${r.birth_order ?? '?'}`, r.birth_time ? `born ${r.birth_time}` : '', r.birth_weight ? `${r.birth_weight} oz` : '', ...(r.abnormalities || [])].filter(Boolean).join(' · ') : '');

/** The pups whose birth date follows the litter's: blank, or still the litter's old one. */
export const followsWhelp = (pups, from, to) => (to ? pups.filter((d) => d.date_of_birth !== to && (!d.date_of_birth || d.date_of_birth === from)) : []);

export async function moveBirthDates(pups, to) {
  const { dogRepo } = await import('./dogRepo.js');
  for (const d of pups) await dogRepo.update(d.id, { date_of_birth: to });
}
