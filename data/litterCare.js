// litterCare.js — Puppy care's rules (UI Redesign plan Phase 4, batch C; the prototype's CARE,
// careScreen and careSave), the screens being assets/litterCareView.js. What she does for the
// whole litter is typed once and saved as one entry per pup. The events themselves are built
// by the same rules Kels's check-in uses (careVisit.js, litterCheckin.js, dogCare.js).
//   - CARE_TILES: the tiles; `more` opens Add event for the pups;
//   - careWrites(kind, form, { pups, last }): { events, chips, cost, problem }, nothing written;
//   - careProblems(kind, form, { pups }): what a Save still needs, each [form key, what to say];
//   - careLog(events): the entries logged for two pups or more at once, newest day first;
//   - notGaining(rows): the pups a weigh-in found lighter or the same.
import { EVENT_TYPES, descriptor } from './vocab.js';
import { vaccineEvents, vaccineProblem, screeningEvents, screeningProblem } from './careVisit.js';
import { careEvents, careProblem, parseWeight, weightDetails, weightReport, fmtOz } from './litterCheckin.js';
import { dogEvents } from './dogCare.js';

export const CARE_TILES = Object.freeze({
  weigh: { title: 'Weigh', icon: 'scale', sub: 'Each pup’s weight' },
  vet: { title: 'Vet visit', icon: 'stethoscope', sub: 'Exam, findings, cost per pup' },
  shots: { title: 'Shots', icon: 'syringe', sub: 'Vaccines and when they’re next due' },
  deworm: { title: 'Deworming', icon: 'shield-check', sub: 'Product and dose' },
  screen: { title: 'Screening test', icon: 'clipboard-check', sub: 'Fecal, giardia and results' },
  meds: { title: 'Medication', icon: 'test-tube', sub: 'Drug, dose, how often' },
  chip: { title: 'Microchips', icon: 'scan-line', sub: 'Each pup’s number' },
  more: { title: 'Something else', icon: 'clipboard-list', sub: 'A milestone, a note, anything' }
});
/** Every answer missing or wrong. `weigh`, `chip` and `vax` are the whole list's. */
export function careProblems(kind, f, { pups = [] } = {}) {
  const out = [];
  const ids = pups.filter((p) => (f.pups || []).includes(p.id));
  if (!f.d) out.push(['d', 'Add the date']);
  if (kind === 'weigh') {
    const read = pups.map((p) => [p.id, parseWeight(f[`wl_${p.id}`], f[`wo_${p.id}`])]).filter(([, oz]) => oz != null);
    for (const [id, oz] of read) if (oz.error) out.push([`w_${id}`, oz.error]);
    if (!read.length) out.push(['weigh', 'Enter at least one weight']);
    return out;
  }
  if (kind === 'chip') {
    const typed = pups.map((p) => [p.id, txt(f[`c_${p.id}`])]).filter(([, n]) => n);
    for (const [id, n] of typed) if (typed.some(([x, m]) => x !== id && m === n)) out.push([`c_${id}`, 'Two pups have the same number']);
    if (!typed.length) out.push(['chip', 'Enter at least one number']);
    return out;
  }
  if (!ids.length) out.push(['pups', 'Pick at least one puppy']);
  if (kind === 'vet' && txt(f.cost) !== '' && !(Number(f.cost) >= 0)) out.push(['cost', 'The cost should be a number, like 85']);
  if (kind === 'shots' && !(f.vax || []).length && !txt(f.vaxOther)) out.push(['vax', 'Pick a vaccine']);
  if (kind === 'screen' && !(f.tests || []).length && !txt(f.testOther)) out.push(['tests', 'Pick a test']);
  if (kind === 'deworm' && !txt(f.product)) out.push(['product', 'Pick or type the product']);
  if (kind === 'meds') {
    if (!txt(f.drug)) out.push(['drug', 'Type the drug']);
    if (f.end && f.d && f.end < f.d) out.push(['end', 'The end date is before the start']);
  }
  return out;
}

const CARE_TYPES = ['weight_check', 'vet_visit', 'vaccination', 'preventative', 'screening_test', 'medication'];
const txt = (v) => String(v ?? '').trim();

export function careWrites(kind, f, { pups = [], last = new Map() } = {}) {
  const ids = pups.filter((p) => (f.pups || []).includes(p.id)).map((p) => p.id);
  if (!f.d) return { problem: 'A date is needed' };
  if (kind === 'weigh') {
    const events = [], rowsOf = [];
    for (const p of pups) {
      const oz = parseWeight(f[`wl_${p.id}`], f[`wo_${p.id}`]);
      if (oz == null) continue;
      if (oz.error) return { problem: oz.error };
      rowsOf.push({ pup: p, oz, prev: last.get(p.id) || null });
      events.push({ subject_type: 'dog', subject_id: p.id, event_type: 'weight_check', event_date: f.d, title: 'Weight check', details: weightDetails(oz, f.ampm) });
    }
    return events.length ? { events, weights: rowsOf } : { problem: 'Enter at least one weight' };
  }
  if (kind === 'chip') {
    const chips = pups.map((p) => ({ id: p.id, microchip_id: txt(f[`c_${p.id}`]) })).filter((c) => c.microchip_id);
    if (new Set(chips.map((c) => c.microchip_id)).size < chips.length) return { problem: 'Two pups have the same number' };
    return chips.length ? { events: [], chips } : { problem: 'Enter at least one number' };
  }
  if (!ids.length) return { problem: 'Pick at least one puppy' };
  if (kind === 'vet') {
    const cost = txt(f.cost) === '' ? null : Number(f.cost);
    if (cost != null && !(cost >= 0)) return { problem: 'The cost should be a number, like 85' };
    return { events: dogEvents({ eventType: 'vet_visit', dogIds: ids, date: f.d, details: { reason: f.reason, findings: f.findings }, relatedContactId: f.vet || null, fallbackTitle: 'Vet visit' }), cost };
  }
  if (kind === 'shots') {
    const rows = [...(f.vax || []), ...(txt(f.vaxOther) ? [txt(f.vaxOther)] : [])].map((vaccine) => ({ vaccine, nextDue: f.next || '' }));
    const problem = vaccineProblem({ rows, dogIds: ids, date: f.d });
    return problem ? { problem: 'Pick a vaccine' } : { events: vaccineEvents({ rows, dogIds: ids, date: f.d, lot: txt(f.lot), remind: f.remind === 'yes' }) };
  }
  if (kind === 'screen') {
    const perDog = f.each === 'yes' ? Object.fromEntries(ids.map((id) => [id, { result: txt(f[`r_${id}`]) }])) : {};
    const tests = [...(f.tests || []), ...(txt(f.testOther) ? [txt(f.testOther)] : [])].map((test) => ({ test, result: txt(f.result), outcome: '', perDog }));
    const problem = screeningProblem({ tests, dogIds: ids, date: f.d });
    return problem ? { problem: 'Pick a test' } : { events: screeningEvents({ tests, dogIds: ids, date: f.d, relatedContactId: f.vet || null }) };
  }
  const care = kind === 'deworm' ? 'preventative' : 'medication';
  const form = { date: f.d, endDate: kind === 'meds' ? f.end || '' : '', details: kind === 'deworm' ? { product: f.product, dose: f.dose } : { drug: f.drug, dose: f.dose, frequency: f.often } };
  const problem = careProblem(care, ids, form);
  return problem ? { problem } : { events: careEvents(care, ids, form) };
}

export function notGaining(rows) {
  const r = weightReport(rows);
  return [...r.lost, ...r.same].map((x) => x.pup);
}

/**
 * What was done for the litter: [{ date, type, title, events }], a type's same-titled entries
 * on one day as one line, newest first. A single pup's own entry stays in its History.
 */
export function careLog(events) {
  const by = new Map();
  for (const e of events) {
    if (e.is_archived || !CARE_TYPES.includes(e.event_type)) continue;
    const key = [e.event_date, e.event_type, e.event_type === 'weight_check' ? '' : e.title, e.event_type === 'weight_check' ? e.details?.time_of_day || '' : ''].join('|');
    if (!by.has(key)) by.set(key, { date: e.event_date, type: e.event_type, title: e.event_type === 'weight_check' ? 'Weighed' : e.title || descriptor(EVENT_TYPES, e.event_type).label, events: [] });
    by.get(key).events.push(e);
  }
  return [...by.values()].filter((g) => new Set(g.events.map((e) => e.subject_id)).size > 1).sort((a, b) => String(b.date).localeCompare(String(a.date)));
}
export { fmtOz };
