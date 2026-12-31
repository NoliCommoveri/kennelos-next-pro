// listState.js — what she set on a list in the forest look (its search words, filters and
// List / Tiles view), kept for this browser tab so a list is as she left it when she comes
// back from a record (UI Redesign plan Phase 3; the prototype keeps it for the session).
// sessionStorage, like the shell's back history; a blocked storage just starts fresh.

const KEY = 'kennelOS.listState';

function readAll() {
  try { return JSON.parse(sessionStorage.getItem(KEY) || '{}') || {}; } catch { return {}; }
}

export const blankFilter = () => ({ range: 'all', from: '', to: '', sel: {}, sort: '' });

// One list's state: { q, f, view }.
export function getListState(key) {
  const s = readAll()[key] || {};
  return { q: typeof s.q === 'string' ? s.q : '', f: { ...blankFilter(), ...(s.f || {}), sel: { ...((s.f || {}).sel || {}) } }, view: s.view === 'tiles' ? 'tiles' : 'list', showArchived: Boolean(s.showArchived) };
}

export function setListState(key, state) {
  const all = readAll();
  all[key] = state;
  try { sessionStorage.setItem(KEY, JSON.stringify(all)); } catch { /* private mode: not kept */ }
}

// The view is shared by every dog list (the prototype's ui.dogView).
export function getSharedView(key) { return readAll()[`view:${key}`] === 'tiles' ? 'tiles' : 'list'; }
export function setSharedView(key, view) {
  const all = readAll();
  all[`view:${key}`] = view;
  try { sessionStorage.setItem(KEY, JSON.stringify(all)); } catch { /* not kept */ }
}

// How a list is grouped, when it offers a switch (Pups: plan or litter).
export function getListGroup(key) { return readAll()[`group:${key}`] || ''; }
export function setListGroup(key, group) {
  const all = readAll();
  all[`group:${key}`] = group;
  try { sessionStorage.setItem(KEY, JSON.stringify(all)); } catch { /* not kept */ }
}
