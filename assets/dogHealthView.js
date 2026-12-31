// dogHealthView.js — a dog's Health tests in the forest look (UI Redesign plan Phase 3, batch
// B, §5.8; the prototype's dogsec "health"): dog.html?id=&s=health, loaded only when opened.
//   - Done: each test logged (genetic, OFA / PennHIP, breed-specific), newest first, its
//     result as a pill (green Normal, red Abnormal); it opens Edit event.
//   - Planned: the dog's planned tests not logged yet. Tapping one offers Log result (Log a
//     test with it filled in) or Remove from the plan (§5.7 item 12).
//   - Results on family pages (a parent, where the waitlist is online): this dog's say over
//     which results families see (Dog.waitlist_tests, over her Waitlist setting).
//   - Log a test (dog-event.html?test=1), then Add a planned test and Copy from another dog
//     (§5.7 item 3), each a small form on this screen: a planned test from her tests or her
//     own; another dog's plan or a kennel's panel for this dog's breed, showing what it adds.
import { dogRepo, dogName as nameOf } from '../data/dogRepo.js';
import { eventRepo, testMatchTokensOf } from '../data/eventRepo.js';
import { kennelRepo } from '../data/kennelRepo.js';
import { editionFlags } from '../data/editionConfig.js';
import { isReadOnly, readOnlyWhy } from '../data/demoMode.js';
import { isWaitlistOnlineOffered } from '../data/cloud/cloudConfig.js';
import { PARENT_TESTS_SHOWN } from '../data/vocab.js';
import { TEST_TYPES, testNameAndResult, unloggedPlanned } from '../data/healthTestLog.js';
import { esc } from './ui.js';
import { icon } from './icon.js';
import { toTop } from './forestPaint.js';
import { formKit, wireForm, settleForms } from './forestForm.js';
import { menu } from './forestMenu.js';
import { toast } from './forestToast.js';

const enc = encodeURIComponent;
const chev = `<span class="chev">${icon('chevron-right')}</span>`;
const fmt = (iso) => (/^\d{4}-\d{2}-\d{2}$/.test(iso || '') ? new Date(`${iso}T12:00:00`).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }) : '');
const OUTCOME_TONE = { normal: 'green', abnormal: 'red' };
const row = ({ ic, tone = '', title, sub = '', attr = '', pill = '' }) => `<button type="button" class="row" ${attr}><span class="row-ic ${esc(tone)}">${icon(ic)}</span><span class="row-main"><span class="row-t">${esc(title)}${pill}</span>${sub ? `<span class="row-s">${esc(sub)}</span>` : ''}</span><span class="row-end">${chev}</span></button>`;

/** The planned tests a copy would add: the source's, less what the dog already plans or has done. */
export function copyAdds(source, planned = [], done = []) {
  const have = new Set([...planned, ...done].map((t) => String(t).trim().toLowerCase()));
  const seen = new Set();
  return (source || []).map((t) => String(t).trim()).filter((t) => {
    const k = t.toLowerCase();
    if (!t || have.has(k) || seen.has(k)) return false;
    seen.add(k);
    return true;
  });
}

export async function mountHealth({ screen, paint, dog: start }) {
  let dog = start;
  let events = [];
  let ctx = null;
  const ui = { selOpen: null, form: null };
  const form = {};
  const kit = formKit(form, ui);

  async function load() {
    const [evs, vocab, seen, dogs, kennels] = await Promise.all([
      eventRepo.getForSubject('dog', dog.id),
      kennelRepo.getVocabulary(),
      eventRepo.getTestTokens(),
      dogRepo.getAll(),
      kennelRepo.getAll()
    ]);
    events = evs.filter((e) => !e.is_archived);
    const vocabulary = [];
    const keys = new Set();
    for (const t of [...vocab, ...seen]) { const k = t.toLowerCase(); if (!keys.has(k)) { keys.add(k); vocabulary.push(t); } }
    ctx = { vocabulary, dogs, kennels };
  }

  const tests = () => events.filter((e) => TEST_TYPES.includes(e.event_type))
    .sort((a, b) => String(b.event_date || '').localeCompare(String(a.event_date || '')));
  const doneNames = () => [...new Set(events.flatMap((e) => testMatchTokensOf(e)).map((t) => String(t).trim()))];
  const planned = () => unloggedPlanned(dog, events, testMatchTokensOf);
  const parent = () => dog.status !== 'puppy' && !dog.pedigree_only && editionFlags.waitlist && isWaitlistOnlineOffered();

  function copySources() {
    const dogSrc = ctx.dogs.filter((o) => o.id !== dog.id && !o.pedigree_only && (o.planned_tests || []).length)
      .map((o) => ({ key: `dog:${o.id}`, title: nameOf(o), tokens: o.planned_tests }));
    const kennelSrc = ctx.kennels.filter((k) => k.is_own_kennel && (k.preferred_tests || []).length)
      .map((k) => ({ key: `kennel:${k.id}`, title: `${k.kennel_name || 'Your kennel'}’s usual tests${dog.breed ? ` for ${dog.breed}` : ''}`, tokens: kennelRepo.testsForBreed(k, dog.breed) }))
      .filter((s) => s.tokens.length);
    return [...kennelSrc, ...dogSrc];
  }

  function draw() {
    const t = tests();
    const p = planned();
    const name = nameOf(dog);
    let formHtml = '';
    if (ui.form === 'add') {
      const have = new Set([...(dog.planned_tests || []), ...doneNames()].map((x) => x.toLowerCase()));
      const offer = ctx.vocabulary.filter((x) => !have.has(x.toLowerCase())).slice(0, 12);
      formHtml = `<section class="card app-card"><div class="f-head"><h2>Add a planned test</h2></div><div class="form-stack">
        ${offer.length ? `<div class="chips wrap">${offer.map((x) => `<button type="button" class="chip" data-fc="test|${esc(x)}" aria-pressed="${form.test === x}">${esc(x)}</button>`).join('')}</div>` : ''}
        ${kit.fIn('test', offer.length ? 'Or another test' : 'Test', { ph: 'Hips (OFA), Eyes (CAER)…', hint: 'A plan, not a date: it shows here until a result is logged.' })}
        ${kit.saveBar('Add to the plan', 'data-ptadd')}</div></section>`;
    } else if (ui.form === 'copy') {
      const srcs = copySources();
      const src = srcs.find((s) => s.key === form.from) || srcs[0];
      if (src) form.from = src.key;
      const adds = src ? copyAdds(src.tokens, dog.planned_tests, doneNames()) : [];
      formHtml = srcs.length ? `<section class="card app-card"><div class="f-head"><h2>Copy from another dog</h2></div><div class="form-stack">
          <div class="radios" role="radiogroup" aria-label="Copy the plan from">${srcs.map((s) => `<button type="button" class="radio" role="radio" aria-checked="${s.key === form.from}" data-fc="from|${esc(s.key)}"><span class="radio-dot"></span><span class="radio-t">${esc(s.title)}<small>${esc(s.tokens.join(', '))}</small></span></button>`).join('')}</div>
          <div class="group-label">Adds</div>${adds.length ? `<ul class="ticks">${adds.map((x) => `<li>${icon('check')}${esc(x)}</li>`).join('')}</ul>` : `<p class="f-hint">${esc(name)} already has every test on that plan.</p>`}
          ${adds.length ? kit.saveBar('Copy', 'data-ptcopy') : '<div class="actions-2"><button type="button" class="btn-2" data-cancel>Close</button></div>'}</div></section>`
        : `<section class="card app-card"><p class="lede">No other dog or kennel has a plan yet. Add tests to one dog's plan, or set your kennel's usual tests, and copy from there.</p><div class="actions-2"><button type="button" class="btn-2" data-cancel>Close</button></div></section>`;
    }
    const done = t.length ? `<section class="card"><div class="section-h"><h2>Done</h2></div><div class="rows">${t.map((e) => {
      const { name: n, result } = testNameAndResult(e);
      const outcome = String(e.details?.outcome || '').toLowerCase();
      const pill = result ? `<span class="pill ${OUTCOME_TONE[outcome] || 'gray'}">${esc(result)}</span>` : '';
      const sub = [fmt(e.event_date), e.details?.lab, e.details?.outcome].filter(Boolean).join(' · ');
      return row({ ic: 'shield-check', tone: outcome === 'abnormal' ? 'red' : 'blue', title: n || e.title || 'Test', pill, sub, attr: `data-href="dog-event.html?dog=${enc(dog.id)}&id=${enc(e.id)}"` });
    }).join('')}</div></section>` : '';
    const plannedHtml = p.length ? `<section class="card"><div class="section-h"><h2>Planned</h2></div><div class="rows">${p.map((x, i) => row({ ic: 'calendar-clock', tone: 'amber', title: x, sub: 'Not logged yet', attr: `data-planned="${i}"` })).join('')}</div></section>` : '';
    const online = parent() ? `<section class="card"><div class="rows">${row({ ic: 'globe', title: 'Results on family pages', sub: PARENT_TESTS_SHOWN.find((o) => o.value === dog.waitlist_tests)?.label || 'Follow Waitlist settings', attr: 'data-online' })}</div></section>` : '';
    const empty = !t.length && !p.length ? `<section class="card empty">${icon('shield-check')}<p>No health tests for ${esc(name)} yet.</p></section>` : '';
    paint(`${formHtml}${done}${plannedHtml}${empty}${online}
      <button type="button" class="primary-btn" data-href="dog-event.html?dog=${enc(dog.id)}&test=1">${icon('plus')}Log a test</button>
      ${`<div class="actions-2"><button type="button" class="btn-2" data-ptform="add">${icon('calendar-plus')}Add a planned test</button><button type="button" class="btn-2" data-ptform="copy">${icon('copy')}Copy from another dog</button></div>`}`);
  }

  async function change(fn, msg) {
    if (isReadOnly()) { toast(`${readOnlyWhy()}: nothing is changed`); return; }
    try { dog = await fn(); } catch (e) { toast(e.message || String(e)); return; }
    ui.form = null;
    settleForms();
    Object.keys(form).forEach((k) => delete form[k]);
    draw();
    if (msg) toast(msg);
  }

  async function plannedMenu(i) {
    const t = planned()[i];
    const pick = await menu({ title: t, rows: [
      { value: 'log', icon: 'shield-check', tone: 'blue', title: 'Log result', sub: 'Log a test with this one filled in' },
      { value: 'rm', icon: 'x', tone: 'red', title: 'Remove from the plan' }
    ] });
    if (pick === 'log') location.href = `dog-event.html?dog=${enc(dog.id)}&test=1&name=${enc(t)}`;
    else if (pick === 'rm') change(() => dogRepo.update(dog.id, { planned_tests: (dog.planned_tests || []).filter((x) => x !== t) }), `${t} removed from the plan`);
  }

  async function onlineMenu() {
    const pick = await menu({ title: `${nameOf(dog)}’s results on family pages`, rows: [['', 'Follow Waitlist settings'], ...PARENT_TESTS_SHOWN.map((o) => [o.value, o.label])]
      .map(([v, l]) => ({ value: v || 'follow', icon: (dog.waitlist_tests || '') === v ? 'check' : 'circle', title: l })) });
    if (pick == null) return;
    const v = pick === 'follow' ? null : pick;
    change(() => dogRepo.update(dog.id, { waitlist_tests: v }), 'Saved');
  }

  wireForm(screen, kit, { redraw: draw, inline: true });
  screen.addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b || !screen.contains(b)) return;
    if (b.dataset.planned != null) { plannedMenu(Number(b.dataset.planned)); return; }
    if (b.hasAttribute('data-online')) { onlineMenu(); return; }
    if (b.dataset.ptform) { settleForms(); ui.form = ui.form === b.dataset.ptform ? null : b.dataset.ptform; Object.keys(form).forEach((k) => delete form[k]); draw(); toTop(screen); return; }
    if (b.hasAttribute('data-cancel')) { ui.form = null; draw(); return; }
    if (b.hasAttribute('data-ptadd')) {
      const t = String(form.test || '').trim();
      if (kit.missing(() => (String(form.test || '').trim() ? [] : [['test', 'Pick or type a test']]))) return;
      change(() => dogRepo.addPlannedTests(dog.id, [t]), `${t} added to the plan`);
      return;
    }
    if (b.hasAttribute('data-ptcopy')) {
      const src = copySources().find((s) => s.key === form.from);
      const adds = src ? copyAdds(src.tokens, dog.planned_tests, doneNames()) : [];
      if (!adds.length) return;
      change(() => dogRepo.addPlannedTests(dog.id, adds), `${adds.length} ${adds.length === 1 ? 'test' : 'tests'} added to the plan`);
    }
  });
  await load();
  draw();
}
