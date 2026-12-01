// forestToast.js — the forest look's toast (the prototype's toast()): one short line at the
// foot of the app for about three seconds. `toastNext` keeps the line for the next screen, for
// a save that goes back (shown by nav.js when that screen draws). The words wait in
// sessionStorage; a blocked storage just shows nothing.
const NEXT_KEY = 'kennelOS.toastNext';
let timer;

export function toast(msg) {
  const host = document.getElementById('app') || document.body;
  let t = document.getElementById('toast');
  if (!t) { t = document.createElement('div'); t.id = 'toast'; t.className = 'toast'; t.setAttribute('role', 'status'); host.appendChild(t); }
  const long = msg.length > 44;
  t.textContent = msg; t.hidden = false;
  Object.assign(t.style, { whiteSpace: long ? 'normal' : 'nowrap', width: long ? 'min(340px, 86%)' : '', textAlign: 'center' });
  clearTimeout(timer);
  timer = setTimeout(() => { t.hidden = true; }, 3200);
}

export function toastNext(msg) {
  try { sessionStorage.setItem(NEXT_KEY, msg); } catch { /* not kept */ }
}

export function showPendingToast() {
  let msg = null;
  try { msg = sessionStorage.getItem(NEXT_KEY); sessionStorage.removeItem(NEXT_KEY); } catch { /* none */ }
  if (msg) toast(msg);
}
