// eventSave.js — the rules of adding and changing a HistoryEvent, shared by the old event
// modal (assets/eventForm.js) and the forest look's Add event and Edit event
// (pages/dog-event.js; UI Redesign plan Phase 3, batch B, §5.8). No DOM: a page draws the
// form and asks the questions; this module holds the draft, its defaults, the soft checks
// and the save.
//   - choices:    loadEventChoices(types): her contacts, the shared test vocabulary (Test
//                 Planning Addendum §3) and the values already logged (a show's club and
//                 judge, a test's result) that combobox fields suggest;
//   - the draft:  startDraft({ event, prefill, types, linkedExpense, contacts, today }), then
//                 switchType / setDate / setDone / sourceTyped as she changes it;
//   - checks:     softChecks(draft, ctx) → the questions to ask before saving (a reminder
//                 before the event, a weight below the dog's last, a show result that's off),
//                 each { title, message, confirmLabel, cancelLabel, danger } — never a block;
//   - the save:   saveDraft(draft, ctx) writes the event (or one per ticked target, the
//                 litter-wide and several-dogs cascade), its cost as a linked expense
//                 (expenses.event_id), and tags the related contact with the type's role.
// Stage4.5 Addendum §C3/D1: a span type (boarding, heat_cycle, medication) has an end date;
// a relatedContact type has the contact picker, whose `contactFallback` detail (a typed vet
// name) the picker replaces. Show Tracking Spec §2.4: a field `default` seeds a new event,
// `titleFrom` fills the title until she types her own, `prefill.event_date` seeds the date.
import { HistoryEvent, doneReminderChanges } from './eventRepo.js';
import { TEST_TYPE_FIELDS, testResultSuggestions, carryTestDetails } from './healthTestLog.js';
import { expenseRepo, splitBill } from './expenseRepo.js';
import { contactRepo } from './contactRepo.js';
import { kennelRepo } from './kennelRepo.js';
import { descriptor, EVENT_TYPES, defaultExpenseCategoryFor, TITLE_TRACKS, RELATED_CONTACT_ROLE } from './vocab.js';
import { todayYMD } from './dateUtils.js';

// Detail keys that link an event to another record and aren't form fields.
export const LINK_DETAIL_KEYS = ['sale_id', 'extra_charge_id', 'pickup_slot_id', 'pickup_boarding'];

// Which combobox field on each test-bearing type draws from the shared test vocabulary.
export const TEST_VOCAB_FIELDS = { genetic_test: 'panel_name', breed_specific_test: 'test_name', ofa_pennhip: 'joint' };

// Combobox fields whose suggestions are the distinct values already logged on events of
// the same type (Show Tracking Spec §2.2: a show's club and judge). A test's result field
// is filled the same way, from every test type.
export const LOGGED_VALUE_FIELDS = { show: ['club', 'judge'] };

// Litter-wide weight_check: one weight per ticked puppy; other fields shared.
export const PER_TARGET_CASCADE_FIELDS = { weight_check: ['weight_lbs', 'weight_oz'] };

// The type's `contactFallback` details key (the related contact's plain-text name), or null.
export const fallbackKey = (typeDef) => (typeDef?.relatedContact && typeDef.fields.find((f) => f.contactFallback)?.key) || null;

// A select/combobox option is a plain string or a { value, label } vocab object.
export const optValue = (o) => (o && typeof o === 'object' ? o.value : o);
export const optLabel = (o) => (o && typeof o === 'object' ? o.label : o);

// The label a type's contact picker carries ("Vet", "Handler"), or 'Related contact'.
export const contactLabel = (typeDef) => (typeof typeDef?.relatedContact === 'string' ? typeDef.relatedContact : 'Related contact');

// Show-specific soft checks (Show Tracking Spec §2.3) — questions, never blocks.
export function showSoftIssues(details, eventDate, today = todayYMD()) {
  const issues = [];
  const pts = details.points === '' || details.points == null ? null : Number(details.points);
  const track = TITLE_TRACKS.find((t) => t.value === details.points_toward);
  const perShowMax = track?.perShowMax ?? 5;
  if (pts != null && pts > perShowMax) issues.push(`${pts} points is more than the ${perShowMax} per show ${track ? track.organization : 'AKC'} allows — only ${perShowMax} will count.`);
  if (pts > 0 && details.entry_status !== 'shown') issues.push('Points are recorded but the entry status isn\'t "Shown" — they won\'t count until it is.');
  if ((details.placement || pts != null) && eventDate && eventDate > today) issues.push('Results are filled in for a show that hasn\'t happened yet.');
  if (pts > 0 && !details.points_toward) issues.push('Points are recorded with no "Points toward" title — they won\'t count toward any track.');
  return issues;
}

// --- Weight-check regression guard -------------------------------------------------------
// A weight below the dog's previous weigh-in is a soft warning (a puppy losing weight is
// worth a second look), never a block. Weights compare as total ounces (lbs×16 + oz).
export function weightTotalOz(details) {
  if (!details) return null;
  const lbs = details.weight_lbs;
  const oz = details.weight_oz;
  const hasLbs = lbs !== '' && lbs != null && Number.isFinite(Number(lbs));
  const hasOz = oz !== '' && oz != null && Number.isFinite(Number(oz));
  if (!hasLbs && !hasOz) return null;
  return (hasLbs ? Number(lbs) : 0) * 16 + (hasOz ? Number(oz) : 0);
}
export function fmtWeight(details) {
  const lbs = (details?.weight_lbs ?? '') !== '' ? Number(details.weight_lbs) : 0;
  const oz = (details?.weight_oz ?? '') !== '' ? Number(details.weight_oz) : 0;
  const t = String(details?.time_of_day || '').toUpperCase();
  return `${lbs} lb ${oz} oz${t ? ` ${t}` : ''}`;
}
// A weigh-in's place in its day: AM (0) before PM (1); a blank time sits between, so it
// never mis-sorts a real AM/PM.
export function timeRank(details) {
  const t = String(details?.time_of_day || '').toUpperCase();
  return t === 'PM' ? 1 : (t === 'AM' ? 0 : 0.5);
}
// A total order over a dog's weigh-ins: date, then AM-before-PM, then capture time.
export const weighKey = (ev) => ({ date: ev.event_date || '', rank: timeRank(ev.details), created: ev.created_at || '' });
export function keyCmp(a, b) {
  if (a.date !== b.date) return a.date < b.date ? -1 : 1;
  if (a.rank !== b.rank) return a.rank - b.rank;
  if (a.created !== b.created) return a.created < b.created ? -1 : 1;
  return 0;
}
// The dog's weigh-in (with a real weight) just before `newKey`, not the event being edited.
export async function findPriorWeighIn(dogId, newKey, excludeId) {
  const evs = await HistoryEvent.getForSubject('dog', dogId);
  let best = null, bestKey = null;
  for (const e of evs) {
    if (e.event_type !== 'weight_check' || e.id === excludeId) continue;
    if (weightTotalOz(e.details) == null) continue;
    const k = weighKey(e);
    if (keyCmp(k, newKey) >= 0) continue;
    if (!bestKey || keyCmp(k, bestKey) > 0) { best = e; bestKey = k; }
  }
  return best;
}

// --- choices -----------------------------------------------------------------------------
/** Her contacts, the test vocabulary and logged values for `types` (EVENT_TYPES rows). */
export async function loadEventChoices(types) {
  const [contacts, kennelVocab, seenTokens] = await Promise.all([
    contactRepo.getAll({ includeArchived: true }),
    kennelRepo.getVocabulary(),
    HistoryEvent.getTestTokens()
  ]);
  const testVocabulary = [];
  const seen = new Set();
  for (const t of [...kennelVocab, ...seenTokens]) {
    const k = t.toLowerCase();
    if (seen.has(k)) continue;
    seen.add(k);
    testVocabulary.push(t);
  }
  // `${type}.${key}` → the values already logged there.
  const loggedValues = new Map();
  await Promise.all(Object.entries(LOGGED_VALUE_FIELDS)
    .filter(([type]) => types.some((t) => t.value === type))
    .flatMap(([type, keys]) => keys.map(async (key) => {
      loggedValues.set(`${type}.${key}`, await HistoryEvent.getDetailValues(type, key));
    })));
  // A test's result field: the usual results plus every result she's typed on any test type.
  if (types.some((t) => TEST_TYPE_FIELDS[t.value])) {
    const results = testResultSuggestions(await HistoryEvent.getTestResultValues());
    for (const [type, f] of Object.entries(TEST_TYPE_FIELDS)) loggedValues.set(`${type}.${f.result}`, results);
  }
  return { contacts, testVocabulary, loggedValues };
}

/** A field's suggestions: the test vocabulary, values already logged, or its own options. */
export function fieldSuggestions(typeDef, f, { testVocabulary = [], loggedValues = new Map() } = {}) {
  if (TEST_VOCAB_FIELDS[typeDef.value] === f.key) return testVocabulary;
  return loggedValues.get(`${typeDef.value}.${f.key}`) || f.options || [];
}

/** The fields a form shows for a type: its own, less the contact picker's typed fallback. */
export function formFields(typeDef) {
  const fb = fallbackKey(typeDef);
  return (typeDef.fields || []).filter((f) => f.key !== fb);
}

// --- the draft ---------------------------------------------------------------------------
/**
 * A draft to edit: from the event being changed, or from a prefill (a nudge, a planned
 * test, Today's "Log new") for a new one. `linkedExpense` is the event's cost row.
 */
export function startDraft({ event = null, prefill = null, types = [], linkedExpense = null, contacts = [], today = todayYMD() } = {}) {
  const type = event?.event_type || prefill?.event_type || types[0]?.value || 'note';
  const draft = {
    event_type: type,
    event_date: event?.event_date || prefill?.event_date || today,
    event_end_date: event?.event_end_date || prefill?.event_end_date || '',
    related_contact_id: event?.related_contact_id || prefill?.related_contact_id || '',
    title: event?.title || prefill?.title || '',
    details: { ...(event?.details || prefill?.details || {}) },
    reminder_date: event?.reminder_date || '',
    // Done or still to do (instant types only): follows the date until she sets it.
    is_done: event ? (event.is_done ?? (event.event_date || '') <= today) : null,
    doneTouched: false,
    cost: linkedExpense?.amount ?? '',
    expenseCategory: linkedExpense?.category || defaultExpenseCategoryFor(type),
    notes: event?.notes || '',
    perTargetDetails: {},
    isEdit: Boolean(event)
  };
  if (draft.is_done == null) draft.is_done = draft.event_date <= today;
  // A vet typed as plain text preselects the contact of that name, so saving links it.
  const fb = fallbackKey(descriptor(EVENT_TYPES, draft.event_type));
  const name = fb ? String(draft.details[fb] || '').trim().toLowerCase() : '';
  if (name && !draft.related_contact_id) {
    const matches = contacts.filter((c) => (c.name || '').trim().toLowerCase() === name);
    const hit = matches.find((c) => !c.is_archived) || matches[0];
    if (hit) draft.related_contact_id = hit.id;
  }
  applyFieldDefaults(draft);
  draft.lastAutoTitle = draft.details[descriptor(EVENT_TYPES, draft.event_type).titleFrom] ?? null;
  return draft;
}

/** A field's `default` seeds a new event only, where the draft has no value. */
export function applyFieldDefaults(draft) {
  if (draft.isEdit) return draft;
  for (const f of descriptor(EVENT_TYPES, draft.event_type).fields || []) {
    if (f.default !== undefined && (draft.details[f.key] ?? '') === '') draft.details[f.key] = f.default;
  }
  return draft;
}

/** Changing the type: an empty title takes the type's name; the cost category follows unless she chose one. */
export function switchType(draft, type) {
  const prevDefault = defaultExpenseCategoryFor(draft.event_type);
  // A health test keeps its name and result under the new type's fields.
  draft.details = carryTestDetails(draft.details, draft.event_type, type);
  draft.event_type = type;
  if (!draft.title) draft.title = descriptor(EVENT_TYPES, type).label;
  if (draft.expenseCategory === prevDefault) draft.expenseCategory = defaultExpenseCategoryFor(type);
  applyFieldDefaults(draft);
  return draft;
}

/** A new date: Done follows it (today or earlier is done) until she sets Done herself. */
export function setDate(draft, date, today = todayYMD()) {
  draft.event_date = date;
  if (!draft.doneTouched) draft.is_done = (date || '') <= today;
  return draft;
}
export function setDone(draft, done) {
  draft.doneTouched = true;
  draft.is_done = Boolean(done);
  return draft;
}

/** Typing in the type's `titleFrom` field rewrites a title she hasn't written herself. */
export function sourceTyped(draft) {
  const typeDef = descriptor(EVENT_TYPES, draft.event_type);
  if (!typeDef.titleFrom) return draft;
  const cur = String(draft.title || '').trim();
  if (cur && cur !== typeDef.label && cur !== draft.lastAutoTitle) return draft;
  draft.lastAutoTitle = String(draft.details[typeDef.titleFrom] ?? '').trim();
  draft.title = draft.lastAutoTitle || typeDef.label;
  return draft;
}

/**
 * The details as saved: link keys ride through unchanged, the typed vet name only while no
 * contact is linked, blanks dropped, a number field as a number.
 */
export function cleanDetails(draft) {
  const typeDef = descriptor(EVENT_TYPES, draft.event_type);
  const fb = fallbackKey(typeDef);
  const out = {};
  for (const k of LINK_DETAIL_KEYS) if (draft.details[k]) out[k] = draft.details[k];
  if (fb && draft.details[fb] && !draft.related_contact_id) out[fb] = draft.details[fb];
  for (const f of formFields(typeDef)) {
    const raw = draft.details[f.key];
    const v = typeof raw === 'string' ? raw.trim() : raw;
    if (v === '' || v == null) continue;
    out[f.key] = f.type === 'number' ? Number(v) : v;
  }
  return out;
}

// --- checks ------------------------------------------------------------------------------
/**
 * The questions to ask before saving, in order: [{ title, message, confirmLabel,
 * cancelLabel, danger }]. ctx: { subjectType, subjectId, event, cascade: [{ id, label }] }.
 */
export async function softChecks(draft, { subjectType, subjectId, event = null, cascade = null, today = todayYMD() } = {}) {
  const out = [];
  if (draft.reminder_date && draft.event_date && draft.reminder_date < draft.event_date) {
    out.push({ title: 'Reminder is before the event date', message: 'Reminder date is before the event date. Save anyway?', confirmLabel: 'Save anyway', cancelLabel: 'Cancel' });
  }
  if (draft.event_type === 'weight_check' && subjectType === 'dog') {
    const details = cleanDetails(draft);
    const targets = cascade
      ? cascade.map((t) => ({ id: t.id, details: { ...details, ...(draft.perTargetDetails[t.id] || {}) }, label: t.label || 'This puppy' }))
      : [{ id: subjectId, details, label: 'This dog' }];
    // A new entry sorts after any same-day weigh-in (its capture time is "now").
    const newCreated = event ? (event.created_at || '~~~~~~') : '~~~~~~';
    const drops = [];
    for (const t of targets) {
      const newOz = weightTotalOz(t.details);
      if (newOz == null) continue;
      const prior = await findPriorWeighIn(t.id, { date: draft.event_date || '', rank: timeRank(t.details), created: newCreated }, event ? event.id : null);
      if (prior && newOz < weightTotalOz(prior.details)) {
        drops.push(`• ${t.label}: ${fmtWeight(t.details)} — down from ${fmtWeight(prior.details)}${prior.event_date ? ` on ${prior.event_date}` : ''}`);
      }
    }
    if (drops.length) {
      const many = drops.length > 1;
      out.push({
        title: `Weight decreased${many ? ` (${drops.length} dogs)` : ''}`,
        message: `${many ? 'These weigh-ins are' : 'This weigh-in is'} below the previous weight for the same dog:\n\n${drops.join('\n')}\n\nSave anyway?`,
        confirmLabel: 'Save anyway', cancelLabel: 'Go back', danger: true
      });
    }
  }
  if (draft.event_type === 'show') {
    const issues = showSoftIssues(cleanDetails(draft), draft.event_date, today);
    if (issues.length) out.push({ title: 'Check this show result', message: `${issues.map((m) => `• ${m}`).join('\n')}\n\nSave anyway?`, confirmLabel: 'Save anyway', cancelLabel: 'Go back' });
  }
  return out;
}

// --- the save ----------------------------------------------------------------------------
/**
 * Write the draft. ctx: { subjectType, subjectId, event (when editing), linkedExpense,
 * cascade: [ids] (a new event for each instead of subjectId), splitCost (the cost is one
 * bill for all of them: each gets an even share; without it, each gets the cost whole) }. → the saved event (or
 * events, for a cascade). Throws an Error with a message she can read.
 */
export async function saveDraft(draft, { subjectType, subjectId, event = null, linkedExpense = null, cascade = null, splitCost = false } = {}) {
  if (cascade && !cascade.length) throw new Error('Select at least one to apply this event to.');
  if (!draft.event_date) throw new Error('A date is needed.');
  const typeDef = descriptor(EVENT_TYPES, draft.event_type);
  if (typeDef.duration === 'span' && draft.event_end_date && draft.event_end_date < draft.event_date) throw new Error('The end date is before the start.');
  const amount = draft.cost === '' || draft.cost == null ? null : Number(draft.cost);
  if (amount != null && !Number.isFinite(amount)) throw new Error('Cost must be a number.');
  const details = cleanDetails(draft);
  const base = {
    subject_type: subjectType,
    event_type: draft.event_type,
    event_date: draft.event_date,
    event_end_date: typeDef.duration === 'span' ? draft.event_end_date || null : null,
    related_contact_id: typeDef.relatedContact ? draft.related_contact_id || null : null,
    title: String(draft.title || '').trim() || typeDef.label,
    details,
    reminder_date: draft.reminder_date || null,
    notes: draft.notes || ''
  };
  if (typeDef.duration === 'instant') {
    base.is_done = Boolean(draft.is_done);
    // Ticking Done on a to-do clears its heads-up reminder, as marking it done from Today
    // does — unless she set that reminder in this same save.
    if (event && draft.is_done && event.is_done !== true && (event.reminder_date || null) === base.reminder_date) {
      Object.assign(base, doneReminderChanges({ ...event, event_date: base.event_date }));
    }
  }
  const category = draft.expenseCategory || defaultExpenseCategoryFor(draft.event_type);
  let saved;
  if (cascade) {
    const perKeys = PER_TARGET_CASCADE_FIELDS[draft.event_type] || [];
    saved = await Promise.all(cascade.map((id) => HistoryEvent.create({
      ...base, subject_id: id,
      details: perKeys.length ? { ...details, ...(draft.perTargetDetails[id] || {}) } : details
    })));
    if (amount != null) {
      const shares = splitCost ? splitBill(amount, saved.length) : saved.map(() => amount);
      await Promise.all(saved.map((ev, i) => expenseRepo.createForEvent({ ...ev, subject_type: subjectType, subject_id: ev.subject_id, event_date: draft.event_date }, { amount: shares[i], category })));
    }
  } else {
    const payload = { ...base, subject_id: subjectId };
    saved = event ? await HistoryEvent.update(event.id, payload) : await HistoryEvent.create(payload);
    // The cost is the linked ledger row: upserted when there's a cost, removed when cleared.
    if (amount != null) {
      if (linkedExpense) {
        await expenseRepo.update(linkedExpense.id, { amount, category, expense_date: draft.event_date, subject_type: subjectType, subject_id: subjectId });
      } else {
        await expenseRepo.createForEvent({ ...saved, subject_type: subjectType, subject_id: subjectId, event_date: draft.event_date }, { amount, category });
      }
    } else if (linkedExpense) {
      await expenseRepo.hardDelete(linkedExpense.id);
    }
  }
  // Tag the related contact with this type's role (a show's handler, a vet).
  const role = RELATED_CONTACT_ROLE[draft.event_type];
  if (role && base.related_contact_id) await contactRepo.ensureType(base.related_contact_id, role);
  return saved;
}

/**
 * An address's prefill for a new event (Today's due-outs and reminders, Kels, the nudges):
 * logEvent=<type>, logDate=, logTitle=, logEnd=, logContact=, logDetails=<JSON object of
 * strings and numbers>. Null when there's no logEvent.
 */
export function prefillFromParams(params) {
  const type = params.get('logEvent');
  if (!type) return null;
  const ymd = (v) => (v && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : null);
  const prefill = { event_type: type };
  if (ymd(params.get('logDate'))) prefill.event_date = params.get('logDate');
  if (params.get('logTitle')) prefill.title = params.get('logTitle');
  if (ymd(params.get('logEnd'))) prefill.event_end_date = params.get('logEnd');
  if (params.get('logContact')) prefill.related_contact_id = params.get('logContact');
  try {
    const raw = JSON.parse(params.get('logDetails') || 'null');
    if (raw && typeof raw === 'object' && !Array.isArray(raw)) {
      prefill.details = Object.fromEntries(Object.entries(raw).filter(([, v]) => typeof v === 'string' || typeof v === 'number'));
    }
  } catch { /* a malformed logDetails opens without detail prefill */ }
  return prefill;
}

/** Saving a "Log new" from Today's reminder dismisses that reminder (same subject and type). */
export async function dismissSourceReminder(fromReminder, { subjectType, subjectId, eventType }) {
  if (!fromReminder) return;
  const source = await HistoryEvent.getById(fromReminder);
  if (source && source.subject_type === subjectType && source.subject_id === subjectId
    && source.event_type === eventType && !source.reminder_dismissed) {
    await HistoryEvent.dismissReminder(source.id);
  }
}
