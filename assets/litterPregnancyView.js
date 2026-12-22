// litterPregnancyView.js — an expected litter's Pregnancy (UI Redesign plan Phase 4, batch B;
// the prototype's littersec "pregnancy"), loaded when opened: the day, when she was bred and
// confirmed, the due date, then what comes next: the ultrasound from day 28, the x-ray count
// from day 55 (data/breedingTab.js), each opening Add event filled in. Under them, what's
// been logged on the pairing and, for this pregnancy, on the dam.
import { bredOn, dueOf } from '../data/litterHub.js';
import { DUE_DAYS } from '../data/litterPairing.js';
import { daysBetween } from '../data/litterCheckin.js';
import { XRAY_DAY, xrayText } from '../data/breedingTab.js';
import { addDaysToYMD } from '../data/dateUtils.js';
import { eventRepo } from '../data/eventRepo.js';
import { lookOf, summary } from '../data/eventKinds.js';
import { EVENT_TYPES, descriptor } from '../data/vocab.js';
import { esc } from './ui.js';
import { row, rows } from './forestRows.js';

export const ULTRASOUND_DAY = 28;
const enc = encodeURIComponent;

export async function mountPregnancy(ctx) {
  const { litter: l, pairing, damEvents, today } = ctx.D;
  const due = dueOf(l, pairing), bred = bredOn(pairing) || (due ? addDaysToYMD(due, -DUE_DAYS) : '');
  const day = bred ? daysBetween(bred, today) : null;
  const own = pairing ? (await eventRepo.getForSubject('pairing', pairing.id)).filter((e) => !e.is_archived) : [];
  const scan = own.filter((e) => e.event_type === 'ultrasound').sort((a, b) => String(a.event_date).localeCompare(String(b.event_date)))[0] || null;
  const dam = ctx.D.dogsById.get(l.dam_id);
  const again = pairing?.last_observed_date && pairing.last_observed_date !== bred ? ` and ${ctx.say(pairing.last_observed_date)}` : '';
  const confirmed = scan ? `Ultrasound ${ctx.say(scan.event_date)}` : pairing?.status === 'confirmed_pregnant' ? 'Yes' : 'Not yet';
  const facts = [['Day', day != null && day >= 0 ? `${day} of ${DUE_DAYS}` : 'Not bred yet'], [day != null && day < 0 ? 'Planned' : 'Bred', bred ? `${ctx.say(bred)}${again}` : 'Not recorded'], ['Confirmed', confirmed], ['Due', due ? ctx.wday(due) : 'Not set']];
  const next = [];
  if (day >= 0 && bred && !scan && pairing?.status !== 'confirmed_pregnant') {
    const on = addDaysToYMD(bred, ULTRASOUND_DAY);
    next.push(row({ icon: 'activity', tone: 'violet', title: 'Ultrasound to confirm', sub: `${on > today ? 'From ' : 'Since '}${ctx.wday(on)} · day ${ULTRASOUND_DAY}`, href: pairing ? `dog-event.html?pairing=${enc(pairing.id)}&type=ultrasound` : `dog-event.html?dog=${enc(l.dam_id)}&type=vet_visit` }));
  }
  if (day >= 0 && bred && dam && xrayText({ dog: dam, bred, events: damEvents, today })) {
    const on = addDaysToYMD(bred, XRAY_DAY);
    next.push(row({ icon: 'scan-line', tone: 'blue', title: 'X-ray for puppy count', sub: `${on > today ? 'From ' : 'Since '}${ctx.wday(on)} · day ${XRAY_DAY}`, href: `dog-event.html?dog=${enc(dam.id)}&logEvent=vet_visit&logDetails=${enc(JSON.stringify({ reason: 'X-ray for puppy count' }))}` }));
  }
  const logged = [...own, ...damEvents.filter((e) => !e.is_archived && ['progesterone_test', 'vet_visit', 'screening_test'].includes(e.event_type) && bred && e.event_date >= bred)]
    .sort((a, b) => String(b.event_date).localeCompare(String(a.event_date)));
  ctx.paint(`<section class="card"><dl class="facts">${facts.map(([k, v]) => `<div class="fact"><dt>${esc(k)}</dt><dd>${esc(v)}</dd></div>`).join('')}</dl>${day != null && day >= 0 ? `<div style="padding:0 14px 14px"><div class="progress"><span style="width:${Math.min(100, Math.round((day / DUE_DAYS) * 100))}%"></span></div></div>` : ''}</section>
    ${next.length ? `<section class="card"><div class="section-h"><h2>Next</h2></div><div class="rows">${next.join('')}</div></section>` : ''}
    ${logged.length ? `<div class="group-label">Logged this pregnancy</div>${rows(logged.map((e) => { const [ic, tone] = lookOf(e.event_type); return row({ icon: ic, tone, title: e.title || descriptor(EVENT_TYPES, e.event_type).label, sub: [ctx.say(e.event_date), summary(e)].filter(Boolean).join(' · '), href: `dog-event.html?${e.subject_type === 'dog' ? 'dog' : 'pairing'}=${enc(e.subject_id)}&id=${enc(e.id)}` }); }))}` : ''}`);
}
