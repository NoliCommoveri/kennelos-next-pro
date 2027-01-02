// familyFeeScreen.js — Fee on a waitlist family's page (waitlist-family.html; UI Redesign plan
// §5.10 batch B, §5.7 item 38; the prototype's PSEC.fee, S.feeedit and S.feecredit):
//   - ?s=fee: the fee, marking it received, joining with no fee, and their credits;
//   - ?s=feeedit: its amount, dates, method and what happens to it if they buy;
//   - ?s=credit&credit=<id>: one credit, or a new one without the id.
// The words and rules are data/familyFee.js, every write is data/waitlistActions.js, and the page
// hands in what it loaded.
import * as M from '../data/familyFee.js';
import * as F from '../data/familyHub.js';
import * as W from '../data/waitlistTab.js';
import * as actions from '../data/waitlistActions.js';
import { isFamilyPageOnly, feeOutcome } from '../data/waitlistRules.js';
import { PAYMENT_METHODS } from '../data/vocab.js';
import { editionFlags } from '../data/editionConfig.js';
import { offerEmails } from './waitlistEmailUI.js';
import { esc } from './ui.js';
import { icon } from './icon.js';
import { row, rows, pill, setLink, empty } from './forestRows.js';
import { formKit, wireForm, settleForms, unsaved } from './forestForm.js';
import { ask } from './forestAsk.js';
import { toast, toastNext } from './forestToast.js';
import { shellBack } from '../nav.js';

/** `now()` gives { ctx, entry, sale, alloc }; `header(title, edit)` names the screen; `redraw`
 *  draws again, `refresh` reads the records first; `act` runs one change at a time. */
export function familyFeeScreen({ root, section, creditId, now, header, redraw, refresh, act }) {
  let form = null, kit = null, nofee = false; // nofee: "Add them with no fee" is open
  const ui = { selOpen: null };
  // A method typed elsewhere (an import, the payment service) keeps its chip.
  const methods = () => (form.how && !PAYMENT_METHODS.includes(form.how) ? [...PAYMENT_METHODS, form.how] : PAYMENT_METHODS);
  const methodChips = () => kit.fChips('how', 'Method', methods(), { toggle: true });
  const receiptHref = (e) => `invoice.html?source=family&entry=${encodeURIComponent(e.id)}&doc=receipt&cfg=${encodeURIComponent(JSON.stringify({ v: 2, pick: 'fee' }))}`;
  const credit = () => M.creditOf(now().entry, creditId);

  // The form starts once, from the records as they opened; it's kept while it's typed in.
  function start() {
    const { ctx, entry: e } = now();
    if (!kit) {
      form = {};
      kit = formKit(form, ui);
      wireForm(root, kit, { redraw, onDate: redraw });
    }
    if (unsaved()) return;
    Object.assign(form, section === 'feeedit' ? M.feeDraft(e) : section === 'credit' ? M.creditDraft(ctx, credit()) : { ...M.receiveDraft(ctx, e), nofee: ctx.today });
  }

  // --- Fee ----------------------------------------------------------------------------------
  function receiveHtml(ctx, e) {
    const at = (date) => W.placeIfJoined({ ...ctx, entries: ctx.entries.filter((x) => x.id !== e.id) }, { programId: e.waitlist_program_id, date: date || ctx.today });
    if (!M.owesFee(e)) {
      return `<section class="card app-card"><div class="f-head"><h2>Add them to the list</h2></div><div class="form-stack"><div class="dates">${kit.fIn('date', 'From', { type: 'date' })}</div></div>
        <p class="f-hint">${at(form.date) ? `Position: #${at(form.date)}` : ''}</p><button type="button" class="primary-btn" data-fee="join">${icon('check')}Add to the list</button></section>`;
    }
    const part = M.creditOnFee(e, form.amount), left = Number(form.amount) - part;
    return `${M.paysOnline(ctx, e) ? `<div class="stub-note">${icon('link')}<span>Their status page has a link to pay it. Paid online, it’s marked received by itself.</span></div>` : ''}
      <section class="card app-card"><div class="f-head"><h2>Record payment</h2></div>${methodChips()}<div class="form-stack"><div class="dates">${kit.fIn('amount', 'Amount ($)', { type: 'number' })}${kit.fIn('date', 'Date', { type: 'date' })}</div>${kit.fIn('ref', 'Reference', { ph: 'Check number, note' })}</div>
      ${part > 0 ? `<p class="f-hint">${esc(left > 0 ? `Their credit pays ${W.money(part)} of it, so they send ${W.money(left)}. Enter the whole fee.` : 'Their credit pays all of it.')}</p>` : ''}
      <p class="f-hint">Position on receipt: #${at(form.date)}</p>
      <button type="button" class="primary-btn" data-fee="received">${icon('check')}Fee received</button></section>
      <section class="card"><div class="rows"><div class="rem${nofee ? ' open' : ''}"><button type="button" class="row" data-fee="open" aria-expanded="${nofee}"><span class="row-ic">${icon('list-ordered')}</span><span class="row-main"><span class="row-t">Add them with no fee</span><span class="row-s">Their place starts on the date you choose</span></span><span class="row-end"><span class="chev">${icon(nofee ? 'chevron-up' : 'chevron-down')}</span></span></button>${nofee ? `<div class="q-edit"><div class="fbar-top"><label>From<input data-fv="nofee" type="date" value="${esc(form.nofee)}"></label><button type="button" class="fbtn" data-fee="nofee">Add to the list</button></div></div>` : ''}</div></div></section>`;
  }
  function feeHtml() {
    const { ctx, entry: e, sale, alloc } = now(), only = isFamilyPageOnly(e);
    const c = M.feeCard(ctx, e, { pupId: sale?.sale.dog_id });
    const card = only ? '' : `<section class="card hub-head"><div class="hub-pills"><b class="big-amt">${esc(c.amount)}</b>${pill(c.pill)}</div>
      ${c.lines.map((t) => `<div class="hub-line">${esc(t)}</div>`).join('')}
      ${M.canUndo(ctx, e) ? `<button type="button" class="set-link" data-fee="undo">${icon('history')}${feeOutcome(e) === 'paid' ? 'Undo fee received' : 'Undo adding them'}</button>` : ''}</section>`;
    const used = M.usedLine(alloc);
    return `${card}${!only && M.isDue(e) ? receiveHtml(ctx, e) : ''}
      ${rows([
        !only && editionFlags.invoicing && feeOutcome(e) === 'paid' ? row({ icon: 'receipt', title: 'Fee receipt', sub: 'Print, share or save as PDF', href: receiptHref(e) }) : '',
        ...M.creditRows(ctx, e, alloc).map((x) => row({ icon: 'hand-coins', tone: 'green', title: x.title, sub: x.sub, href: F.creditHref(e, x.id) })),
        row({ icon: 'plus', title: 'Add credit', sub: 'Money you already have from them', href: F.creditHref(e) })
      ].filter(Boolean))}
      ${used ? `<p class="f-hint">${esc(used)}</p>` : ''}
      ${only ? '' : setLink('Fee settings', `kennel.html?id=${encodeURIComponent(ctx.kennel.id)}#waitlist-settings`)}`;
  }

  // --- Edit fee, and a credit ---------------------------------------------------------------
  const radios = (k, label, opts) => `<div class="f-group" role="radiogroup" aria-label="${esc(label)}"><div class="group-label">${esc(label)}</div><div class="radios">${opts.map(([v, t]) => `<button type="button" class="radio" role="radio" aria-checked="${form[k] === v}" data-fc="${k}|${v}"><span class="radio-dot"></span><span class="radio-t">${esc(t)}</span></button>`).join('')}</div></div>`;
  function editHtml() {
    const { ctx, entry: e } = now(), has = M.feeFields(e), place = M.placeLine(ctx, e, form.on);
    if (!M.canEditFee(e) || isFamilyPageOnly(e)) return empty('badge-dollar-sign', 'There’s no fee to change here.');
    return `${kit.formCard('', `${has.fee ? `<div class="dates">${kit.fIn('amount', 'Amount ($)', { type: 'number' })}${has.due ? kit.fIn('due', 'Pay by', { type: 'date' }) : ''}</div>` : ''}
        ${has.got ? `<div class="dates">${kit.fIn('on', feeOutcome(e) === 'paid' ? 'Received' : 'Joined the list', { type: 'date' })}${has.fee ? kit.fIn('ref', 'Reference', { ph: 'Check number, note' }) : ''}</div>${place ? `<p class="f-hint">${esc(place)}</p>` : ''}` : ''}
        ${has.got && has.fee ? methodChips() : ''}
        ${has.fee ? radios('keep', 'If they buy a pup', M.KEEP) : ''}`)}${kit.saveBar()}`;
  }
  function creditHtml() {
    const c = credit();
    if (creditId && !c) return empty('hand-coins', 'That credit has been removed.');
    return `${kit.formCard('', `<div class="dates">${kit.fIn('amount', 'Amount ($)', { type: 'number', required: true })}${kit.fIn('date', 'Received', { type: 'date' })}</div>${methodChips()}${kit.fIn('note', 'Note', { ph: 'Early deposit for a spring pup' })}${kit.fChips('uses', 'Pays toward', M.USES, { multi: true })}`)}
      ${kit.saveBar(c ? 'Save' : 'Add credit')}
      ${c ? `<button type="button" class="set-link" data-fee="drop">${icon('trash-2')}Remove this credit</button>` : ''}`;
  }

  function html() {
    start();
    const { entry: e } = now();
    if (section === 'feeedit') { header(feeOutcome(e) === 'waived' ? 'Edit' : 'Edit fee'); return editHtml(); }
    if (section === 'credit') { header(credit() ? 'Credit' : 'Add credit'); return creditHtml(); }
    if (isFamilyPageOnly(e)) header('Credits'); else header('Fee', M.canEditFee(e) ? F.feeEditHref(e) : '');
    return feeHtml();
  }

  // --- what you do --------------------------------------------------------------------------
  const back = (msg) => { settleForms(); toastNext(msg); shellBack(F.feeHref(now().entry)); };
  async function join(paid) {
    const { ctx, entry } = now();
    await actions.feeReceived(entry.id, paid);
    settleForms();
    nofee = false;
    await refresh();
    const e = now().entry, no = F.placeFor(now().ctx, e)[0]?.[0];
    toast(`${W.nameOf(ctx, e)} is on the list${no ? ` at ${no}` : ''}${paid.amount == null ? ', no fee' : ''}`);
    await offerEmails([{ entryId: e.id, kind: 'on_list', extra: {} }]);
  }
  const DO = {
    open: () => { nofee = !nofee; redraw(); },
    received: async () => {
      if (kit.missing(() => M.receiveProblems(form))) return;
      await join({ date: form.date, amount: form.amount, method: form.how, reference: form.ref.trim() });
    },
    nofee: () => (form.nofee ? join({ date: form.nofee, amount: null }) : toast('Date is required')),
    join: () => (form.date ? join({ date: form.date, amount: null }) : toast('Date is required')),
    undo: async () => {
      const { ctx, entry: e } = now(), paid = feeOutcome(e) === 'paid', again = M.feeAgain(ctx, e);
      if (!(await ask({
        title: paid ? 'Fee not received?' : 'Take them back off the list?',
        text: [`They go back to Fees due${!paid && again ? `, owing ${W.money(again)},` : ''} and lose this place until ${again ? 'it’s in' : 'you add them again'}.`, 'If you emailed them that they’re on the list, let them know.'],
        ok: 'Undo'
      }))) return;
      await actions.undoFeeReceived(e.id);
      await refresh();
      toast('Back to Fees due');
    },
    drop: async () => {
      const c = credit();
      if (!(await ask({ title: `Remove the ${W.money(c.amount)} credit?`, text: 'It no longer comes off what they owe. Anything already marked paid stays.', ok: 'Remove' }))) return;
      await actions.removeCredit(now().entry.id, c.id);
      back('Credit removed');
    }
  };
  async function save() {
    const { ctx, entry: e } = now();
    if (section === 'credit') {
      if (kit.missing(() => M.creditProblems(form))) return;
      await actions.saveCredit(e.id, M.creditSave(credit(), form));
      back(creditId ? 'Saved' : `${W.money(form.amount)} credit added`);
      return;
    }
    if (kit.missing(() => M.feeProblems(e, form))) return;
    const changes = M.feeSave(e, form);
    if (changes) await actions.saveEntryEdits(e.id, changes);
    const moved = changes?.fee_received_date && M.placeLine(ctx, e, form.on).match(/to (#\d+)/);
    back(moved ? `Saved. They’re ${moved[1]}.` : 'Saved');
  }
  root.addEventListener('click', (ev) => {
    const d = ev.target.closest('button')?.dataset;
    if (!d || !now().entry) return;
    if (d.fee === 'open') DO.open();
    else if (d.fee) act(DO[d.fee]);
    else if ('save' in d) act(save);
    else if ('cancel' in d) shellBack(F.feeHref(now().entry));
  });
  return { html, typing: unsaved };
}
