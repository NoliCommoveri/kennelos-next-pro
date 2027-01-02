// applicationAnswers.js — answering a waitlist application, the same on the Waitlist tab's
// Applications (pages/waitlist.js) and on a family's own page (pages/waitlist-family.js):
// approve (asking only what needs an answer: §5.7 item 36), and the program an answer suggests.
//   applicationAnswers({ ctx: () => the page's records, refresh })
// The records are data/waitlistNeeds.js loadWaitlistTab's, with `doNotSell`. Pro and Demo.
import * as W from '../data/waitlistTab.js';
import * as actions from '../data/waitlistActions.js';
import { contactMatches, contactMatchReason, privateName, publicName, publicSourceName } from '../data/waitlistRules.js';
import { formQuestions } from '../data/waitlistForm.js';
import { programSuggestions, suggestionWhy } from '../data/programSuggest.js';
import { entryDoNotSellMatches, doNotSellWarning } from '../data/doNotSell.js';
import { esc } from './ui.js';
import { icon } from './icon.js';
import { toast } from './forestToast.js';
import { offerEmails } from './waitlistEmailUI.js';

// The sheet's code loads when one opens.
const formSheet = async (o) => (await import('./forestSheet.js')).formSheet(o);

export function applicationAnswers({ ctx: now, refresh }) {
  const name = (e) => W.nameOf(now(), e);
  const suggestion = (e) => programSuggestions(e, formQuestions(now().config), now().programs)[0] || null;
  const dnsOf = (e) => entryDoNotSellMatches(e, now().doNotSell);
  const numberOf = (e) => { const n = W.listRows(now()).find((r) => r.entry.id === e.id)?.no; return n ? `: #${n}` : ''; };

  function suggestionHtml(e) {
    const s = suggestion(e);
    if (!s) return '';
    const fee = s.program.fee_override;
    const waived = fee !== null && fee !== '' && Number(fee) === 0;
    return `<div class="stub-note">${icon('award')}<span><b>Add to ${esc(s.program.name)}?</b> ${esc(suggestionWhy(s))}${waived ? ' Its fee is waived.' : ''} <button type="button" class="link" data-prog="yes|${esc(e.id)}|${esc(s.program.id)}">Add them</button> · <button type="button" class="link" data-prog="no|${esc(e.id)}|${esc(s.program.id)}">No</button></span></div>`;
  }
  // `spec`: a suggestion button's data-prog.
  async function answerProgram(spec) {
    const [yes, id, pid] = spec.split('|');
    await (yes === 'yes' ? actions.addSuggestedProgram(id, pid) : actions.declineSuggestedProgram(id, pid));
    await refresh();
    toast(yes === 'yes' ? `Added to ${now().programs.get(pid)?.name || 'the program'}` : 'Left out of it');
  }

  // Approving asks only what needs her answer (item 36): someone she already has who may be them,
  // a private listing they asked for, a Do not sell match. With none of those it's one tap.
  async function approve(e) {
    const ctx = now();
    const matches = e.contact_id ? [] : contactMatches(e.application || {}, ctx.contacts.filter((c) => !c.is_archived));
    const asksPrivate = actions.hasPendingRequest(e, 'private_request');
    const dns = dnsOf(e), full = publicSourceName(e, ctx.contactsById.get(e.contact_id));
    let given = { date: ctx.today, contactId: null };
    if (matches.length || asksPrivate || dns.length) {
      const programs = [...ctx.programs.values()].filter((p) => !p.is_archived || p.id === e.waitlist_program_id);
      const why = (m) => `${contactMatchReason(m)}${m.contact.email ? ` · ${m.contact.email}` : ''}`;
      given = await formSheet({
        title: `Approve ${name(e)}?`, ok: 'Approve',
        state: { who: matches[0]?.strength === 'certain' ? matches[0].contact.id : matches.length ? '' : 'new', priv: '', program: e.waitlist_program_id || '', on: ctx.today },
        body: (k) => `${dns.length ? `<div class="stub-note warn">${icon('ban')}<span>${esc(doNotSellWarning(dns))}</span></div>` : ''}
          ${matches.length ? k.formCard('', k.fChips('who', matches.length === 1 ? `${matches[0].contact.name}: ${why(matches[0])}` : 'Someone you already have?', [...matches.slice(0, 4).map((m) => [m.contact.id, matches.length === 1 ? `Use ${m.contact.name}` : `${m.contact.name} (${contactMatchReason(m).toLowerCase()})`]), ['new', 'Someone new']])) : ''}
          ${asksPrivate ? k.formCard('', k.fChips('priv', 'They asked to be listed privately', [['yes', `List as ${privateName(full)}`], ['no', `List as ${publicName(full)}`]])) : ''}
          ${k.formCard('', `${k.fSel('program', 'Program', [['', 'None'], ...programs.map((p) => [p.id, p.name])])}${k.fIn('on', 'Approved on', { type: 'date' })}`)}`,
        run: (f) => {
          if (matches.length && !f.who) throw new Error('Pick who they are, or Someone new.');
          if (asksPrivate && !f.priv) throw new Error('Choose how they’re listed.');
          return { date: f.on || ctx.today, contactId: f.who === 'new' ? null : f.who, programId: f.program || null, ...(asksPrivate ? { privateListing: f.priv === 'yes' } : {}) };
        }
      });
      if (!given) return;
    }
    const saved = await actions.approve(e.id, given);
    await refresh();
    toast(saved.status === 'active' ? `${name(saved)} is on the list${numberOf(saved)}` : saved.fee_amount == null ? `Approved. Add ${name(saved)} to the list from Fees due.` : `Approved. ${W.money(saved.fee_amount)} fee due${saved.fee_due_date ? ` ${W.day(saved.fee_due_date)}` : ''}.`);
    await offerEmails([{ entryId: e.id, kind: saved.status === 'active' ? 'on_list' : 'approved', extra: {} }]);
  }

  return { suggestion, suggestionHtml, answerProgram, dnsOf, numberOf, approve };
}
