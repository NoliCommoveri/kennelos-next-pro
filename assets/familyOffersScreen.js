// familyOffersScreen.js — Offers & passes on a waitlist family's page (waitlist-family.html?s=offers;
// UI Redesign plan §5.10 batch B, D53; the prototype's PSEC.offers): their place, a turn or pup
// that's waiting, "Ready now?", their litters with Not this litter, their turns, and Do something.
// The words and rules are data/familyOffers.js, every write is data/waitlistActions.js, and the
// page hands in what it loaded. A turn, a held pup, offering out of order and ending a sale open
// the old family page until batches C and D draw them.
import * as O from '../data/familyOffers.js';
import * as F from '../data/familyHub.js';
import * as W from '../data/waitlistTab.js';
import * as actions from '../data/waitlistActions.js';
import { undoPassHolders, describeOfferChanges } from '../data/waitlistRules.js';
import { offerSpecs } from '../data/waitlistOutbox.js';
import { addDaysToYMD } from '../data/dateUtils.js';
import { offerEmails } from './waitlistEmailUI.js';
import { esc } from './ui.js';
import { icon } from './icon.js';
import { row, rows, pill } from './forestRows.js';
import { ask } from './forestAsk.js';
import { toast, toastNext } from './forestToast.js';

/** `now()` gives { ctx, entry, credit }; `redraw` draws again, `refresh` reads the records first;
 *  `act` runs one change at a time and toasts what went wrong. */
export function familyOffersScreen({ root, now, redraw, refresh, act }) {
  let open = '';                 // the row that's open
  let typed = {};                // what's typed in it
  const set = (key) => {
    open = open === key ? '' : key;
    typed = ['pause', 'notready'].includes(open) ? { until: addDaysToYMD(now().ctx.today, 60) } : {};
  };

  const fold = (key, { ic, tone = '', title, sub = '', extra = '' }, inner) => `<div class="rem${open === key ? ' open' : ''}"><button type="button" class="row" data-open="${esc(key)}" aria-expanded="${open === key}"><span class="row-ic ${tone}">${icon(ic)}</span><span class="row-main"><span class="row-t">${esc(title)}${extra}</span>${sub ? `<span class="row-s">${esc(sub)}</span>` : ''}</span><span class="row-end"><span class="chev">${icon(open === key ? 'chevron-up' : 'chevron-down')}</span></span></button>${open === key ? `<div class="q-edit">${inner()}</div>` : ''}</div>`;
  const still = ({ ic, tone = '', title, sub = '', extra = '', end = '' }) => `<div class="row static"><span class="row-ic ${tone}">${icon(ic)}</span><span class="row-main"><span class="row-t">${esc(title)}${extra}</span>${sub ? `<span class="row-s">${esc(sub)}</span>` : ''}</span>${end ? `<span class="row-end" style="gap:12px">${end}</span>` : ''}</div>`;
  const chip = (what, label, go = false) => `<button type="button" class="chip${go ? ' go' : ''}" data-do="${esc(what)}">${esc(label)}</button>`;
  const link = (what, id, label) => `<button type="button" class="link" data-do="${what}" data-id="${esc(id)}">${esc(label)}</button>`;
  const box = (k, { type = 'text', ph = '', label, attrs = '' }) => `<input data-k="${k}" type="${type}" value="${esc(typed[k] || '')}"${ph ? ` placeholder="${esc(ph)}"` : ''} autocomplete="off" aria-label="${esc(label)}" ${attrs}>`;
  const group = (label, list) => (list.length ? `<div class="group-label">${esc(label)}</div>${rows(list)}` : '');

  // --- the parts ----------------------------------------------------------------------------
  function headHtml(ctx, e) {
    const place = F.placeFor(ctx, e);
    return place.length ? `<section class="card hub-head"><div class="place">${place.map(([n, l]) => `<div><b>${esc(n)}</b><span>${esc(l)}</span></div>`).join('')}</div>
      ${O.isMoved(ctx, e) ? `<div class="hub-line">${icon('move')}Place set by you <button type="button" class="link" data-do="unmove">Undo the move</button></div>` : ''}
      ${O.standing(ctx, e).map((t) => `<div class="hub-line">${esc(t)}</div>`).join('')}</section>` : '';
  }
  function readyHtml(ctx, e) {
    const r = O.readyCard(ctx, e);
    if (!r) return '';
    if (r.title) return rows([still({ ic: r.icon, ...r })]);
    return `<section class="card app-card"><div class="sell-top"><b>Ready now?</b>${pill(['No answer yet', 'amber'])}</div>
      <div class="hub-line">${esc(`Asked ${r.asked} · ${r.then}`)}</div>
      <div class="rows" style="margin:6px -14px -12px">
        ${row({ icon: 'check', tone: 'green', title: 'They told me they’re ready', attr: 'data-do="ready"' })}
        ${fold('notready', { ic: 'clock', title: 'Not ready yet', sub: 'A date and their reason' }, () => `<div class="form-stack"><div class="dates"><label>Until${box('until', { type: 'date', label: 'Until', attrs: `min="${addDaysToYMD(ctx.today, 1)}"` })}</label></div><label>Reason${box('why', { label: 'Reason' })}</label></div>${chip('notready', 'Pause until then', true)}`)}
      </div></section>`;
  }
  function litterHtml(ctx, e, l) {
    const look = { ic: 'paw-print', title: l.name, sub: l.sub, extra: pill(l.pill) };
    if (!l.tap) return still(look);
    return fold(l.key, look, () => {
      if (l.tap === 'back') return `<p class="f-hint">${esc(O.saidLine(ctx, e, l.no))}</p>${chip('back', 'Back in line for it', true)}`;
      const { taps, own } = O.noReasons(ctx);
      return `<p class="f-hint" style="flex-basis:100%"><b>Not this litter?</b> ${taps.length ? 'Tap their reason.' : 'Add their reason.'}${O.passCounts(ctx, e) ? ' It counts as a pass only when their turn comes.' : ''}</p>${taps.map((r) => `<button type="button" class="chip" data-do="no" data-id="${esc(r.id)}">${esc(r.label)}</button>`).join('')}
        ${own ? `<div class="fbar-top"><label>${box('words', { ph: taps.length ? 'Or their words' : 'Their words', label: 'Their words', attrs: 'maxlength="200"' })}</label><button type="button" class="fbtn" data-do="no" data-id="other">Record</button></div>` : ''}`;
    });
  }
  const turnHtml = (t) => still({
    ic: t.out[2], tone: t.out[1], title: t.name, sub: t.sub,
    extra: `${pill(t.out)}${t.counted ? pill(['Counted', 'gray']) : t.forgiven ? pill(['Not counted, by you', 'green']) : ''}`,
    end: [t.undo && link('undopass', t.undo, 'Undo'), t.back && link('unsaid', t.back, 'Changed their mind'), t.forgive && link('forgive', t.forgive, 'Don’t count')].filter(Boolean).join('')
  });
  function doingHtml(ctx, e) {
    const d = O.doing(ctx, e), range = O.rangeFor(ctx, e);
    return group('Do something', [
      d.offer ? row({ icon: 'list-ordered', tone: 'amber', title: 'Offer a turn', sub: 'Out of order', href: W.actHref(e, 'interact') }) : '',
      d.sell ? row({ icon: 'tag', tone: 'blue', title: 'Sell them a pup', sub: 'Any pup, any time', href: `sale.html?new=1&entry=${encodeURIComponent(e.id)}` }) : '',
      fold('move', { ic: 'move', title: 'Change position', sub: 'Type the place you want' }, () => `<div class="fbar-top"><label>#${box('place', { type: 'number', ph: String(range.current ?? ''), label: 'New place', attrs: `inputmode="numeric" min="${range.from}" max="${range.to}" aria-describedby="place-words"` })}</label><button type="button" class="fbtn" data-do="move">Move</button></div><p class="f-hint" id="place-words" aria-live="polite">${esc(O.placeWords(ctx, e, typed.place).text)}</p>`),
      fold('pause', d.paused ? { ic: 'clock', title: `Paused until ${d.paused.until}`, sub: d.paused.why || 'Position held' } : { ic: 'clock', title: 'Pause', sub: 'Position held; no offers until end date' }, () => (d.paused ? chip('unpause', 'End pause', true)
        : `<div class="fbar-top"><label>Until${box('until', { type: 'date', label: 'Until', attrs: `min="${ctx.today}"` })}</label></div><div class="fbar-top"><label>${box('why', { ph: 'Reason (optional)', label: 'Reason' })}</label><button type="button" class="fbtn" data-do="pause">Pause</button></div>`)),
      fold('off', { ic: 'x', tone: 'red', title: 'Remove from list', sub: 'Withdrawn or removed' }, () => `${chip('withdraw', 'Withdrawn')}${chip('remove', 'Removed')}<p class="f-hint">Undo available for 7 days.</p>`)
    ].filter(Boolean));
  }
  function closedHtml(ctx, e) {
    const c = O.closed(ctx, e);
    return group('Do something', [
      c.undo ? row({ icon: 'history', ...c.undo, attr: 'data-do="restore"' }) : '',
      c.offList ? row({ icon: 'globe', title: 'Keep off the list', sub: 'A family page only, for this pup', attr: 'data-do="offlist"' }) : '',
      c.backOut ? row({ icon: 'circle-alert', tone: 'red', title: 'They’re backing out', sub: `Of ${c.pup}`, href: W.actHref(e, 'interact') }) : '',
      c.again ? row({ icon: 'plus', tone: 'blue', title: c.again.title, sub: 'New application, fee and place; their history stays here', attr: 'data-do="again"' }) : '',
      e.status === 'approved' && !e.is_archived ? fold('close', { ic: 'x', tone: 'red', title: 'Close application', sub: 'Withdrawn, or the fee never came' }, () => `${O.CLOSE_WAYS.map(([k, l]) => chip(k, l)).join('')}<p class="f-hint">Undo available for 7 days.</p>`) : ''
    ].filter(Boolean));
  }
  function html() {
    const { ctx, entry: e, credit } = now(), on = e.status === 'active' && !e.is_archived;
    const { turn, held, lost, side } = F.turnNeeds(ctx, e), turns = O.turnRows(ctx, e);
    return `${headHtml(ctx, e)}${rows([turn, held, lost, side].filter(Boolean).map((r) => row(r)))}${readyHtml(ctx, e)}
      ${credit > 0 ? rows([still({ ic: 'hand-coins', tone: 'green', title: `${W.money(credit)} credit`, sub: 'Toward their next pup' })]) : ''}
      ${group('Their litters', O.litterRows(ctx, e).map((l) => litterHtml(ctx, e, l)))}
      ${turns.length ? group('Turns', turns.map(turnHtml)) : turn || held || !on ? '' : '<div class="group-label">Turns</div><section class="card"><p class="lede pad">No offers yet.</p></section>'}
      ${on ? doingHtml(ctx, e) : closedHtml(ctx, e)}`;
  }

  // --- what you do --------------------------------------------------------------------------
  const litterOf = (ctx) => (id) => W.litterName(ctx, (ctx.allLitters || ctx.litters).find((l) => l.id === id));
  const tell = (ctx, res) => describeOfferChanges(res, { nameOf: (id) => W.nameOf(ctx, ctx.entries.find((x) => x.id === id)), litterOf: litterOf(ctx), fmtDate: W.day });
  async function done(msg) { set(''); await refresh(); if (msg) toast(msg); }
  const place = () => { const { ctx, entry } = now(), n = F.placeFor(ctx, entry)[0]; return n ? n[0] : ''; };
  const turnEmail = (e, t, ids) => ({ entryId: e.id, kind: 'offer', extra: { litterIds: ids, respondBy: t.respond_by_date, respondByTime: t.respond_by_time || null } });
  async function leave(how) {
    const { ctx, entry: e } = now(), ends = e.status === 'active' ? O.doing(ctx, e).leaving : [];
    if (ends.length && !(await ask({ title: `Take ${W.nameOf(ctx, e)} off the list?`, text: ends, ok: 'Take them off' }))) return;
    const res = how === 'expire' ? null : how === 'remove' ? await actions.removeByBreeder(e.id) : await actions.withdraw(e.id, { byBreeder: true });
    if (how === 'expire') await actions.markFeeExpired(e.id);
    await done(e.status === 'active' ? 'Removed from list' : 'Application closed');
    const lines = res ? tell(now().ctx, res) : [];
    if (lines.length) await ask({ title: 'Turns updated', text: lines, no: '' });
    if (res && await offerEmails(offerSpecs(res))) await refresh();
  }
  const DO = {
    ready: async (e) => { await actions.recordReadyAnswer(e.id, { answer: 'yes' }); await done('Recorded: ready now'); },
    notready: async (e, ctx) => {
      if (!typed.until || typed.until <= ctx.today) return toast('Pick a date after today');
      if (!String(typed.why || '').trim()) return toast('Add their reason');
      const until = typed.until;
      await actions.recordReadyAnswer(e.id, { answer: 'no', until, reason: typed.why, free: true });
      await done(`Paused until ${W.say(until)}`);
    },
    no: async (e, ctx, id) => {
      const [kind, it] = open.split(':'), words = String(typed.words || '').trim();
      if (id === 'other' && !words) return toast('Add their reason');
      await actions.recordNotThisLitter(e.id, { [kind === 'litter' ? 'litterId' : 'pairingId']: it, reason: { id, text: words } });
      await done('Recorded. Nothing counts until their turn comes.');
    },
    back: async (e, ctx) => {
      const no = O.litterRows(ctx, e).find((l) => l.key === open)?.no;
      if (no) await actions.removePrepass(e.id, O.noTarget(no));
      await done('Back in line for it');
    },
    undopass: async (e, ctx, id) => {
      const offer = ctx.offers.find((o) => o.id === id), [holder] = undoPassHolders(offer, e, { offers: ctx.offers, litters: ctx.litters, pups: ctx.dogs, config: ctx.config });
      const other = holder && W.nameOf(ctx, ctx.entries.find((x) => x.id === holder.entry_id));
      if (!(await ask({
        title: offer.outcome === 'passed' ? 'Undo their pass?' : 'Give their turn back?',
        text: ['Their turn reopens with a new deadline, on every litter of it they still match.', e.status === 'removed' && 'They go back on the list at their old place.', other && `${other} holds the turn now. It ends without a pass, and they’re next again after this one. Let them know.`],
        ok: 'Undo it'
      }))) return;
      const res = await actions.undoPass(id);
      await done(`Their turn is back, answer by ${O.dueWords(res.offer)}.`);
      if (await offerEmails([turnEmail(e, res.offer, res.offers.map((x) => x.litter_id)), ...offerSpecs(res)])) await refresh();
    },
    unsaid: async (e, ctx, id) => {
      const res = await actions.undoPrepass(id);
      await done(res.joined ? `Added to their turn, answer by ${O.dueWords(res.joined)}.` : 'Open to them again');
      if (res.joined && await offerEmails([turnEmail(e, res.joined, res.joined.litter_ids)])) await refresh();
    },
    forgive: async (e, ctx, id) => { await actions.forgivePass(id); await done('Not counted. Nothing else changes.'); },
    move: async (e, ctx) => {
      const w = O.placeWords(ctx, e, typed.place);
      if (!w.ok) return toast(w.text);
      const res = await actions.moveToPlace(e.id, Number(typed.place));
      await done(`Moved to #${res.place}`);
    },
    unmove: async (e) => { await actions.setPositionAnchor(e.id, { date: null }); await done(); toast(`Back at ${place()}`); },
    pause: async (e, ctx) => {
      if (!typed.until || typed.until < ctx.today) return toast(typed.until ? 'Pick a date from today on' : 'Date is required');
      const until = typed.until;
      await actions.pauseFamily(e.id, { until, reason: typed.why });
      await done(`Paused until ${W.say(until)}`);
    },
    unpause: async (e) => { await actions.endPause(e.id); await done('Pause ended'); },
    withdraw: () => leave('withdraw'),
    remove: () => leave('remove'),
    expire: () => leave('expire'),
    restore: async (e) => {
      const undo = { declined: actions.undoDecline, expired: actions.undoExpire, withdrawn: actions.undoWithdrawal }[e.status] || actions.undoRemoval;
      const back = await undo(e.id);
      if (back.status === 'applied') { toastNext('Back to their application'); location.href = F.applicationHref(e); return; }
      await done();
      toast(back.status === 'approved' ? 'Waiting for their fee again' : `Restored at ${place()}`);
    },
    offlist: async (e, ctx) => {
      if (!(await ask({ title: 'Family page only?', text: `${W.nameOf(ctx, e)} comes off the waitlist and keeps a page for ${O.closed(ctx, e).pup}: pickup, add-ons and your messages. You can put them back at the place they held.`, ok: 'Keep off the list' }))) return;
      await actions.setFamilyPageOnly(e.id, true);
      toastNext('Off the list, with a family page');
      location.href = W.familyHref(e);
    },
    again: async (e) => {
      const made = await actions.reapply(e.id);
      toastNext('Started with what they asked for last time');
      location.href = F.applicationHref(made);
    }
  };
  root.addEventListener('click', (ev) => {
    const d = ev.target.closest('button')?.dataset;
    if (!d || !now().entry) return;
    if (d.open) { set(d.open); redraw(); } else if (d.do && DO[d.do]) act(() => { const { ctx, entry } = now(); return DO[d.do](entry, ctx, d.id); });
  });
  root.addEventListener('input', (ev) => {
    const k = ev.target.dataset?.k;
    if (!k) return;
    typed[k] = ev.target.value;
    const words = k === 'place' && document.getElementById('place-words');
    if (words) { const { ctx, entry } = now(); words.textContent = O.placeWords(ctx, entry, typed.place).text; }
  });
  return { html, typing: () => Object.keys(typed).some((k) => typed[k]) };
}
