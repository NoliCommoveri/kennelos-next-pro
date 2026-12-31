// dog-title.js — a dog's Add title and Edit title in the forest look (UI Redesign plan Phase 3,
// batch C, §5.8; the prototype's S.addtitle; §5.7 items 9 and 18). dog-title.html?id=<dog>
// adds one; &i=<n> changes the dog's n-th title (Dog.titles), with Remove this title at the
// foot. The title: chips for the common ones and Other (its letters, with suggestions from
// data/dogTitles); when it was earned (never a future date) and the organization. Several
// typed at once ("GCH CH") add each. Saving writes Dog.titles through dogRepo, which keeps
// them normalized (data/dogTitles.normalizeTitles), and returns to Shows & titles. The Demo
// shows the form and saves nothing. Opened from Shows & titles (+ New, a title's row).
import { dogRepo, dogName as nameOf } from '../data/dogRepo.js';
import { isReadOnly, readOnlyWhy } from '../data/demoMode.js';
import { todayYMD } from '../data/dateUtils.js';
import { normalizeTitles, splitTitleInput, titleSuggestions, sameTitle, MAX_ABBR, MAX_ORGANIZATION } from '../data/dogTitles.js';
import { esc, param } from '../assets/ui.js';
import { repaint } from '../assets/forestPaint.js';
import { icon } from '../assets/icon.js';
import { formKit, wireForm, settleForms } from '../assets/forestForm.js';
import { ask } from '../assets/forestAsk.js';
import { toast, toastNext } from '../assets/forestToast.js';
import { redrawAppbar, shellBack } from '../nav.js';

const screen = document.getElementById('screen');
const errorBox = document.getElementById('page-error');
const enc = encodeURIComponent;
// The common ones, as the prototype offers them; any other goes under Other.
const TITLE_CHOICES = [['CH', 'Champion'], ['GCH', 'Grand Champion'], ['CGC', 'Canine Good Citizen'], ['MH', 'Master Hunter']];

function showError(msg) {
  errorBox.hidden = false;
  errorBox.innerHTML = `<div class="stub-note warn">${icon('circle-alert')}<span>${esc(msg)}</span></div>`;
}
const paint = (html) => repaint(screen, html);

let dog = null;
let index = null; // the title being changed, or null to add
const form = { t: '', other: '', on: '', org: '' };
const ui = { selOpen: null };
const kit = formKit(form, ui);
const back = () => shellBack(`dog.html?id=${enc(dog.id)}&s=shows`);

function draw() {
  const name = nameOf(dog);
  const known = TITLE_CHOICES.find(([v]) => v === form.t);
  paint(`${kit.formCard('', `${kit.fChips('t', 'Title', [...TITLE_CHOICES.map(([v]) => [v, v]), ['other', 'Other']])}
      ${form.t === 'other' ? `${kit.fIn('other', 'Title', { required: true, ph: 'Its letters, like BISS or MACH', attrs: `list="title-suggestions" maxlength="${MAX_ABBR}"` })}<datalist id="title-suggestions">${titleSuggestions().map((a) => `<option value="${esc(a)}"></option>`).join('')}</datalist>` : known ? `<p class="f-hint">${esc(known[1])}</p>` : ''}`)}
    ${kit.formCard('', `<div class="dates">${kit.fIn('on', 'Earned on', { type: 'date', max: todayYMD() })}</div>${kit.fIn('org', 'Organization', { ph: 'AKC, UKC… optional', attrs: `maxlength="${MAX_ORGANIZATION}"` })}`)}
    <p class="f-hint">Shown after ${esc(name)}'s name on your website and dog cards.</p>
    ${kit.saveBar(index != null ? 'Save' : 'Add title')}
    ${index != null ? `<section class="card big-rows danger"><div class="rows"><button type="button" class="row" data-remove><span class="row-ic">${icon('trash-2')}</span><span class="row-main"><span class="row-t">Remove this title</span></span></button></div></section>` : ''}`);
}

async function save() {
  if (isReadOnly()) { toast(`${readOnlyWhy()}: nothing is saved`); return; }
  const typed = () => (form.t === 'other' ? splitTitleInput(form.other) : form.t ? [form.t] : []);
  if (kit.missing(() => [
    ...(typed().length ? [] : [form.t === 'other' ? ['other', 'Type its letters'] : ['t', 'Pick a title']]),
    ...(form.on && form.on > todayYMD() ? [['on', 'Earned on can’t be in the future']] : [])
  ])) return;
  const abbrs = typed();
  const entries = abbrs.map((abbr) => ({ abbr: abbr.slice(0, MAX_ABBR), organization: String(form.org || '').trim(), earned_on: form.on || '' }));
  const list = Array.isArray(dog.titles) ? [...dog.titles] : [];
  if (index != null) list.splice(index, 1, ...entries);
  else {
    const dup = entries.find((t) => list.some((x) => sameTitle(x, t)));
    if (dup && !(await ask({ title: `${nameOf(dog)} already holds ${dup.abbr}`, text: 'Saving adds what’s new to it (a date or an organization).', ok: 'Save' }))) return;
    list.push(...entries);
  }
  try {
    await dogRepo.update(dog.id, { titles: normalizeTitles(list) });
  } catch (e) { toast(e.message || String(e)); return; }
  settleForms();
  toastNext(index != null ? 'Title saved' : `${abbrs.join(' ')} added`);
  back();
}

async function remove() {
  if (isReadOnly()) { toast(`${readOnlyWhy()}: nothing is changed`); return; }
  const t = dog.titles[index];
  if (!(await ask({ title: `Remove ${t.abbr}?`, text: `${nameOf(dog)} no longer shows it. A logged title event stays in History.`, ok: 'Remove' }))) return;
  try {
    await dogRepo.update(dog.id, { titles: dog.titles.filter((_, i) => i !== index) });
  } catch (e) { toast(e.message || String(e)); return; }
  settleForms();
  toastNext(`${t.abbr} removed`);
  back();
}

wireForm(screen, kit, { redraw: draw });
screen.addEventListener('click', (e) => {
  const b = e.target.closest('button');
  if (!b || !screen.contains(b)) return;
  if (b.hasAttribute('data-save')) save();
  else if (b.hasAttribute('data-cancel')) back();
  else if (b.hasAttribute('data-remove')) remove();
});

async function main() {
  const id = param('id');
  dog = id ? await dogRepo.getById(id) : null;
  if (!dog) { showError('That dog isn’t in your records.'); return; }
  const i = param('i');
  const t = i != null && Array.isArray(dog.titles) ? dog.titles[Number(i)] : null;
  if (t) {
    index = Number(i);
    const common = TITLE_CHOICES.some(([v]) => v === t.abbr);
    Object.assign(form, { t: common ? t.abbr : 'other', other: common ? '' : t.abbr, on: t.earned_on || '', org: t.organization || '' });
  }
  const name = nameOf(dog);
  document.title = `${index != null ? 'Edit title' : 'Add title'} · ${name} — KennelOS`;
  Object.assign(screen.dataset, { shellTitle: index != null ? 'Edit title' : 'Add title', shellSub: name });
  redrawAppbar();
  draw();
}

main().catch((e) => showError(e.message || String(e)));
