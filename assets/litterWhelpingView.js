// litterWhelpingView.js — whelping, one pup at a time (Tester Findings plan §1d, B4; the
// prototype's whelpingScreen, S.whelppup and S.whelpdone), a litter's Births while it's Expected:
//   - Whelping (litter.html?s=births): how many so far, one large New pup button, the pups newest
//     first, then Finished. New pup saves the pup at once and opens it;
//   - a pup (&pup=<id>): sex, weight, time, day, collar, alive or stillborn, and More fields. Each
//     answer is saved as she gives it, on every letter, so a reload mid-pup loses nothing. A
//     weight, name or time that isn't one yet waits until it is;
//   - Finished (?s=finished): what's still missing (a sex, the breeding date), the delivery,
//     prices and waitlist, then Mark whelped. Its answers wait on this device until then.
// The rules are data/whelping.js; what's written is data/whelpingSave.js. Lite keeps no birth
// records, so a stillborn pup is a number on Finished there.
import { editionFlags } from '../data/editionConfig.js';
import { CapExceededError } from '../data/repoBase.js';
import { collarLabel } from '../data/collarColor.js';
import { LITTER_DELIVERY_TYPE, ABNORMALITY_TYPES } from '../data/vocab.js';
import { getWhelpFinish, setWhelpFinish } from '../data/settings.js';
import { birthMode, freeCollars } from '../data/litterPups.js';
import { pupsNow, whelpInfo, bornText, lastText, sexesText, pupTitle, pupLine, pupHeading, finishDefaults, finishProblems, bredKnown, hasPrices, localAt } from '../data/whelping.js';
import { savePup, removePup, finishWhelping } from '../data/whelpingSave.js';
import { addDaysToYMD, todayYMD } from '../data/dateUtils.js';
import { esc, param } from './ui.js';
import { icon } from './icon.js';
import { formKit, wireForm, forget } from './forestForm.js';
import { liveTwin } from './forestPaint.js';
import { row, pill } from './forestRows.js';
import { ask } from './forestAsk.js';
import { toast, toastNext } from './forestToast.js';
import { renderUpgradeNudge } from './upgradeNudge.js';
import { pricesCard, usualFor } from './usualPrices.js';
import { litterRepo } from '../data/litterRepo.js';
import { shellBack } from '../nav.js';
import { loadHistory, saveHistory } from '../data/navHistory.js';

const enc = encodeURIComponent;
const LINE = editionFlags.lineManagement;
const sexPill = (x) => (x.sex === 'male' ? pill(['Male', 'blue']) : x.sex === 'female' ? pill(['Female', 'violet']) : x.alive ? pill(['Sex not set', 'gray']) : '');
function fail(e) {
  if (!(e instanceof CapExceededError)) { toast(e.message || String(e)); return; }
  const box = document.getElementById('page-error');
  box.hidden = false;
  renderUpgradeNudge(box, e);
  box.scrollIntoView({ block: 'nearest' });
}
const recordsKept = (D) => birthMode({ lineManagement: LINE, births: D.births, pups: D.pups }) === 'records';

/** What stands in for New pup when the dam can't give her pups a breed, or ''. */
function breedNeeded(D) {
  const l = D.litter, dam = D.dogsById.get(l.dam_id);
  return dam?.breed ? '' : `<div class="stub-note warn">${icon('triangle-alert')}<span>${esc(D.nameOf(l.dam_id) || 'The dam')} has no breed recorded, and her pups take it from her. <button type="button" class="link" data-href="${dam ? `dog-edit.html?id=${enc(dam.id)}` : `litter-edit.html?id=${enc(l.id)}`}">Add it</button></span></div>`;
}

export function mountWhelping(ctx) {
  return param('pup') ? mountPup(ctx) : mountList(ctx);
}

function mountList(ctx) {
  const { screen, paint } = ctx;
  const pupHref = (key) => `${ctx.href('births')}&pup=${enc(key)}`;
  const pups = pupsNow(ctx.D), info = whelpInfo(pups);
  paint(`${info ? `<section class="card hub-head" role="status"><div class="big-amt">${esc(bornText(info))}</div><div class="hub-line">${esc([sexesText(info), lastText(info)].filter(Boolean).join(' · '))}</div></section>` : ''}
    ${breedNeeded(ctx.D) || `<button type="button" class="primary-btn new-pup" data-newpup>${icon('plus')}New pup</button>`}
    ${info ? `<section class="card"><div class="rows">${pups.map((x, i) => row({ title: `#${i + 1} · ${pupTitle(x, i + 1)}`, extra: sexPill(x), sub: pupLine(x), href: pupHref(x.key) })).reverse().join('')}</div></section>
    <button type="button" class="btn-2" data-href="${esc(ctx.href('finished'))}">${icon('flag')}Finished</button>` : '<p class="f-hint">Tap it as each one arrives. Everything saves as you go.</p>'}`);
  let busy = false;
  screen.addEventListener('click', async (e) => {
    if (!e.target.closest('[data-newpup]') || busy || ctx.readOnly()) return;
    busy = true;
    try {
      const now = localAt(new Date().toISOString()), dam = ctx.D.dogsById.get(ctx.D.litter.dam_id);
      const key = await savePup(ctx.D.litter.id, null, { sex: '', wt: null, day: now.day, at: now.time, collar: freeCollars(ctx.D.roster)[0]?.value || '', alive: true, name: '', abn: [], registry: dam?.registry || '' });
      location.href = pupHref(key);
    } catch (err) { busy = false; fail(err); }
  });
}

async function mountPup(ctx) {
  const { screen, paint } = ctx;
  const key = param('pup'), D = () => ctx.D;
  const at = () => { const list = pupsNow(D()), i = list.findIndex((x) => x.key === key); return { list, x: list[i], n: i + 1 }; };
  const first = at().x;
  if (!first) { paint('<p class="lede">This pup was removed.</p>'); return; }
  let colors = LINE ? await (await import('../data/colorRepo.js')).colorRepo.list('color') : [];
  const dam = D().dogsById.get(D().litter.dam_id);
  const found = first.rec ? first.rec.abnormalities || [] : D().pupEvents.filter((e) => e.subject_id === first.dog.id && e.event_type === 'abnormalities').map((e) => e.details?.type).filter(Boolean);
  const f = {
    sex: first.sex, wt: first.wt ? String(first.wt) : '', at: first.at, day: first.day, collar: first.collar, alive: first.alive ? 'yes' : 'no',
    name: first.name, registry: first.dog ? first.dog.registry || '' : dam?.registry || '', abn: found.length ? [...found] : ['none'],
    color: first.rec?.color_id || first.dog?.color_id || '', colorText: first.dog?.color_markings || '', newColor: ''
  };
  // What's saved keeps its last whole answer while a box is empty or half typed.
  const kept = { day: f.day, at: f.at, collar: f.collar };
  let colorChanged = false, gone = false;
  const ui = { selOpen: null, more: false };
  const kit = formKit(f, ui);
  const settitle = () => { const n = at().n; if (n) ctx.title(`Pup ${n}`); };

  function draw() {
    const { list, x } = at();
    const alive = f.alive === 'yes', me = { ...x, alive, sex: f.sex };
    const wears = freeCollars(D().roster.filter((d) => d.id !== x.dog?.id)).slice(0, 8).map((c) => [c.value, c.label]);
    if (f.collar && !wears.some(([v]) => v === f.collar)) wears.push([f.collar, collarLabel(f.collar)]);
    const color = LINE
      ? `${kit.fSel('color', 'Color', [['', 'Not set'], ...colors.map((c) => [c.id, c.name]), ['__new', '+ Add a color']])}${f.color === '__new' ? `<div class="fbar-top"><label><input data-fv="newColor" value="${esc(f.newColor)}" placeholder="New color name" aria-label="New color name"></label><button type="button" class="fbtn" data-addcolor>Add</button></div>` : ''}`
      : alive ? kit.fIn('colorText', 'Color') : '';
    paint(`<section class="card app-card"><div class="f-head"><h2>${esc(pupHeading(list.map((q) => (q === x ? me : q)), me))}</h2><span>Saves as you go</span></div>
      ${kit.fChips('sex', 'Sex', [['female', 'Female'], ['male', 'Male']])}
      <div class="dates">${kit.fIn('wt', 'Weight (oz)', { type: 'number' })}</div>
      <div class="dates">${kit.fIn('at', 'Time', { type: 'time' })}${kit.fIn('day', 'Day', { type: 'date', max: todayYMD() })}</div>
      ${alive ? kit.fChips('collar', 'ID collar', wears, { toggle: true }) : ''}
      ${recordsKept(D()) && x.rec ? kit.fChips('alive', 'Born', [['yes', 'Alive'], ['no', 'Stillborn']]) : ''}
      ${ui.more ? `<div class="form-stack">${alive ? kit.fIn('name', 'Name', { ph: f.collar ? `${collarLabel(f.collar)} collar` : 'Name' }) : ''}${color}</div>
        ${kit.fChips('abn', 'Abnormalities', [['none', 'None'], ...ABNORMALITY_TYPES.map((t) => [t, t])], { multi: true })}
        ${alive ? `<div class="form-stack">${kit.fIn('registry', 'Registry', { ph: 'AKC, CKC, UKC…' })}</div>` : ''}`
      : `<button type="button" class="set-link more-link" data-morefields>${icon('plus')}More fields</button>`}
      <button type="button" class="primary-btn" data-done>${icon('check')}Done</button></section>
      <button type="button" class="set-link" data-remove>${icon('trash-2')}Tapped by mistake? Remove this pup</button>`);
  }

  // One save at a time; what she typed meanwhile goes in the next. Leaving waits for it.
  let dirty = false, running = null;
  const answers = () => ({
    sex: f.sex, wt: Number(f.wt) > 0 ? Number(f.wt) : null, day: kept.day, at: kept.at, collar: f.collar, alive: f.alive === 'yes',
    name: String(f.name || '').trim(), abn: f.abn.filter((t) => t !== 'none'), registry: String(f.registry || '').trim(),
    ...(!colorChanged ? {} : { color: LINE ? { id: f.color === '__new' ? '' : f.color, name: colors.find((c) => c.id === f.color)?.name || '' } : { id: first.dog?.color_id || '', name: String(f.colorText || '').trim() } })
  });
  function save() {
    if (gone) return Promise.resolve();
    if (ctx.readOnly()) return Promise.resolve();
    dirty = true;
    running ||= (async () => {
      try { while (dirty) { dirty = false; await savePup(D().litter.id, at().x, answers()); } } catch (e) { fail(e); } finally { running = null; }
    })();
    return running;
  }
  async function saved() {
    await save();
    await ctx.refresh();
    if (gone || !at().x) return;
    settitle();
    draw();
  }
  const dayProblem = () => (f.day && f.day > todayYMD() ? [['day', 'That date hasn’t come yet']] : []);
  let hadNone = f.abn.includes('none');
  function changed(k, { typing = false } = {}) {
    forget(f);
    if (k === 'newColor') return;
    if (k === 'day') return; // saved once she's done with it (dateDone)
    if (k === 'at') { if (!f.at) return; kept.at = f.at; }
    if (k === 'abn') {
      // None clears the rest; picking one clears None.
      const list = f.abn;
      f.abn = !list.length || (list.includes('none') && !hadNone) ? ['none'] : list.filter((t) => t !== 'none' || list.length === 1);
      hadNone = f.abn.includes('none');
    }
    if (['color', 'colorText'].includes(k)) { if (f.color === '__new') return; colorChanged = true; }
    if (k === 'alive' && f.alive === 'yes') {
      const free = freeCollars(D().roster.filter((d) => d.id !== at().x?.dog?.id));
      if (f.collar && !free.some((c) => c.value === f.collar)) f.collar = free[0]?.value || '';
    }
    if (typing) save(); else saved();
  }
  function dateDone(k) {
    forget(f);
    if (k !== 'day' || !f.day) return;
    if (kit.missing(dayProblem)) return;
    kept.day = f.day;
    saved();
  }
  async function remove() {
    if (ctx.readOnly()) return;
    const { x, n } = at();
    const said = f.sex || Number(f.wt) || String(f.name || '').trim() || f.alive === 'no';
    if (said && !await ask({ title: `Remove pup ${n}?`, text: `${pupTitle(x, n)} and its answers come off this litter.`, ok: 'Remove' })) return;
    await running;
    gone = true;
    try { await ctx.refresh(); await removePup(D().litter.id, at().x); } catch (e) { gone = false; fail(e); return; }
    toastNext('Pup removed');
    shellBack(ctx.href('births'));
  }
  async function addColor() {
    const typed = String(f.newColor || '').trim();
    if (!typed) { toast('Type the new color'); return; }
    if (ctx.readOnly()) return;
    const c = await (await import('../data/colorRepo.js')).colorRepo.findOrAdd(typed);
    if (!colors.some((q) => q.id === c.id)) colors = [...colors, c];
    Object.assign(f, { color: c.id, newColor: '' });
    colorChanged = true;
    forget(f);
    saved();
  }
  wireForm(screen, kit, { redraw: draw, onChange: changed, onDate: dateDone });
  screen.addEventListener('click', async (e) => {
    const b = e.target.closest('button');
    if (!b || !screen.contains(b)) return;
    if (b.hasAttribute('data-morefields')) { ui.more = true; draw(); }
    else if (b.hasAttribute('data-addcolor')) addColor().catch(fail);
    else if (b.hasAttribute('data-remove')) remove();
    else if (b.hasAttribute('data-done')) {
      if (kit.missing(dayProblem)) return;
      await running;
      shellBack(ctx.href('births'));
    }
  });
  // A tap that leaves while a save is on its way waits for it (a moment).
  window.addEventListener('click', (e) => {
    const b = running && e.target.closest?.('[data-back],[data-go],[data-search],a[href]');
    if (!b) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    running.then(() => liveTwin(b)?.click());
  }, true);
  settitle();
  draw();
}

export async function mountFinished(ctx) {
  const { screen, paint } = ctx;
  const { litter: l, pairing, today } = ctx.D;
  const pups = pupsNow(ctx.D), info = whelpInfo(pups);
  if (!info) { location.replace(ctx.href('births')); return; }
  const f = finishDefaults(l, info, getWhelpFinish(l.id));
  const usual = hasPrices(l) ? null : usualFor(await litterRepo.getAll({ includeArchived: true }), ctx.D.dogsById, ctx.D.dogsById.get(l.dam_id)?.breed);
  let auto = f.born === info.first;
  const ui = { selOpen: null };
  const kit = formKit(f, ui);
  const dam = ctx.D.nameOf(l.dam_id);
  const unset = pups.map((x, i) => [x, i + 1]).filter(([x]) => x.alive && !x.sex);

  function draw() {
    const known = bredKnown(pairing, f.born);
    paint(`<section class="card hub-head"><div class="big-amt">${esc(bornText(info))}</div><div class="hub-line">${esc(sexesText(info, { unset: false }))}</div></section>
      ${unset.length ? `<section class="card"><div class="section-h"><h2>Sex not set</h2></div><div class="rows">${unset.map(([x, n]) => row({ title: `#${n} · ${pupTitle(x, n)}`, sub: pupLine(x), href: `${ctx.href('births')}&pup=${enc(x.key)}` })).join('')}</div></section>${kit.note('sexes')}` : ''}
      ${kit.formCard('Whelping', `<div class="dates">${kit.fIn('born', 'Born on', { type: 'date', max: today })}${recordsKept(ctx.D) ? '' : kit.fIn('lost', 'Stillborn', { type: 'number' })}</div>
        ${kit.fChips('delivery', 'Delivery', LITTER_DELIVERY_TYPE.map((x) => [x.value, x.label]), { toggle: true })}
        ${!pairing || known || !f.born ? '' : `<div class="stub-note">${icon('heart')}<span>Bred about <b>${esc(ctx.wday(addDaysToYMD(f.born, -63)))}</b>, 63 days before. Is that right?</span></div>${kit.fChips('bredOk', '', [['yes', 'Yes'], ['no', 'No, change it']])}${f.bredOk === 'no' ? `<div class="dates">${kit.fIn('bred', 'First breeding', { type: 'date', max: f.born })}</div>` : ''}`}`)}
      ${hasPrices(l) ? '' : pricesCard(kit, f, usual)}
      ${editionFlags.waitlist ? kit.formCard('', kit.fChips('wl', 'Offer to waitlist', [['yes', 'Yes'], ['no', 'No']])) : ''}
      ${kit.formCard('', kit.fIn('nick', 'Nickname', { ph: 'Optional, like “Snow litter”' }))}
      <button type="button" class="primary-btn" data-whelped>${icon('check')}Mark whelped</button>`);
  }
  const keep = (k) => {
    forget(f);
    if (k === 'born') auto = f.born === info.first;
    // Born on is kept only once she has changed it: until then it follows the first pup.
    setWhelpFinish(l.id, { ...f, born: auto ? '' : f.born });
  };
  let busy = false;
  async function finish() {
    if (busy || ctx.readOnly()) return;
    if (kit.missing(() => finishProblems(f, { pups, pairing, today }))) return;
    busy = true;
    try {
      await finishWhelping(l.id, f, { usual, setPrices: !hasPrices(l) });
    } catch (e) { busy = false; fail(e); return; }
    setWhelpFinish(l.id, null);
    forget(f);
    // The whelping screens are done with: Back from the litter goes where she was before them.
    const hub = `litter.html?id=${enc(l.id)}`;
    const stack = loadHistory(), top = stack.pop();
    while (stack.length && stack[stack.length - 1].u.includes(hub)) stack.pop();
    if (top) saveHistory([...stack, top]);
    toastNext(`${dam ? `${dam}’s litter` : 'Litter'} marked whelped`);
    location.replace(`${hub}&whelped=1`);
  }
  wireForm(screen, kit, { redraw: draw, onChange: keep, onDate: keep });
  screen.addEventListener('click', (e) => { if (e.target.closest('[data-whelped]')) finish(); });
  draw();
}
