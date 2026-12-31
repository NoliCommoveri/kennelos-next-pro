// waitlist-programs.js — her waitlist programs in the forest look (UI Redesign plan Phase 5,
// §5.10 batch A; the prototype's S.wlprograms and S.wlprogram): groups of families with their
// own fee, place in line, time to answer, passes and pauses.
//   - the list, each with what it changes and how many families are in it (?kennel=<id>);
//   - ?id=<program>: its name, rules (each saved as she picks it, a value of her own typed in),
//     what families read, its icon on the public list, her notes, its families, and Archive or
//     Delete; ?new=1: the same, saved with Save program.
// The rules' choices and words are data/waitlistTab.js. Pro and Demo (proPages.js).
import { waitlistProgramRepo, ReferenceBlockedError } from '../data/waitlistProgramRepo.js';
import { waitlistEntryRepo } from '../data/waitlistEntryRepo.js';
import { contactRepo } from '../data/contactRepo.js';
import { resolveWaitlistKennel } from '../data/waitlistKennel.js';
import { PROGRAM_RULES, ownRule, programLine, familyHref, GROUP_LABEL } from '../data/waitlistTab.js';
import { entryName } from '../data/waitlistRules.js';
import { WAITLIST_PROGRAM_ICON } from '../data/vocab.js';
import { isReadOnly, readOnlyWhy } from '../data/demoMode.js';
import { PROGRAM_ICON_SVG } from '../assets/programIcons.js';
import { esc, param } from '../assets/ui.js';
import { repaint } from '../assets/forestPaint.js';
import { icon } from '../assets/icon.js';
import { row, rows, empty, pill } from '../assets/forestRows.js';
import { formKit, guardLeave, settleForms, wireNotes } from '../assets/forestForm.js';
import { ask } from '../assets/forestAsk.js';
import { toast, toastNext } from '../assets/forestToast.js';
import { redrawAppbar, shellBack } from '../nav.js';

const screen = document.getElementById('screen');
const errorBox = document.getElementById('page-error');
const enc = encodeURIComponent;
const OPEN = ['active', 'approved', 'applied'];
const NEED_WORDS = 'Add what families read first: it shows when they tap the icon.';
let kennel = null, own = [], programs = [], families = new Map(), contacts = new Map();
let p = null;          // the program open, or null on the list
const ui = { rule: null, typing: false, archived: false, icons: false, own: '' };
// A saved program's box she left empty when it can't be: shown as she left it, never saved.
let unsavedText = {};
const kit = formKit(new Proxy({}, { get: (_, k) => unsavedText[k] ?? p?.[k] }), ui);

const paint = (html) => repaint(screen, html);
const url = (q = '') => `waitlist-programs.html?kennel=${enc(kennel.id)}${q}`;
const isNew = () => p && !p.id;
const openFamilies = (id) => (families.get(id) || []).filter((e) => OPEN.includes(e.status));

async function load() {
  const [list, entries, people] = await Promise.all([
    waitlistProgramRepo.getByKennel(kennel.id, { includeArchived: true }), waitlistEntryRepo.getByKennel(kennel.id), contactRepo.getAll({ includeArchived: true })
  ]);
  programs = list.sort((a, b) => a.name.localeCompare(b.name));
  contacts = new Map(people.map((c) => [c.id, c]));
  families = new Map();
  for (const e of entries) if (e.waitlist_program_id) families.set(e.waitlist_program_id, [...(families.get(e.waitlist_program_id) || []), e]);
}

function header(title, sub, action) {
  Object.assign(screen.dataset, { shellTitle: title, shellSub: sub });
  if (action) Object.assign(screen.dataset, { shellAction: 'New', shellActionLabel: 'New program', shellActionGo: `pages/${url('&new=1')}` });
  document.title = `${title} — KennelOS`;
  redrawAppbar();
}
function drawList() {
  header('Programs', own.length > 1 ? kennel.kennel_name : '', true);
  if (!programs.length) { paint(empty('award', 'Give some families their own terms: a waived fee for military, a place ahead for returning buyers.', { btn: 'New program', href: url('&new=1') })); return; }
  const rowOf = (x) => { const n = openFamilies(x.id).length; return row({ icon: 'award', tone: x.is_archived ? 'gray' : 'violet', title: x.name, extra: x.is_archived ? pill(['Archived', 'gray']) : '', sub: `${programLine(x)} · ${n ? `${n} famil${n === 1 ? 'y' : 'ies'}` : 'no families yet'}`, href: url(`&id=${enc(x.id)}`) }); };
  const live = programs.filter((x) => !x.is_archived), arch = programs.filter((x) => x.is_archived);
  paint(`${rows(live.map(rowOf)) || '<p class="lede">Every program is archived.</p>'}${ui.archived && arch.length ? `<div class="group-label">Archived</div>${rows(arch.map(rowOf))}` : ''}
    ${arch.length ? `<button type="button" class="set-link" data-arch>${icon('folder')}${ui.archived ? 'Hide archived' : `${arch.length} archived · Show them`}</button>` : ''}`);
}

function ruleHtml(r) {
  const open = ui.rule === r.k, now = r.value(p);
  const opts = r.opts.map(([label]) => label);
  const shown = opts.includes(now) ? opts : [...opts, now];
  const typing = open && ui.typing;
  return `<div class="q-row"><button type="button" class="q-head" data-rule="${r.k}" aria-expanded="${open}"><span class="q">${esc(r.label)}</span><span class="a">${esc(now)}</span>${icon(open ? 'chevron-up' : 'chevron-down')}</button>${open ? `<div class="q-edit">${shown.map((o) => `<button type="button" class="chip" data-set="${r.k}|${esc(o)}" aria-pressed="${o === now}">${esc(o)}</button>`).join('')}${r.own ? `<button type="button" class="chip own" data-own aria-label="Add your own">${icon('plus')}</button>` : ''}
    ${typing ? `<label>${esc(r.own[0])}<input id="own-value" type="text" inputmode="decimal" autocomplete="off" value="${esc(ui.own)}"${kit.bad('own')}>${kit.note('own')}</label><button type="button" class="chip" data-ownset="${r.k}">Save</button>` : ''}</div>` : ''}</div>`;
}
function drawOne() {
  header(p.name || 'New program', 'Program');
  const fams = openFamilies(p.id);
  const ic = WAITLIST_PROGRAM_ICON.find((i) => i.value === p.public_icon);
  paint(`${kit.formCard('', kit.fIn('name', 'Name', { required: true, ph: 'Military, Cancer support, Returning family' }))}
    <div class="group-label">Rules</div><section class="card"><div class="rows">${PROGRAM_RULES.map(ruleHtml).join('')}</div></section>
    ${kit.formCard('Public description', kit.fText('public_description', 'Shown on family status pages', 'Optional'))}
    <section class="card"><div class="rows"><div class="q-row"><button type="button" class="q-head" data-icons aria-expanded="${ui.icons}"><span class="q">Icon on the public list</span><span class="a">${esc(ic?.label || 'None')}</span>${icon(ui.icons ? 'chevron-up' : 'chevron-down')}</button>${ui.icons ? `<div class="q-edit"><button type="button" class="chip" data-icon="" aria-pressed="${!ic}">None</button>${WAITLIST_PROGRAM_ICON.map((i) => `<button type="button" class="chip" data-icon="${esc(i.value)}" aria-pressed="${p.public_icon === i.value}">${PROGRAM_ICON_SVG[i.value]}${esc(i.label)}</button>`).join('')}</div>` : ''}</div></div></section>
    ${kit.formCard('', kit.fText('notes', 'Your notes'))}
    ${isNew() ? `<button type="button" class="primary-btn" data-create>${icon('check')}Save program</button>` : `<div class="group-label">Assigned families</div>
      <section class="card">${fams.length ? `<div class="rows">${fams.map((e) => row({ icon: 'user-round', title: entryName(e, contacts.get(e.contact_id)), sub: GROUP_LABEL[e.status], href: familyHref(e) })).join('')}</div>` : '<p class="lede pad">No families assigned.</p>'}</section>
      <button type="button" class="set-link" data-archive>${icon('folder')}${p.is_archived ? 'Bring it back' : 'Archive'}</button>
      <button type="button" class="set-link" data-delete>${icon('trash-2')}Delete</button>`}`);
  if (ui.typing) document.getElementById('own-value')?.focus();
}
const draw = () => (p ? drawOne() : drawList());

// Each change to a saved program is kept as she makes it; a new one waits for Save program.
async function change(changes) {
  if (isNew()) { Object.assign(p, changes); return true; }
  if (isReadOnly()) { toast(`${readOnlyWhy()}: nothing is saved`); return false; }
  p = await waitlistProgramRepo.update(p.id, changes);
  return true;
}
async function setRule(changes) {
  if (await change(changes)) { ui.rule = null; if (!isNew()) toast('Saved'); }
  ui.typing = false;
  drawOne();
}
// What a program needs: a name, and words for its icon.
const needs = () => [
  ...(String(kit.state.name || '').trim() ? [] : [['name', 'Add its name']]),
  ...(p.public_icon && !String(kit.state.public_description || '').trim() ? [['public_description', isNew() ? NEED_WORDS : 'Take the icon off first: this is what it says when tapped.']] : [])
];
async function saveText(k, v) {
  const val = v.trim();
  delete unsavedText[k];
  if ((p[k] || '') === val) { recheck(); return; }
  if (k === 'name' && !val && !isNew()) { unsavedText.name = ''; kit.missing(needs); return; }
  if (k === 'public_description' && !val && p.public_icon && !isNew()) { unsavedText.public_description = ''; kit.missing(needs); return; }
  if (await change({ [k]: val }) && !isNew()) { toast('Saved'); if (k === 'name') header(val, 'Program'); }
}
async function create() {
  if (isReadOnly()) { toast(`${readOnlyWhy()}: nothing is saved`); return; }
  if (kit.missing(needs)) return;
  await waitlistProgramRepo.create({ ...p, name: p.name.trim(), kennel_id: kennel.id });
  settleForms();
  toastNext('Program added');
  shellBack(url());
}
async function archive() {
  if (isReadOnly()) { toast(`${readOnlyWhy()}: nothing is saved`); return; }
  if (!p.is_archived && !(await ask({ title: `Archive ${p.name}?`, text: 'New families aren’t offered it. The ones in it keep its rules.', ok: 'Archive' }))) return;
  await (p.is_archived ? waitlistProgramRepo.unarchive(p.id) : waitlistProgramRepo.archive(p.id));
  settleForms();
  toastNext(p.is_archived ? `${p.name} is back` : `${p.name} archived`);
  shellBack(url());
}
async function remove() {
  if (isReadOnly()) { toast(`${readOnlyWhy()}: nothing is saved`); return; }
  if (!(await ask({ title: `Delete ${p.name}?`, text: 'This can’t be undone.', ok: 'Delete' }))) return;
  try {
    await waitlistProgramRepo.hardDelete(p.id);
    settleForms();
    toastNext('Program deleted');
    shellBack(url());
  } catch (e) { toast(e instanceof ReferenceBlockedError ? `${p.name} has families in it. Archive it instead.` : e.message || String(e)); }
}

const run = (fn) => Promise.resolve().then(fn).catch((e) => toast(e.message || String(e)));
const ownSave = () => {
  const r = PROGRAM_RULES.find((x) => x.k === ui.rule), read = () => ownRule(r, ui.own);
  if (!kit.missing(() => (read().error ? [['own', read().error]] : []))) run(() => setRule(read().changes));
};
screen.addEventListener('click', (ev) => {
  const b = ev.target.closest('button');
  if (!b || !screen.contains(b)) return;
  const d = b.dataset;
  if (d.href) location.href = d.href;
  else if ('arch' in d) { ui.archived = !ui.archived; drawList(); }
  else if (d.rule) { ui.rule = ui.rule === d.rule ? null : d.rule; ui.typing = false; drawOne(); }
  else if (d.set) {
    const [k, label] = d.set.split('|'), r = PROGRAM_RULES.find((x) => x.k === k), opt = r.opts.find(([l]) => l === label);
    if (opt && r.value(p) !== label) run(() => setRule(opt[1])); else { ui.rule = null; drawOne(); }
  } else if ('own' in d) { ui.typing = true; ui.own = ''; ui.errs = {}; drawOne(); }
  else if (d.ownset) ownSave();
  else if ('icons' in d) { ui.icons = !ui.icons; drawOne(); }
  else if ('icon' in d) run(async () => {
    if (d.icon && kit.missing(() => (String(p.public_description || '').trim() ? [] : [['public_description', NEED_WORDS]]))) return;
    if (await change({ public_icon: d.icon || null })) { ui.icons = false; if (!isNew()) toast('Saved'); }
    drawOne();
  });
  else if ('create' in d) run(create);
  else if ('archive' in d) run(archive);
  else if ('delete' in d) run(remove);
});
// A new program keeps every keystroke, so a rule picked before leaving a box loses nothing.
screen.addEventListener('input', (ev) => {
  const k = ev.target.dataset?.fv;
  if (k && isNew()) p[k] = ev.target.value;
  else if (k in unsavedText) unsavedText[k] = ev.target.value;
  if (ev.target.id === 'own-value') ui.own = ev.target.value;
  recheck();
});
const recheck = wireNotes(screen, kit, drawOne);
screen.addEventListener('change', (ev) => { const k = ev.target.dataset?.fv; if (k && !isNew()) run(() => saveText(k, ev.target.value)); });
screen.addEventListener('keydown', (ev) => { if (ev.key === 'Enter' && ev.target.id === 'own-value') { ev.preventDefault(); ownSave(); } });

async function main() {
  ({ kennel, own } = await resolveWaitlistKennel(param('kennel')));
  if (!kennel) { paint(empty('house', 'Set up your kennel first.')); return; }
  if (param('id')) {
    const asked = await waitlistProgramRepo.getById(param('id'));
    if (asked && own.some((k) => k.id === asked.kennel_id)) kennel = own.find((k) => k.id === asked.kennel_id);
  }
  await load();
  if (param('new')) p = { name: '', priority: 'standard', passes_count: true, pause_allowed: false, fee_override: null, respond_days_override: null, max_passes_override: null, public_description: '', public_icon: null, notes: '' };
  else if (param('id')) p = programs.find((x) => x.id === param('id')) || null;
  draw();
  // A new program waits for Save program; a saved one keeps each change as she makes it.
  guardLeave(() => (isNew() ? JSON.stringify(p) : '') + (ui.typing ? ui.own : ''));
}
main().catch((e) => {
  errorBox.hidden = false;
  errorBox.innerHTML = `<div class="stub-note warn">${icon('circle-alert')}<span>${esc(e.message || String(e))}</span></div>`;
});
