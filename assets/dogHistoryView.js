// dogHistoryView.js — a dog's History in the forest look (UI Redesign plan Phase 3, batch B,
// §5.8; the prototype's dogsec "history"): dog.html?id=&s=history, loaded only when opened.
// The filter bar and sheet (assets/filterSheet.js; data/eventKinds.HISTORY_FILTER: search,
// date, Show, group, type), then the timeline, newest first, a day of three or more events as
// one card that opens to them (D27). Each card shows its type, title, cost, a to-do's state
// and a line of its details; it opens Edit event (dog-event.html?dog=&id=). Archived events
// stay out until the filter's Show asks for them (§5.7 item 10). Add event is in the band.
// A litter's History (litter.html?s=history) is this view too: `subject` { type, id, name,
// event(id) } in place of `dog`.
import { eventRepo, eventDueState } from '../data/eventRepo.js';
import { expenseRepo } from '../data/expenseRepo.js';
import { contactRepo } from '../data/contactRepo.js';
import { EVENT_TYPES, EVENT_DUE_STATES, descriptor } from '../data/vocab.js';
import { todayYMD } from '../data/dateUtils.js';
import { HISTORY_FILTER, dayGroups, kindsLine, lookOf, summary, whenText, shownEvents } from '../data/eventKinds.js';
import { usd } from '../data/dogLists.js';
import { esc } from './ui.js';
import { icon } from './icon.js';
import { createFilter } from './filterSheet.js';

const enc = encodeURIComponent;
const DUE_TONE = { overdue: 'red', due: 'amber', upcoming: 'blue' };

export async function mountHistory({ screen, paint, dog = null, subject = null }) {
  const on = subject || { type: 'dog', id: dog.id, name: dog.call_name || 'this dog', event: (id) => `dog-event.html?dog=${enc(dog.id)}${id ? `&id=${enc(id)}` : ''}` };
  const today = todayYMD();
  const [events, expenses, contacts] = await Promise.all([
    eventRepo.getForSubject(on.type, on.id, { includeArchived: true }),
    expenseRepo.getForSubject(on.type, on.id, { includeArchived: true }),
    contactRepo.getAll({ includeArchived: true })
  ]);
  const cost = new Map(expenses.filter((x) => x.event_id && !x.is_archived).map((x) => [x.event_id, Number(x.amount) || 0]));
  const contactName = (id) => (id ? contacts.find((c) => c.id === id)?.name || '' : '');
  const open = new Set();
  const href = (e) => on.event(e.id);

  const typePill = (e) => {
    const [ic, tone] = lookOf(e.event_type);
    return `<span class="pill ${esc(tone)}">${icon(ic)}${esc(descriptor(EVENT_TYPES, e.event_type).label)}</span>`;
  };
  const extras = (e) => {
    const due = eventDueState(e, today);
    return `${e.is_archived ? '<span class="pill gray">Archived</span>' : ''}${due ? `<span class="pill ${DUE_TONE[due]}">${esc(descriptor(EVENT_DUE_STATES, due).label)}</span>` : ''}`;
  };
  const costHtml = (n) => (n ? `<span class="cost">${esc(usd(n))}</span>` : '');
  const line = (e) => [summary(e, contactName(e.related_contact_id)), e.reminder_date && !e.reminder_dismissed ? `Reminder ${whenText({ event_type: 'note', event_date: e.reminder_date })}` : ''].filter(Boolean).join(' · ');
  const one = (e) => `<div class="tl-item"><div class="tl-date">${esc(whenText(e))}</div><button type="button" class="card tl-card" data-href="${esc(href(e))}"><div class="tl-top">${typePill(e)}<b>${esc(e.title || descriptor(EVENT_TYPES, e.event_type).label)}</b>${extras(e)}${costHtml(cost.get(e.id))}</div>${line(e) ? `<div class="tl-body">${esc(line(e))}</div>` : ''}</button></div>`;
  const group = (d) => {
    const key = `${d.date}:${d.events.length}`;
    const isOpen = open.has(key);
    const sum = d.events.reduce((n, e) => n + (cost.get(e.id) || 0), 0);
    return `<div class="tl-item"><div class="tl-date">${esc(whenText(d.lead))}</div><div class="card tl-group${isOpen ? ' open' : ''}">
      <button type="button" class="tl-sum" data-tlg="${esc(key)}" aria-expanded="${isOpen}"><span class="tl-top">${typePill(d.lead)}<b>${esc(d.lead.title || '')}</b><span class="tl-n">${d.events.length} events</span>${costHtml(sum)}</span><span class="tl-body">${esc(kindsLine(d.events))}</span><span class="tl-chev">${icon(isOpen ? 'chevron-up' : 'chevron-down')}</span></button>
      ${isOpen ? `<div class="tl-subs">${d.events.map((e) => `<button type="button" class="tl-sub" data-href="${esc(href(e))}"><span><span class="tl-top">${typePill(e)}<b>${esc(e.title || '')}</b>${extras(e)}${costHtml(cost.get(e.id))}</span>${line(e) ? `<span class="tl-body">${esc(line(e))}</span>` : ''}</span></button>`).join('')}</div>` : ''}</div></div>`;
  };

  let filter = null;
  function draw() {
    const filtered = filter.apply(events);
    const list = shownEvents(filtered, filter.state.f.sel.Show || []);
    const total = events.filter((e) => !e.is_archived).length;
    const days = dayGroups(list);
    const empty = !events.length
      ? `<section class="card empty">${icon('history')}<p>Nothing logged for ${esc(on.name)} yet.</p><button type="button" class="primary-btn" data-href="${esc(on.event())}">${icon('plus')}Add event</button></section>`
      : '<section class="card"><p class="lede pad">No events match.</p></section>';
    paint(`${events.length ? filter.barHtml({ shown: list.length, total, placeholder: 'Search events' }) : ''}
      ${days.length ? `<div class="timeline">${days.map((d) => (d.grouped ? group(d) : d.events.map(one).join(''))).join('')}</div>` : empty}`);
  }
  filter = createFilter({ key: `${on.type}:history`, def: { ...HISTORY_FILTER, today }, onChange: draw });
  filter.setSheetItems(() => events);

  screen.addEventListener('input', (e) => { filter.handle(e); });
  screen.addEventListener('click', (e) => {
    if (filter.handle(e)) return;
    const g = e.target.closest('[data-tlg]');
    if (!g) return;
    const k = g.dataset.tlg;
    if (open.has(k)) open.delete(k); else open.add(k);
    draw();
  });
  draw();
}
