// applicationForm.js — a waitlist application changed by the breeder, or typed in whole (UI
// Redesign plan Phase 5, §5.10 batch B; the prototype's S.appedit). Pure: the rules behind
// pages/waitlist-application.js.
//   questionsFor    the form's own questions asked here, each with its key, label and options
//   draftOf         the form's state for an entry, or for a new one
//   shownQuestions, hereQuestions   those its answers ask now (waitlistForm show_if), and where
//   recordOf        what a save writes: for an entry, only what changed on the form
//   problemsOf      what Save still needs
//   newPlace        the number another program would give them
//   narrowing       what asking for less changes for a family on the list
// Name, email, phone and address are asked only for someone new: after that they're their
// details. A choice's value in the form is its option's number, since options are free text.
import { WAITLIST_READY_TIMING, cleanPurposes } from './vocab.js';
import { resolveBreed, overallPositions, prefChangeEffect, listenChangeKind, isListenOnly, waitlistLitters, PREF_FIELD_LABEL } from './waitlistRules.js';
import { formQuestions, entryQuestions, isAnswerQuestion, answerText, shownQuestionIds, dropHiddenAnswers, snapshotQuestions, unansweredShown, isChoice } from './waitlistForm.js';
import { questionLabel } from './familyHub.js';

const DETAILS = new Set(['name', 'email', 'phone', 'location']);
const LABEL = { household: 'Their home', heard_from: 'Heard about you' };
const clean = (v) => String(v ?? '').trim();
const same = (a, b) => JSON.stringify(Array.isArray(a) ? [...a].sort() : a ?? '') === JSON.stringify(Array.isArray(b) ? [...b].sort() : b ?? '');
const listOf = (v) => (Array.isArray(v) ? v.map(clean) : clean(v).split(',').map(clean)).filter(Boolean);

// Every question of the entry's application, details included (what a save keeps the wording of).
const allQuestions = (ctx, entry) => (entry ? entryQuestions(entry, formQuestions(ctx.config), { keepUnasked: true }) : formQuestions(ctx.config).filter(isAnswerQuestion));

/** [{ q, key, label, options }]: their home first, where they heard about you last. */
export function questionsFor(ctx, entry = null) {
  const app = entry?.application || {};
  const list = allQuestions(ctx, entry).filter((q) => !DETAILS.has(q.id) && !DETAILS.has(q.key)).map((q, i) => {
    const options = isChoice(q) ? [...(q.options || [])] : [];
    // An answer that's no longer one of the options stays one here.
    if (isChoice(q)) for (const v of q.type === 'checkboxes' ? listOf(app[q.id]) : [clean(app[q.id])]) if (v && !options.includes(v)) options.push(v);
    return { q, key: `q${i}`, label: LABEL[q.id] || questionLabel(q), options };
  });
  const rank = (x) => (x.q.id === 'household' ? 0 : x.q.id === 'heard_from' ? 2 : 1);
  return list.sort((a, b) => rank(a) - rank(b));
}
function toForm({ q, options }, v) {
  if (q.type === 'yes_no') return { Yes: 'yes', No: 'no' }[answerText(q, v)] || '';
  if (q.type === 'single_choice') return options.includes(clean(v)) ? String(options.indexOf(clean(v))) : '';
  if (q.type === 'checkboxes') return listOf(v).map((x) => String(options.indexOf(x)));
  return answerText(q, v);
}
function fromForm({ q, options }, v) {
  if (q.type === 'single_choice') return v === '' || v == null ? '' : options[Number(v)] ?? '';
  if (q.type === 'checkboxes') return options.filter((_, i) => (v || []).includes(String(i)));
  return clean(v);
}

export function draftOf(ctx, entry, questions, { breeds = [], preset = {} } = {}) {
  const e = entry || {}, app = e.application || {};
  return {
    ...(entry ? {} : { name: '', email: '', phone: '', address: '', pick: '', who: '', ...preset }),
    sex: entry ? e.pref_sex || 'any' : '',
    breed: e.pref_breed ? resolveBreed(e.pref_breed, breeds) || e.pref_breed : entry || breeds.length !== 1 ? '' : breeds[0],
    use: cleanPurposes(e.pref_purposes), colors: listOf(e.pref_colors), color: '', ready: e.ready_timing || '',
    listen: isListenOnly(e) ? e.listen_mode : 'all', parents: [...(e.listen_dam_ids || []), ...(e.listen_sire_ids || [])],
    program: e.waitlist_program_id || '', applied: e.applied_date || (entry ? '' : ctx.today), notes: e.notes || '',
    ...Object.fromEntries(questions.map((x) => [x.key, toForm(x, app[x.q.id])]))
  };
}
const answersOf = (form, questions) => Object.fromEntries(questions.map((x) => [x.q.id, fromForm(x, form[x.key])]));
/** The questions asked, given the answers so far. */
export function shownQuestions(form, questions) {
  const shown = shownQuestionIds(questions.map((x) => x.q), answersOf(form, questions), { pref_purposes: form.use });
  return questions.filter((x) => shown.has(x.q.id));
}
/** { still, rest }: a question they were waiting to answer when the form opened stays at the top. */
export function hereQuestions(ctx, entry, form, questions) {
  const waiting = new Set(entry && ['applied', 'approved', 'active'].includes(entry.status) ? unansweredShown(entry, formQuestions(ctx.config)).map((q) => q.id) : []);
  const shown = shownQuestions(form, questions);
  return { still: shown.filter((x) => waiting.has(x.q.id)), rest: shown.filter((x) => !waiting.has(x.q.id)) };
}
/** Colors chosen, with any typed in the box. */
export function colorsOf(form) {
  const out = [];
  for (const c of [...form.colors, ...listOf(form.color)]) if (!out.some((x) => x.toLowerCase() === c.toLowerCase())) out.push(c);
  return out;
}

/**
 * What a save writes. A new application is whole. For an entry, only what the form changed, over
 * `now` (the entry as it's saved this minute), so an answer that came in meanwhile is kept.
 *   parents: { dams, sires } offered; contact: who a new application joins
 */
export function recordOf(ctx, form, questions, { entry = null, now = entry, parents = { dams: [], sires: [] }, breeds = [], contact = null } = {}) {
  const was = draftOf(ctx, entry, questions, { breeds });
  const pick = (side) => parents[side].map((d) => d.id).filter((id) => form.parents.includes(id));
  const prefs = {
    sex: { pref_sex: form.sex || 'any' }, breed: { pref_breed: form.breed }, use: { pref_purposes: cleanPurposes(form.use) }, ready: { ready_timing: form.ready || null },
    program: { waitlist_program_id: form.program || null }, notes: { notes: clean(form.notes) }, applied: { applied_date: form.applied || entry?.applied_date || ctx.today }
  };
  const out = {};
  for (const [k, v] of Object.entries(prefs)) if (!entry || !same(form[k], was[k])) Object.assign(out, v);
  if (!entry || !same(colorsOf(form), was.colors)) out.pref_colors = colorsOf(form);
  if (!same(form.listen, was.listen) || (form.listen !== 'all' && !same(form.parents, was.parents))) {
    Object.assign(out, form.listen === 'all' ? { listen_mode: 'all', listen_dam_ids: [], listen_sire_ids: [] } : { listen_mode: form.listen, listen_dam_ids: pick('dams'), listen_sire_ids: pick('sires') });
  }
  const typed = entry ? {} : contact
    ? { name: contact.name || '', email: contact.email || '', phone: contact.phone || '', location: contact.address || '' }
    : { name: clean(form.name), email: clean(form.email), phone: clean(form.phone), location: clean(form.address) };
  const given = questions.filter((x) => !entry || !same(form[x.key], was[x.key]));
  const base = { ...(now?.application || {}), ...typed, ...answersOf(form, given) };
  const all = allQuestions(ctx, entry);
  const application = dropHiddenAnswers(all, base, { pref_purposes: 'pref_purposes' in out ? out.pref_purposes : now?.pref_purposes });
  if (!entry || !same(Object.entries(application).map(String), Object.entries(now.application || {}).map(String))) Object.assign(out, { application, application_questions: snapshotQuestions(all) });
  if (!entry) Object.assign(out, { kennel_id: ctx.kennel.id, status: 'applied', ...(contact ? { contact_id: contact.id } : {}) });
  return out;
}

export function problemsOf(form, { isNew = false, parents = { dams: [], sires: [] } } = {}) {
  const out = [], offered = [...parents.dams, ...parents.sires].map((d) => d.id);
  if (isNew && !form.pick) {
    if (!clean(form.name)) out.push(['name', 'Add their name']);
    if (clean(form.email) && !/^[^\s@<>"]+@[^\s@<>"]+\.[^\s@<>"]+$/.test(clean(form.email))) out.push(['email', 'That email doesn’t look right']);
  }
  if (!form.sex) out.push(['sex', 'Choose which they’d like']);
  if (isNew && !form.ready) out.push(['ready', 'Choose when they’ll be ready']);
  if (form.listen !== 'all' && !form.parents.some((id) => offered.includes(id))) out.push(['parents', 'Pick at least one dam or sire']);
  return out;
}

/** [from, to] when the program picked moves a family on the list, else null. */
export function newPlace(ctx, entry, programId) {
  if (entry?.status !== 'active' || entry.is_archived || (programId || null) === (entry.waitlist_program_id || null)) return null;
  const at = (entries) => overallPositions(entries, ctx.kennel.id, ctx.programs, { sales: ctx.sales, dogs: ctx.dogs }).get(entry.id);
  const from = at(ctx.entries), to = at(ctx.entries.map((e) => (e.id === entry.id ? { ...e, waitlist_program_id: programId || null } : e)));
  return from && to && from !== to ? [from, to] : null;
}

/** { words, turnOpen, skipped: [litter] } when a family on the list now asks for less, else null. */
export function narrowing(ctx, entry, changes) {
  if (entry.status !== 'active') return null;
  const fx = prefChangeEffect(entry, changes, { litters: waitlistLitters(ctx.kennel, ctx.litters), entries: ctx.entries, offers: ctx.offers, pups: ctx.dogs, sales: ctx.sales, today: ctx.today, config: ctx.config, programsById: ctx.programs });
  const words = fx.narrowed.map((f) => PREF_FIELD_LABEL[f]);
  if ('listen_mode' in changes && listenChangeKind(entry, { ...entry, ...changes }) === 'narrower') words.push('Litters');
  if (!words.length) return null;
  return { words, turnOpen: ctx.offers.some((o) => !o.is_archived && o.entry_id === entry.id && o.outcome === 'open'), skipped: fx.skippedLitters };
}
export const READY = WAITLIST_READY_TIMING.map((t) => [t.value, t.label]);
