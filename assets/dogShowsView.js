// dogShowsView.js — a dog's Shows & titles in the forest look (UI Redesign plan Phase 3, batch
// C, §5.8; the prototype's dogsec "shows"; §5.7 items 9 and 18): dog.html?id=&s=shows, Pro
// (editionFlags.shows), loaded only when opened.
//   - Titles, + New (dog-title.html, Add title): every title the dog holds (data/dogTitles
//     titlesOf: the Titles field, logged title events and the registered name's). One she
//     typed opens Add title's form to change or remove it; a logged one opens its event; one
//     only on the registered name opens Edit.
//   - Toward <title>: where each title stands, counted from the show results
//     (data/showPoints: points, majors, judges, champions defeated) and what it still needs.
//   - Shows, + New: every show result newest first, upcoming marked; each opens its event.
//     Add show is Add event with Show picked (dog-event.html?type=show).
import { eventRepo } from '../data/eventRepo.js';
import { contactRepo } from '../data/contactRepo.js';
import { dogName as nameOf } from '../data/dogRepo.js';
import { todayYMD } from '../data/dateUtils.js';
import { TITLE_TRACKS } from '../data/vocab.js';
import { showParts } from '../data/dogSections.js';
import { esc } from './ui.js';
import { row, group, empty, primary, pill, rows, fmtDate } from './forestRows.js';

const enc = encodeURIComponent;

export async function mountShows({ paint, dog }) {
  const [events, contacts] = await Promise.all([eventRepo.getForSubject('dog', dog.id), contactRepo.getAll({ includeArchived: true })]);
  const person = (id) => contacts.find((c) => c.id === id)?.name || '';
  const p = showParts(dog, events, { today: todayYMD() });
  const who = nameOf(dog);
  const addTitle = `dog-title.html?id=${enc(dog.id)}`;
  const addShow = `dog-event.html?dog=${enc(dog.id)}&type=show`;
  const eventHref = (id) => `dog-event.html?dog=${enc(dog.id)}&id=${enc(id)}`;

  const titleRow = (t) => row({
    icon: 'award', tone: 'green',
    title: t.organization ? `${t.abbr} · ${t.organization}` : t.abbr,
    sub: t.earned_on ? `Earned ${fmtDate(t.earned_on)}` : t.source === 'name' ? 'On the registered name' : 'Held',
    href: t.index != null ? `${addTitle}&i=${t.index}` : t.event_id ? eventHref(t.event_id) : `dog-edit.html?id=${enc(dog.id)}`
  });
  const trackCard = ({ track, progress: pr, titleEvent, heldTitle }) => {
    const facts = [['Points', `${pr.points} of ${track.points}`], ['Majors', `${pr.majors} of ${track.majors}`], ['Judges', `${pr.judges} of ${track.distinctJudges}`]];
    if (track.championDefeats) facts.push(['Champions defeated', `${pr.championDefeats} of ${track.championDefeats}`]);
    const done = titleEvent || heldTitle;
    const note = done ? `${track.title} earned.` : pr.complete ? `Complete: log the ${track.title} title.` : `Needs ${pr.missing.join(', ')}.`;
    return `<section class="card"><div class="section-h"><h2>Toward ${esc(track.title)}</h2>${done ? '<span class="fcount">Earned</span>' : ''}</div><dl class="facts">${facts.map(([k, v]) => `<div class="fact"><dt>${esc(k)}</dt><dd>${esc(v)}</dd></div>`).join('')}</dl><p class="f-hint" style="padding:0 14px 12px;margin:0">${esc(note)} Counted from the results below.${pr.notCounted ? ` ${pr.notCounted} earlier ${pr.notCounted === 1 ? 'win' : 'wins'} not counted.` : ''}</p></section>`;
  };
  const showRow = ({ event: e, upcoming }) => {
    const det = e.details || {};
    const entered = det.entry_status && det.entry_status !== 'shown';
    const award = String(det.placement || '').trim();
    const track = TITLE_TRACKS.find((t) => t.value === det.points_toward);
    const major = track && Number(det.points) >= track.majorMin;
    const pts = det.points === '' || det.points == null ? '' : `${det.points} pts${major ? ' (major)' : ''}`;
    return row({
      icon: 'trophy', tone: upcoming || entered ? 'amber' : 'blue',
      title: det.show_name || e.title || 'Show',
      extra: upcoming ? pill(['Upcoming', 'amber']) : award ? pill([award, major ? 'green' : 'gray']) : '',
      sub: [fmtDate(e.event_date), entered ? det.entry_status.replace(/_/g, ' ') : pts, det.judge ? `judge ${det.judge}` : '', person(e.related_contact_id) ? `handled by ${person(e.related_contact_id)}` : ''].filter(Boolean).join(' · '),
      href: eventHref(e.id)
    });
  };

  if (!p.titles.length && !p.shows.length) {
    paint(`${empty('trophy', `No shows or titles for ${who} yet.`, { btn: 'Add show', href: addShow })}
      ${rows([row({ icon: 'award', title: 'Add title', sub: 'One already earned: CH, CGC, a hunt or rally title', href: addTitle })])}`);
    return;
  }
  paint(`${group('Titles', p.titles.map(titleRow).join(''), { add: addTitle, addLabel: 'New title' })}
    ${p.tracks.map(trackCard).join('')}
    ${p.shows.length ? group('Shows', p.shows.map(showRow).join(''), { add: addShow, addLabel: 'New show' }) : primary('Add show', addShow)}`);
}
