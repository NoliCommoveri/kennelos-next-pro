// eventForm.js — modal form for creating/editing a HistoryEvent. Picks the
// type-specific short form from the EVENT_TYPES catalog (Build Brief B1) so
// `details` stays structured, not a free-text dumping ground.
//
// Stage4.5 Addendum §C3/D1: a `span`-duration type (boarding, heat_cycle,
// medication) also shows the plain `event_end_date` field, and a
// `relatedContact: true` type (boarding, placement) shows a top-level Contact
// picker — the canonical events.related_contact_id FK, never a `details` field.
// A string `relatedContact` (show: 'Handler', vet_visit/surgery: 'Vet') is the
// picker's label. A `contactFallback` detail field (the vet's plain-text name)
// is hidden here: the picker replaces it, a matching contact is preselected, and
// it's dropped on save once a contact is linked (vocab.js EVENT_TYPES).
//
// Generic descriptor extensions (Show Tracking Spec §2.4) — none is show-specific
// in the code: select/combobox options may be { value, label } vocab objects;
// a field `default` seeds a NEW event's empty detail; `titleFrom` auto-fills the
// title from a details field until the user types their own; and
// `prefill.event_date` seeds a new event's date.
import { HistoryEvent } from '../data/eventRepo.js';
import { expenseRepo, splitBill } from '../data/expenseRepo.js';
import { eventTypesFor, descriptor, EVENT_TYPES, EXPENSE_CATEGORIES, CONTACT_TYPE, RELATED_CONTACT_ROLE } from '../data/vocab.js';
import {
  TEST_VOCAB_FIELDS, PER_TARGET_CASCADE_FIELDS, LINK_DETAIL_KEYS, fallbackKey, optValue, optLabel,
  loadEventChoices, startDraft, switchType, setDate, setDone, sourceTyped, softChecks, saveDraft,
  prefillFromParams, dismissSourceReminder
} from '../data/eventSave.js';
import { esc, todayYMD, param, confirmModal } from './ui.js';
import { attachNewContactButton } from './contactPicker.js';

// The form's rules (the draft, defaults, soft checks, the save and its linked expense) are
// data/eventSave.js, shared with the forest look's Add event and Edit event.

// Open the modal. opts: { subjectType, subjectId, event?, prefill?, onSaved, onCancel? }
// If `event` is provided we're editing; otherwise creating. `prefill` seeds a
// NEW event's draft (event_type/related_contact_id/title/details) — used by the
// soft-suggestion prompts (Stage4.5 Addendum §C6/§D4: StudService→boarding,
// Litter→grow-out, Sale→placement). It's a one-time seed, never a stored link
// back to whatever triggered it.
//
// `cascadeTargets` (optional): [{ id, label }] — when present, this is a
// litter-wide "log for the whole litter" entry (Enhancements Batch #3). Instead
// of writing one event for `subjectId`, an "Apply to" checkbox list lets the
// user pick which targets get the SAME payload, and save writes one independent
// Event per checked target (no cascade record, no stored link between them).
// `subjectId` is unused in this mode. The single-subject path is unchanged.
// `cascadeSelected` (ids) ticks only those at first (default: all);
// `cascadeTitle` heads the form (the Dogs page's "Log events for several dogs").

export async function openEventForm(opts) {
  const { subjectType, subjectId, event = null, prefill = null, cascadeTargets = null, cascadeSelected = null, cascadeTitle = 'Log event for whole litter', onSaved, onCancel } = opts;
  const types = eventTypesFor(subjectType);
  const isEdit = !!event;
  const isCascade = !isEdit && !!cascadeTargets?.length;
  const cascadeChecked = new Set(cascadeTargets ? (cascadeSelected || cascadeTargets.map((t) => t.id)) : []);

  const { contacts, testVocabulary, loggedValues } = await loadEventChoices(types);
  // The Cost field writes the event's linked ledger row (expenses.event_id).
  const linkedExpense = isEdit ? await expenseRepo.getOneByEvent(event.id) : null;
  const draft = startDraft({ event, prefill, types, linkedExpense, contacts, today: todayYMD() });

  const overlay = document.createElement('div');
  overlay.className = 'modal-overlay';
  overlay.innerHTML = `<div class="modal" id="ef-modal" role="dialog" aria-modal="true"></div>`;
  const modal = overlay.querySelector('.modal');
  document.body.appendChild(overlay);

  function renderField(typeDef, f) {
    const v = draft.details[f.key] ?? '';
    if (f.type === 'textarea') {
      return `<div class="field field-wide"><label>${esc(f.label)}</label><textarea data-detail="${esc(f.key)}">${esc(v)}</textarea></div>`;
    }
    if (f.type === 'combobox') {
      const isTestField = TEST_VOCAB_FIELDS[typeDef.value] === f.key;
      const dlId = `ef-dl-${f.key}`;
      const logged = loggedValues.get(`${typeDef.value}.${f.key}`);
      const source = isTestField ? testVocabulary : logged || f.options || [];
      const opts = source.map((o) => `<option value="${esc(optValue(o))}">${optLabel(o) !== optValue(o) ? esc(optLabel(o)) : ''}</option>`).join('');
      return `<div class="field"><label>${esc(f.label)}</label><input data-detail="${esc(f.key)}" type="text" list="${dlId}" value="${esc(v)}"><datalist id="${dlId}">${opts}</datalist></div>`;
    }
    if (f.type === 'select') {
      const opts = (f.options || []).map((o) => `<option value="${esc(optValue(o))}"${optValue(o) === v ? ' selected' : ''}>${esc(optLabel(o))}</option>`).join('');
      return `<div class="field"><label>${esc(f.label)}</label><select data-detail="${esc(f.key)}"><option value="">${esc(f.blankLabel || '— select —')}</option>${opts}</select></div>`;
    }
    const inputType = f.type === 'number' ? 'number' : f.type === 'date' ? 'date' : 'text';
    const stepAttr = f.type === 'number' && f.step ? ` step="${esc(f.step)}"` : '';
    return `<div class="field"><label>${esc(f.label)}</label><input data-detail="${esc(f.key)}" type="${inputType}"${stepAttr} value="${esc(v)}"></div>`;
  }

  function perTargetFieldHtml(target, f) {
    const v = draft.perTargetDetails[target.id]?.[f.key] ?? '';
    const stepAttr = f.step ? ` step="${esc(f.step)}"` : '';
    return `<div class="field"><label>${esc(target.label)} — ${esc(f.label)}</label>
      <input data-cascade-detail="${esc(f.key)}" data-cascade-id="${esc(target.id)}" type="number"${stepAttr} value="${esc(v)}"></div>`;
  }

  function detailFieldsHtml(typeDef) {
    const perTargetKeys = isCascade ? (PER_TARGET_CASCADE_FIELDS[typeDef.value] || []) : [];
    const fb = fallbackKey(typeDef);
    if (fb) typeDef = { ...typeDef, fields: typeDef.fields.filter((f) => f.key !== fb) };
    if (!typeDef.fields.length) return '<p class="faint" style="margin:0;">No extra fields for this type — use the title and notes.</p>';
    if (!perTargetKeys.length) {
      return `<div class="form-grid">` + typeDef.fields.map((f) => renderField(typeDef, f)).join('') + `</div>`;
    }
    const sharedFields = typeDef.fields.filter((f) => !perTargetKeys.includes(f.key));
    const perTargetFieldDefs = typeDef.fields.filter((f) => perTargetKeys.includes(f.key));
    const sharedHtml = sharedFields.length
      ? `<div class="form-grid">` + sharedFields.map((f) => renderField(typeDef, f)).join('') + `</div>` : '';
    const checkedTargets = cascadeTargets.filter((t) => cascadeChecked.has(t.id));
    const perTargetHtml = checkedTargets.length
      ? `<div class="form-grid" style="margin-top:10px;">` + checkedTargets.map((t) =>
          perTargetFieldDefs.map((f) => perTargetFieldHtml(t, f)).join('')).join('') + `</div>`
      : '<p class="faint" style="margin-top:10px;">Select at least one above to enter its weight.</p>';
    return sharedHtml + perTargetHtml;
  }

  // Under Total cost, when logging for several: what each one's share comes to.
  function splitHint() {
    const count = cascadeChecked.size;
    const total = Number(draft.cost);
    if (count < 2 || !(total > 0)) return 'The whole bill, split evenly between them (leave blank for none).';
    const shares = splitBill(total, count);
    return `Split evenly: ${shares[0] === shares[count - 1] ? '' : 'about '}$${shares[0].toFixed(2)} each for ${count}.`;
  }

  // With a role (a vet, a handler), contacts already carrying it are listed
  // first in their own group; everyone else stays pickable below.
  function contactOptions(current, role, label) {
    const opt = (c) => `<option value="${esc(c.id)}"${c.id === current ? ' selected' : ''}>${esc(c.name)}${c.is_archived ? ' (archived)' : ''}</option>`;
    if (!role) return `<option value="">— none —</option>` + contacts.map(opt).join('');
    const hasRole = (c) => (c.contact_type || []).includes(role);
    const tagged = contacts.filter(hasRole);
    const rest = contacts.filter((c) => !hasRole(c));
    return `<option value="">— none —</option>`
      + (tagged.length ? `<optgroup label="${esc(label)}s">${tagged.map(opt).join('')}</optgroup>` : '')
      + (rest.length ? `<optgroup label="${tagged.length ? 'Other contacts' : 'Contacts'}">${rest.map(opt).join('')}</optgroup>` : '');
  }

  function relatedContactFieldHtml(typeDef) {
    const label = typeof typeDef.relatedContact === 'string' ? typeDef.relatedContact : 'Related contact';
    const role = RELATED_CONTACT_ROLE[typeDef.value] || null;
    const roleLabel = role ? (CONTACT_TYPE.find((t) => t.value === role)?.label || role) : '';
    const fb = fallbackKey(typeDef);
    const legacy = fb && !draft.related_contact_id ? String(draft.details[fb] || '').trim() : '';
    const hint = legacy
      ? `Recorded as “${legacy}” — pick their contact, or ＋ New to add them, to link it.`
      : role
        ? `Pick from your contacts, or ＋ New to add one. They're tagged ${roleLabel} automatically.`
        : 'The person or kennel on the other side of this event.';
    return `<div class="field"><label>${esc(label)}</label>
          <select id="ef-related-contact">${contactOptions(draft.related_contact_id, role, label)}</select>
          <span class="field-hint">${esc(hint)}</span></div>`;
  }

  function render() {
    const typeDef = descriptor(EVENT_TYPES, draft.event_type);
    // Editing an event whose type this edition doesn't offer (e.g. a Pro `show`
    // restored into Lite) keeps its own type in the picker rather than
    // silently displaying the first option.
    const pickable = types.some((t) => t.value === draft.event_type) ? types : [...types, typeDef];
    const typeOptions = [...pickable].sort((a, b) => a.label.localeCompare(b.label, undefined, { sensitivity: 'base' })).map((t) =>
      `<option value="${esc(t.value)}"${t.value === draft.event_type ? ' selected' : ''}>${esc(t.label)}</option>`).join('');
    const isSpan = typeDef.duration === 'span';
    modal.innerHTML = `
      <div class="row-between" style="margin-bottom:12px;">
        <h2 style="margin:0;">${isEdit ? 'Edit event' : isCascade ? esc(cascadeTitle) : 'Add event'}</h2>
        <button class="btn btn-sm" data-act="cancel">✕</button>
      </div>
      ${isCascade ? `<div class="field field-wide" style="margin-bottom:14px;">
        <label>Apply to</label>
        ${cascadeTargets.map((t) => `<label class="check-inline" style="display:block; margin:4px 0;">
          <input type="checkbox" data-cascade-target="${esc(t.id)}"${cascadeChecked.has(t.id) ? ' checked' : ''}> ${esc(t.label)}
        </label>`).join('')}
      </div>` : ''}
      <div class="form-grid">
        <div class="field"><label>Type <span class="req">*</span></label>
          <select id="ef-type">${typeOptions}</select></div>
        <div class="field"><label>${isSpan ? 'Start date' : 'Date'} <span class="req">*</span></label>
          <input id="ef-date" type="date" value="${esc(draft.event_date)}">
          ${isSpan ? '<span class="field-hint">Future dates are allowed (e.g. a scheduled surgery).</span>' : `<label class="check-inline" style="margin-top:6px;"><input id="ef-done" type="checkbox"${draft.is_done ? ' checked' : ''}> Done</label>
          <span class="field-hint">Untick for something still to do: it stays on Today until it's done.</span>`}</div>
        ${isSpan ? `<div class="field"><label>End date</label>
          <input id="ef-end-date" type="date" value="${esc(draft.event_end_date)}">
          <span class="field-hint">Leave blank for an open-ended/ongoing stay.</span></div>` : ''}
        <div class="field field-wide"><label>Title <span class="req">*</span></label>
          <input id="ef-title" type="text" value="${esc(draft.title)}" placeholder="Short summary shown in the timeline"></div>
        ${typeDef.relatedContact ? relatedContactFieldHtml(typeDef) : ''}
      </div>
      <h2 style="font-size:15px;">${esc(typeDef.label)} details</h2>
      <div id="ef-details">${detailFieldsHtml(typeDef)}</div>
      <div class="form-grid" style="margin-top:14px;">
        <div class="field"><label>Reminder date</label><input id="ef-reminder" type="date" value="${esc(draft.reminder_date)}"></div>
        <div class="field"><label>${isCascade ? 'Total cost' : 'Cost'}</label><input id="ef-cost" type="number" step="0.01" min="0" value="${esc(draft.cost)}">
          <span class="field-hint" id="ef-cost-hint">${isCascade ? esc(splitHint()) : `Logged to Financials against this ${esc(subjectType)}${linkedExpense ? '' : ' (leave blank for none)'}.`}</span></div>
        <div class="field"><label>Cost category</label>
          <select id="ef-cost-category">${EXPENSE_CATEGORIES.map((c) => `<option value="${esc(c.value)}"${c.value === draft.expenseCategory ? ' selected' : ''}>${esc(c.label)}</option>`).join('')}</select></div>
        <div class="field field-wide"><label>Notes</label><textarea id="ef-notes">${esc(draft.notes)}</textarea></div>
      </div>
      <div id="ef-error"></div>
      <div class="form-actions">
        <button class="btn btn-primary" data-act="save">Save event</button>
        <button class="btn" data-act="cancel">Cancel</button>
      </div>`;

    const doneEl = modal.querySelector('#ef-done');
    doneEl?.addEventListener('change', () => setDone(draft, doneEl.checked));
    modal.querySelector('#ef-date').addEventListener('change', (e) => {
      setDate(draft, e.target.value, todayYMD());
      if (doneEl) doneEl.checked = draft.is_done;
    });
    modal.querySelector('#ef-type').addEventListener('change', (e) => {
      captureInputs();
      switchType(draft, e.target.value);
      render();
    });
    if (typeDef.titleFrom) {
      const srcEl = modal.querySelector(`[data-detail="${typeDef.titleFrom}"]`);
      const titleEl = modal.querySelector('#ef-title');
      srcEl?.addEventListener('input', () => {
        draft.title = titleEl.value.trim();
        draft.details[typeDef.titleFrom] = srcEl.value;
        sourceTyped(draft);
        titleEl.value = draft.title;
      });
    }
    const relatedContactEl = modal.querySelector('#ef-related-contact');
    if (relatedContactEl) {
      const fb = fallbackKey(typeDef);
      attachNewContactButton(relatedContactEl, {
        defaultType: RELATED_CONTACT_ROLE[typeDef.value] || '',
        defaultName: fb ? String(draft.details[fb] || '').trim() : '',
        onCreated: (contact) => { contacts.push(contact); draft.related_contact_id = contact.id; }
      });
      // Once a contact is picked, the "Recorded as …" note no longer applies.
      if (fb) relatedContactEl.addEventListener('change', () => {
        const hintEl = relatedContactEl.parentElement.querySelector('.field-hint');
        if (hintEl && relatedContactEl.value) hintEl.textContent = 'Linked. Saving replaces the typed name with this contact.';
      });
    }
    if (isCascade) {
      const showSplit = () => { modal.querySelector('#ef-cost-hint').textContent = splitHint(); };
      modal.querySelector('#ef-cost').addEventListener('input', (e) => { draft.cost = e.target.value; showSplit(); });
      modal.querySelectorAll('[data-cascade-target]').forEach((cb) => {
        cb.addEventListener('change', (e) => {
          captureInputs();
          const id = e.target.dataset.cascadeTarget;
          if (e.target.checked) cascadeChecked.add(id); else cascadeChecked.delete(id);
          // Only re-render when the current type has per-target fields (their
          // rows track which puppies are checked); other types' shared fields
          // don't depend on the checked set, so skip the redraw for those.
          if (PER_TARGET_CASCADE_FIELDS[draft.event_type]?.length) render(); else showSplit();
        });
      });
    }
    modal.querySelector('[data-act="save"]').addEventListener('click', save);
    modal.querySelectorAll('[data-act="cancel"]').forEach((b) => b.addEventListener('click', close));
  }

  function captureInputs() {
    draft.event_date = modal.querySelector('#ef-date').value;
    const endEl = modal.querySelector('#ef-end-date');
    draft.event_end_date = endEl ? endEl.value : '';
    const contactEl = modal.querySelector('#ef-related-contact');
    draft.related_contact_id = contactEl ? contactEl.value : '';
    draft.title = modal.querySelector('#ef-title').value.trim();
    draft.reminder_date = modal.querySelector('#ef-reminder').value;
    draft.cost = modal.querySelector('#ef-cost').value;
    draft.expenseCategory = modal.querySelector('#ef-cost-category').value;
    draft.notes = modal.querySelector('#ef-notes').value;
    // The hidden contactFallback name isn't an input — carry it over, but only
    // while no contact is linked (a linked vet replaces the typed name).
    const fb = fallbackKey(descriptor(EVENT_TYPES, draft.event_type));
    const fallbackName = fb ? draft.details[fb] : undefined;
    // A training stay's link to its sale and extra (Family Requests plan §6) isn't
    // an input either: it rides through an edit unchanged.
    const links = Object.fromEntries(LINK_DETAIL_KEYS.filter((k) => draft.details[k]).map((k) => [k, draft.details[k]]));
    draft.details = { ...links };
    if (fallbackName && !draft.related_contact_id) draft.details[fb] = fallbackName;
    modal.querySelectorAll('[data-detail]').forEach((el) => {
      const val = el.value.trim();
      if (val !== '') draft.details[el.dataset.detail] = el.type === 'number' ? Number(val) : val;
    });
    modal.querySelectorAll('[data-cascade-detail]').forEach((el) => {
      const id = el.dataset.cascadeId;
      const key = el.dataset.cascadeDetail;
      const val = el.value.trim();
      draft.perTargetDetails[id] = draft.perTargetDetails[id] || {};
      if (val !== '') draft.perTargetDetails[id][key] = Number(val);
      else delete draft.perTargetDetails[id][key];
    });
  }

  function showError(msg) {
    modal.querySelector('#ef-error').innerHTML = `<div class="inline-error">${esc(msg)}</div>`;
  }

  // Guards against a rapid double-tap/double-click firing save() twice before
  // the first call's await chain has a chance to disable anything itself —
  // each call would otherwise run to completion independently, e.g. creating
  // two events (or, on a litter-wide cascade, two per puppy) from one tap.
  async function save() {
    const btn = modal.querySelector('[data-act="save"]');
    if (btn?.disabled) return;
    if (btn) btn.disabled = true;
    try {
      await doSave();
    } finally {
      if (btn) btn.disabled = false;
    }
  }

  async function doSave() {
    captureInputs();
    const cascade = isCascade ? [...cascadeChecked] : null;
    if (cascade && !cascade.length) { showError('Select at least one to apply this event to.'); return; }
    const checks = await softChecks(draft, {
      subjectType, subjectId, event,
      cascade: cascade && cascade.map((id) => ({ id, label: cascadeTargets.find((t) => t.id === id)?.label }))
    });
    for (const q of checks) if (!(await confirmModal(q))) return;
    try {
      const saved = await saveDraft(draft, { subjectType, subjectId, event, linkedExpense, cascade, splitCost: isCascade });
      close();
      onSaved?.(saved);
    } catch (e) {
      showError(e.message || String(e));
    }
  }

  function close() {
    overlay.remove();
    document.removeEventListener('keydown', onKey);
  }
  function onKey(e) { if (e.key === 'Escape') { close(); onCancel?.(); } }

  overlay.addEventListener('click', (e) => { if (e.target === overlay) { close(); onCancel?.(); } });
  document.addEventListener('keydown', onKey);
  render();
}

// Today's due-out/reminder rows deep-link here via two query params (no
// standalone event page exists — Event is polymorphic, so it's always opened
// from its subject's own page): `openEvent=<id>` opens that exact event in
// edit mode (a due-out — the row IS the event); `logEvent=<event_type>` opens
// a fresh event of that type (a reminder — nudging the NEXT occurrence, not
// re-editing the one that fired it). Call once, after the subject page has
// loaded its record; a no-op if neither param is present.
//
// A `logEvent` link may also carry `logDate=<YYYY-MM-DD>`, `logTitle=<text>`,
// `logEnd=<YYYY-MM-DD>` (a span's end), `logContact=<contact id>` and
// `logDetails=<URL-encoded JSON object>` to prefill the new event's date, title,
// end, related contact and details (the "Log the title?" nudge — Show Tracking
// Spec §5.4; the go-home nudges, data/goHome.js). Only
// string/number detail values are taken; a malformed `logDetails` is ignored.
// `fromReminder=<event id>` (Today's reminder "Log new"): saving the new event
// dismisses that reminder, if it's the same subject and type. Cancelling leaves it.
export async function openEventFromQuery(subjectType, subjectId, onSaved) {
  const openId = param('openEvent');
  if (openId) {
    const event = await HistoryEvent.getById(openId);
    if (event) openEventForm({ subjectType, subjectId, event, onSaved });
    return;
  }
  const prefill = prefillFromParams(new URLSearchParams(location.search));
  if (!prefill) return;
  const fromReminder = param('fromReminder');
  const saved = !fromReminder ? onSaved : async (ev) => {
    await dismissSourceReminder(fromReminder, { subjectType, subjectId, eventType: prefill.event_type });
    onSaved?.(ev);
  };
  openEventForm({ subjectType, subjectId, prefill, onSaved: saved });
}
