// dogPedigreeView.js — a dog's Pedigree in the forest look (UI Redesign plan Phase 3, batch B,
// §5.8; the prototype's S.pedigree): dog.html?id=&s=pedigree, loaded only when opened.
//   - the head: the dog, how many ancestors are entered, 3 / 4 / 5 generations, and Centre on
//     (any dog, a pedigree-only ancestor too);
//   - the tree: a column per generation, each box a sire (blue edge) or dam (rose); a tap
//     centres on that dog. Press and hold a box (on a computer, hold the mouse button,
//     right-click, or the context-menu key) to fix that spot (§5.7 item 13): a dog on file of
//     that sex, a new pedigree-only dog, or clear it; a gap's + does the same. The rules are
//     data/pedigreeEdit.js's (no loops; a pedigree-only dog of the other sex is corrected; a
//     pup whose new parent isn't its litter's asks: the whole litter, or just this pup);
//   - Offspring, a card per litter (#offspring lands here), then Open the dog and Import.
// A spot under a dog that can't be edited (Lite's departed dogs) doesn't open the fix; the
// Demo is read-only.
import { dogRepo, dogName } from '../data/dogRepo.js';
import { litterRepo } from '../data/litterRepo.js';
import { editionFlags } from '../data/editionConfig.js';
import { isReadOnly, readOnlyWhy } from '../data/demoMode.js';
import { titlesOf, displayName } from '../data/dogTitles.js';
import { ROLE_FIELD, spotCandidates, sexCorrectable, spotFixable, litterParentMismatch, setParent, addNewParent } from '../data/pedigreeEdit.js';
import { esc, safeHref } from './ui.js';
import { icon } from './icon.js';
import { toTop } from './forestPaint.js';
import { formKit, wireForm, settleForms } from './forestForm.js';
import { menu } from './forestMenu.js';
import { toast } from './forestToast.js';

const enc = encodeURIComponent;
const chev = `<span class="chev">${icon('chevron-right')}</span>`;
const GEN_HEAD = ['Parents', 'Grandparents', 'Great-grand', '3× great', '4× great'];
const HOLD_MS = 550;
const SHORT_LIST = 6;
const byName = (a, b) => dogName(a).localeCompare(dogName(b), undefined, { sensitivity: 'base', numeric: true });

/**
 * The tree as columns: cols[g] is generation g + 1, 2^(g+1) spots, each
 * { dog, childId, role } (dog null for a gap; childId null under a gap).
 */
export function pedColumns(rootId, byId, gens) {
  const cols = [];
  let level = [rootId];
  for (let g = 0; g < gens; g++) {
    const next = [];
    level.forEach((c) => {
      const child = c ? byId.get(c) : null;
      next.push({ dog: child?.sire_id ? byId.get(child.sire_id) || null : null, childId: child ? c : null, role: 'sire' });
      next.push({ dog: child?.dam_id ? byId.get(child.dam_id) || null : null, childId: child ? c : null, role: 'dam' });
    });
    cols.push(next);
    level = next.map((n) => n.dog?.id || null);
  }
  return cols;
}

/** Offspring by litter, oldest litter first: [{ title, pups }] (males, then females). */
export function offspringByLitter(rootId, dogs, litters, byId) {
  const pups = dogs.filter((d) => !d.is_archived && (d.sire_id === rootId || d.dam_id === rootId));
  const groups = new Map();
  for (const p of pups) {
    const k = p.litter_id || '';
    if (!groups.has(k)) groups.set(k, []);
    groups.get(k).push(p);
  }
  const sexOrder = { male: 0, female: 1 };
  const oldest = (list) => list.map((p) => p.date_of_birth).filter(Boolean).sort()[0] || '';
  const label = (l) => {
    if (!l) return 'No litter recorded';
    if (l.nickname) return l.nickname;
    const n = (id) => dogName(byId.get(id)) || '?';
    return `${n(l.dam_id)} × ${n(l.sire_id)}`;
  };
  return [...groups].map(([k, list]) => ({
    title: label(litters.find((l) => l.id === k)),
    born: oldest(list),
    pups: list.sort((a, b) => (sexOrder[a.sex] ?? 2) - (sexOrder[b.sex] ?? 2) || byName(a, b))
  })).sort((a, b) => (!a.born) - (!b.born) || a.born.localeCompare(b.born));
}

export async function mountPedigree({ screen, paint, dog: start }) {
  const root = start;
  let dogs = [];
  let byId = new Map();
  let litters = [];
  let gens = 4;
  const ui = { selOpen: null, fix: null }; // fix: { childId, role, mode: 'pick' | 'new' }
  const form = {};
  const kit = formKit(form, ui);
  const canOpen = (d) => d && !(d.is_archived && !editionFlags.archivedDogLinks);

  async function load() {
    [dogs, litters] = await Promise.all([
      dogRepo.getAll({ includeArchived: true, includePedigreeOnly: true }),
      litterRepo.getAll({ includeArchived: true })
    ]);
    byId = new Map(dogs.map((d) => [d.id, d]));
  }

  const names = (d) => {
    const full = displayName(d, titlesOf(d)) || dogName(d) || '(unnamed)';
    return d.call_name && full !== d.call_name ? { name: d.call_name, sub: full } : { name: full, sub: '' };
  };
  function node(n) {
    const fixable = n.childId && spotFixable(byId.get(n.childId), editionFlags) && !isReadOnly();
    const fix = fixable ? ` data-pedfix="${esc(n.childId)}|${n.role}"` : '';
    const sx = n.role === 'sire' ? 'm' : 'f';
    if (!n.dog) {
      return fixable
        ? `<button type="button" class="ped-node add" data-pedgap="${esc(n.childId)}|${n.role}"${fix} aria-label="Add the ${n.role}">${icon('plus')}${n.role === 'sire' ? 'Sire' : 'Dam'}</button>`
        : n.childId ? '<span class="ped-node unknown">Not entered</span>' : '<span class="ped-node none"></span>';
    }
    const { name, sub } = names(n.dog);
    const go = canOpen(n.dog) ? ` data-href="dog.html?id=${enc(n.dog.id)}&s=pedigree"` : '';
    return `<button type="button" class="ped-node ${sx}"${go}${fix} aria-label="${esc(name)}${fixable ? '. Press and hold to change this spot' : ''}"><b>${esc(name)}</b><small>${esc(sub || (n.dog.pedigree_only ? 'Pedigree only' : ' '))}</small></button>`;
  }

  function fixCard() {
    const f = ui.fix;
    if (!f) return '';
    const child = byId.get(f.childId);
    const title = `${f.role === 'sire' ? 'Sire' : 'Dam'} of ${dogName(child) || 'this dog'}`;
    if (f.mode === 'pick') {
      const current = child?.[ROLE_FIELD[f.role]] || null;
      const cands = spotCandidates(dogs, f.childId, f.role, current).filter((d) => d.id !== current);
      const ok = cands.filter((d) => !sexCorrectable(d, f.role)).sort(byName);
      const wrong = cands.filter((d) => sexCorrectable(d, f.role)).sort(byName);
      const opt = (d) => [d.id, `${dogName(d) || '(unnamed)'}${d.registration_number ? ` · ${d.registration_number}` : ''}`];
      const opts = [['', 'Choose a dog'],
        ...(ok.length ? [{ group: 'On file', opts: ok.map(opt) }] : []),
        ...(wrong.length ? [{ group: `Recorded as ${f.role === 'sire' ? 'female' : 'male'}: made ${f.role === 'sire' ? 'male' : 'female'} if put here`, opts: wrong.map(opt) }] : [])];
      return kit.formCard(title, `${kit.fSel('pick', 'Put here', opts)}${kit.saveBar('Put here', 'data-pedsave')}`);
    }
    return kit.formCard(title, `${kit.fIn('registered_name', 'Registered name', { required: true, ph: 'As it reads on the pedigree' })}
      ${kit.fIn('registration_number', 'Registration number', { ph: 'Optional, e.g. NP806704/02', hint: 'Added as a pedigree-only dog. A number already on one of your dogs uses that dog.' })}
      ${kit.saveBar('Add', 'data-pedsave')}`);
  }

  function draw() {
    const cols = pedColumns(root.id, byId, gens);
    const total = cols.reduce((n, c) => n + c.length, 0);
    const known = cols.reduce((n, c) => n + c.filter((x) => x.dog).length, 0);
    const { name } = names(root);
    const sx = root.sex === 'male' ? 'm' : root.sex === 'female' ? 'f' : '';
    const akcUrl = root.pedigree_links?.[0]?.url;
    const roots = dogs.filter((d) => !d.is_archived || d.id === root.id).sort(byName).map((d) => [d.id, dogName(d) || '(unnamed)']);
    const kids = offspringByLitter(root.id, dogs, litters, byId);
    const fixable = spotFixable(root, editionFlags) && !isReadOnly();
    paint(`${fixCard()}
      <section class="card hub-head"><div class="hub-pills">${sx ? `<span class="sex ${sx}">${sx === 'm' ? 'M' : 'F'}</span>` : ''}<b class="ped-root">${esc(name)}</b>${root.pedigree_only ? '<span class="pill gray">Pedigree only</span>' : ''}</div><div class="hub-line">${known} of ${total} ancestors entered in ${gens} generations</div>
        <div class="chips">${[3, 4, 5].map((n) => `<button type="button" class="chip" data-pedgen="${n}" aria-pressed="${gens === n}">${n} generations</button>`).join('')}</div>
        ${kit.pickBox('pedroot', 'Centre on', root.id, roots, (v) => `data-href="dog.html?id=${enc(v)}&s=pedigree"`, { aria: 'Centre on another dog' })}</section>
      ${fixable ? '<p class="f-hint" style="margin:0 4px">Tap a dog to centre on it. Press and hold (or right-click) to change or clear that spot.</p>' : ''}
      <div class="card ped-wrap"><div class="ped" style="--gens:${gens}">${cols.map((c, g) => `<div class="ped-gh">${GEN_HEAD[g]}</div>`).join('')}${cols.map((c) => `<div class="ped-col">${c.map(node).join('')}</div>`).join('')}</div></div>
      ${kids.length ? `<div class="group-label" id="offspring" style="scroll-margin-top:16px">Offspring</div>${kids.map((l) => `<section class="card"><div class="section-h"><h2>${esc(l.title)}</h2><span class="hub-line">${l.pups.length} ${l.pups.length === 1 ? 'puppy' : 'puppies'}</span></div><div class="rows">${l.pups.map((p) => `<button type="button" class="row"${canOpen(p) ? ` data-href="dog.html?id=${enc(p.id)}"` : ''}><span class="row-ic">${icon('dog')}</span><span class="row-main"><span class="row-t">${esc(dogName(p) || '(unnamed)')}</span><span class="row-s">${p.sex === 'male' ? 'Male' : p.sex === 'female' ? 'Female' : 'Sex not recorded'}</span></span><span class="row-end">${chev}</span></button>`).join('')}</div></section>`).join('')}` : ''}
      <section class="card"><div class="rows">
        <button type="button" class="row" data-href="dog.html?id=${enc(root.id)}"><span class="row-ic">${icon('dog')}</span><span class="row-main"><span class="row-t">Open ${esc(name)}</span><span class="row-s">Dog record</span></span><span class="row-end">${chev}</span></button>
        <button type="button" class="row" data-href="pedigree-import.html"><span class="row-ic">${icon('arrow-down-up')}</span><span class="row-main"><span class="row-t">Import pedigrees</span><span class="row-s">From a file or an AKC link</span></span><span class="row-end">${chev}</span></button>
        ${akcUrl ? `<a class="row" href="${esc(safeHref(akcUrl))}" target="_blank" rel="noopener noreferrer"><span class="row-ic">${icon('globe')}</span><span class="row-main"><span class="row-t">See the AKC pedigree</span><span class="row-s">Opens on the AKC’s site</span></span></a>` : ''}
      </div></section>`);
  }

  // A pup's new parent that isn't its litter's: the whole litter, or just this pup?
  async function litterScope(child, role, parentId) {
    const litter = child.litter_id ? await litterRepo.getById(child.litter_id) : null;
    if (!litterParentMismatch(child, litter, role, parentId)) return 'this';
    const was = dogName(byId.get(litter[ROLE_FIELD[role]])) || 'another dog';
    const pup = dogName(child) || 'this pup';
    const who = dogName(byId.get(parentId)) || 'the new dog';
    return menu({ title: `Change the litter’s ${role} too?`, lede: `${pup}’s litter has ${was} as its ${role}. Is ${who} the ${role} of the whole litter, or just ${pup}’s?`, rows: [
      { value: 'all', icon: 'users', tone: 'green', title: 'The whole litter', sub: `Every pup on ${was}` },
      { value: 'this', icon: 'dog', title: `Just ${pup}`, sub: 'A split litter' }
    ] });
  }

  async function done(msg) {
    ui.fix = null;
    settleForms();
    ui.selOpen = null;
    Object.keys(form).forEach((k) => delete form[k]);
    await load();
    draw();
    toast(msg);
  }

  async function put(childId, role, parentId) {
    const child = byId.get(childId);
    const scope = await litterScope(child, role, parentId);
    if (!scope) return;
    try { await setParent(childId, role, parentId, { litter: scope }); } catch (e) { toast(e.message || String(e)); return; }
    done(`${dogName(byId.get(parentId))} is ${dogName(child)}’s ${role}`);
  }

  async function addNew() {
    const { childId, role } = ui.fix;
    const child = byId.get(childId);
    const typed = { registered_name: form.registered_name || '', registration_number: form.registration_number || '' };
    try {
      let r = await addNewParent(childId, role, typed);
      let scope = null;
      if (r.matches) {
        const pick = await menu({ title: `Use ${dogName(r.matches[0])} already on file?`, lede: 'Using it keeps one record wherever that dog appears, so a shared ancestor shows as shared.', rows: [
          ...r.matches.slice(0, 3).map((d) => ({ value: d.id, icon: 'dog', tone: 'green', title: `Use ${dogName(d)}`, sub: d.registration_number || 'On file' })),
          { value: 'new', icon: 'plus', title: 'No, a different dog' }
        ] });
        if (pick == null) return;
        const matchId = pick === 'new' ? null : pick;
        if (matchId) { scope = await litterScope(child, role, matchId); if (!scope) return; }
        r = await addNewParent(childId, role, { ...typed, matchId, litter: scope || 'this' });
      }
      if (!scope && r.dog && !r.reused) {
        await load();
        if (await litterScope(byId.get(childId), role, r.dog.id) === 'all') await setParent(childId, role, r.dog.id, { litter: 'all' });
      }
      done(`${dogName(r.dog)} is ${dogName(child)}’s ${role}`);
    } catch (e) { toast(e.message || String(e)); }
  }

  async function fixMenu(childId, role) {
    if (isReadOnly()) { toast(`${readOnlyWhy()}: nothing is changed`); return; }
    const child = byId.get(childId);
    if (!child || !spotFixable(child, editionFlags)) return;
    const current = byId.get(child[ROLE_FIELD[role]]) || null;
    const cands = spotCandidates(dogs, childId, role, current?.id).filter((d) => d.id !== current?.id && !sexCorrectable(d, role));
    const sameBreed = (d) => (child.breed && d.breed === child.breed ? 0 : 1);
    const short = [...cands].sort((a, b) => sameBreed(a) - sameBreed(b) || (a.pedigree_only - b.pedigree_only) || byName(a, b)).slice(0, SHORT_LIST);
    const rows = [
      ...short.map((d, i) => ({ value: `set:${d.id}`, icon: 'dog', title: dogName(d) || '(unnamed)', sub: d.registration_number || (d.pedigree_only ? 'Pedigree only' : 'On file'), group: i === 0 ? 'Put here' : '' })),
      { value: 'pick', icon: 'search', title: 'Another dog on file', sub: 'Choose from all your dogs', group: short.length ? '' : 'Put here' },
      { value: 'new', icon: 'plus', tone: 'green', title: `Add a new ${role}`, sub: 'A pedigree-only dog' },
      ...(current ? [{ value: 'clear', icon: 'x', tone: 'red', title: 'Clear this spot', sub: 'Unknown again; the dog stays on file' }] : []),
      ...(current && canOpen(current) ? [{ value: 'open', icon: 'pencil', title: `Open ${dogName(current)}`, sub: 'Edit its details' }] : [])
    ];
    const pick = await menu({ title: `${dogName(child) || 'This dog'}’s ${role}`, lede: current ? `Now: ${dogName(current)}` : 'Nobody recorded', rows });
    if (!pick) return;
    if (pick.startsWith('set:')) { put(childId, role, pick.slice(4)); return; }
    if (pick === 'clear') {
      try { await setParent(childId, role, null); } catch (e) { toast(e.message || String(e)); return; }
      done(`${dogName(child)}’s ${role} cleared`);
      return;
    }
    if (pick === 'open') { location.href = `dog.html?id=${enc(current.id)}`; return; }
    settleForms();
    Object.keys(form).forEach((k) => delete form[k]);
    ui.fix = { childId, role, mode: pick };
    draw();
    toTop(screen); // its card is the page's first
  }

  // Press and hold (550 ms) or right-click / the context-menu key: the fix. A held press
  // never also taps through to centring.
  let hold = null;
  let fired = false;
  const spotOf = (el) => el.dataset.pedfix.split('|');
  screen.addEventListener('pointerdown', (e) => {
    fired = false;
    clearTimeout(hold);
    const n = e.target.closest('[data-pedfix]');
    if (!n || (e.pointerType === 'mouse' && e.button !== 0)) return;
    hold = setTimeout(() => { fired = true; fixMenu(...spotOf(n)); }, HOLD_MS);
  });
  for (const t of ['pointerup', 'pointercancel', 'pointerleave', 'pointermove']) {
    screen.addEventListener(t, (e) => {
      if (t === 'pointermove' && Math.abs(e.movementX || 0) + Math.abs(e.movementY || 0) < 4) return;
      clearTimeout(hold);
    }, true);
  }
  screen.addEventListener('contextmenu', (e) => {
    const n = e.target.closest('[data-pedfix]');
    if (!n) return;
    e.preventDefault();
    clearTimeout(hold);
    if (fired) return;
    fixMenu(...spotOf(n));
  });
  screen.addEventListener('click', (e) => {
    if (fired && e.target.closest('[data-pedfix]')) { e.stopImmediatePropagation(); e.preventDefault(); fired = false; return; }
    fired = false;
    const b = e.target.closest('button');
    if (!b || !screen.contains(b)) return;
    if (b.dataset.pedgap) { e.stopImmediatePropagation(); fixMenu(...b.dataset.pedgap.split('|')); return; }
    if (b.dataset.pedgen) { gens = Number(b.dataset.pedgen); draw(); return; }
    if (b.hasAttribute('data-cancel') && ui.fix) { ui.fix = null; draw(); return; }
    if (b.hasAttribute('data-pedsave') && ui.fix) {
      if (ui.fix.mode === 'pick') {
        if (kit.missing(() => (form.pick ? [] : [['pick', 'Choose a dog']]))) return;
        put(ui.fix.childId, ui.fix.role, form.pick);
      } else if (!kit.missing(() => (String(form.registered_name || '').trim() ? [] : [['registered_name', 'Type the registered name']]))) addNew();
    }
  }, true);
  wireForm(screen, kit, { redraw: draw, inline: true });

  await load();
  draw();
  if (location.hash === '#offspring') document.getElementById('offspring')?.scrollIntoView();
}
