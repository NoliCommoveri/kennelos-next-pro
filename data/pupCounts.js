// pupCounts.js — a litter's numbers and the pups added to it (Tester Findings plan §1d, B5
// and B6; the prototype's pupCount, nextPup and settleCounts). What she typed (puppies_born_*,
// with puppies_born_male and puppies_born_female for the live ones when she gave them) stays
// until that many pups are added or she taps Done adding; from then on it follows the pups:
//   - pupCount: what she said, what's added, what's left, and where she is: 'left' (short of
//     her numbers), 'open' (Whelped with no numbers yet, or still Expected) or 'done';
//   - nextPup: who the next card is for: her females, then her males, then any stillborn;
//   - addedLine, bornLine: "5 born · 3 added", and "2 M · 3 F" or "5 born" while pups are left;
//   - countsToWrite: what a change to the pups writes to the litter, or null
//     (litterRepo.settleCounts reads the rows and saves it).
// A stillborn pup is added only where birth records are kept (Pro). Without them only the live
// pups are added one by one, and the stillborn count stays as she typed it.
// Pure: rows in, answers out.
const num = (v) => (v == null || String(v).trim() === '' || !Number.isFinite(Number(v)) ? null : Number(v));
const active = (births) => (births || []).filter((r) => !r.is_archived);
const FIELDS = ['puppies_born_total', 'puppies_born_alive', 'puppies_born_deceased', 'puppies_born_abnormalities', 'puppies_born_male', 'puppies_born_female'];

/** The litter's count fields as they stand, to put back. */
export const countFields = (l) => Object.fromEntries(FIELDS.map((k) => [k, l?.[k] ?? null]));

/** The pups on it: birth records, and dogs with none (a dog and an unlinked record of its sex are one pup). */
export function addedPups(births, dogs) {
  const recs = active(births), live = recs.filter((r) => r.born_alive !== false);
  const linked = new Set(live.map((r) => r.dog_id).filter(Boolean));
  const bare = (dogs || []).filter((d) => !d.pedigree_only && !linked.has(d.id));
  const sexOf = (x) => (['female', 'male'].includes(x.sex) ? x.sex : 'unknown');
  const n = (list, s) => list.filter((x) => sexOf(x) === s).length;
  const of = (s) => n(live.filter((r) => r.dog_id), s) + Math.max(n(live.filter((r) => !r.dog_id), s), n(bare, s));
  const out = { female: of('female'), male: of('male'), unknown: of('unknown'), lost: recs.length - live.length };
  out.live = out.female + out.male + out.unknown;
  out.all = out.live + out.lost;
  return out;
}

// What she typed: { total, live, lost, all, female, male }; `all` is how many get added here.
function typed(l, records) {
  const alive = num(l?.puppies_born_alive), dead = num(l?.puppies_born_deceased);
  const total = num(l?.puppies_born_total) || (alive || 0) + (dead || 0);
  const live = alive ?? Math.max(0, total - (dead || 0));
  const lost = Math.max(0, total - live);
  const female = num(l?.puppies_born_female), male = num(l?.puppies_born_male);
  // Counts changed on Edit litter since leave the split out of date: it's used only while it adds up.
  const split = female != null && male != null && female + male === live;
  return { total, live, lost, all: records ? live + lost : live, female: split ? female : null, male: split ? male : null };
}

/** `stillborn`: this edition keeps birth records (a litter whose pups came before them doesn't). */
export function pupCount(l, { births = [], dogs = [], stillborn = false } = {}) {
  const records = stillborn && (active(births).length > 0 || !dogs.length);
  const added = addedPups(records ? births : [], dogs);
  const said = typed(l, records);
  const left = l?.status === 'closed' ? 0 : Math.max(0, said.all - added.all);
  const state = l?.status === 'closed' ? 'done' : left ? 'left' : l?.status === 'expected' || (l?.status === 'whelped' && !said.total) ? 'open' : 'done';
  return { added, said, left, state, records };
}

/** 'female', 'male', 'lost', or '' when her numbers don't say. */
export function nextPup({ added, said, left }) {
  if (!left) return '';
  if (said.live <= added.live) return 'lost';
  if (said.female == null) return '';
  return said.female > added.female ? 'female' : said.male > added.male ? 'male' : '';
}

const bornWord = (c) => (c.said.all < c.said.total ? 'born alive' : 'born');
/** "5 born · 3 added", "3 added so far", or '' once they're all in. */
export const addedLine = (c) => (c.state === 'left' ? `${c.said.all} ${bornWord(c)} · ${c.added.all} added`
  : c.state === 'open' ? (c.added.all ? `${c.added.all} added so far` : 'Not added yet') : '');
/** "Only 3 born?" in the words of what's being added. */
export const onlyLine = (c) => `Only ${c.added.all} ${bornWord(c)}? Done adding`;
/** Her own numbers while pups are left to add ('' once they're in: the pups say it). */
export const bornLine = (c) => (c.state !== 'left' ? '' : c.said.female != null && c.said.live ? `${c.said.male} M · ${c.said.female} F` : `${c.said.total} born`);

export const nth = (n) => `${n}${n % 100 > 10 && n % 100 < 14 ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] || 'th'}`;

/**
 * The counts a change to its pups writes, or null to leave hers alone. `before` is its birth
 * records before the change (a litter already all in follows them down as well as up);
 * `done`: she said that's all of them.
 */
export function countsToWrite(l, { births = [], dogs = [], before = null, done = false } = {}) {
  const records = active(births).length > 0 || active(before).length > 0;
  const now = addedPups(births, dogs), said = typed(l, records);
  if (done ? !now.all : !said.total && l?.status === 'whelped') return null;
  const wasIn = active(before).length > 0 && addedPups(before, dogs).all >= said.all;
  if (!done && !wasIn && (now.all < said.all || !now.all)) return null;
  const lost = records ? now.lost : said.lost;
  const next = !now.all ? countFields(null) : {
    puppies_born_total: now.live + lost, puppies_born_alive: now.live, puppies_born_deceased: lost,
    ...(records ? { puppies_born_abnormalities: active(births).filter((r) => (r.abnormalities || []).length).length } : {}),
    puppies_born_male: now.unknown ? null : now.male, puppies_born_female: now.unknown ? null : now.female
  };
  return Object.keys(next).some((k) => num(l?.[k]) !== next[k]) ? next : null;
}
