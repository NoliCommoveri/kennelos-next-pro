// dogExpensesView.js — a dog's Expenses in the forest look (UI Redesign plan Phase 3, batch C,
// §5.8; the prototype's dogsec "expenses"; §5.7 item 19): dog.html?id=&s=expenses, loaded
// only when opened. What she spent on the dog this year, then every cost newest first (one
// captured from an event says so); tapping one offers Change (the expense form), Open the
// event it came from, Archive or Bring back, and Delete. Add expense, then See <dog>'s in
// Financials › Entries (financials.html filtered to the dog). Show archived brings archived
// costs into the list. The expense form is the old look's (assets/expensePanel.js) until
// Business's Edit expense is built (Phase 6).
// A litter's Expenses (litter.html?s=expenses) is this view too: `subject` { type, id, name,
// event(id) } in place of `dog`; its total is all time, "Spent on this litter".
import { expenseRepo } from '../data/expenseRepo.js';
import { dogName as nameOf } from '../data/dogRepo.js';
import { isReadOnly } from '../data/demoMode.js';
import { todayYMD } from '../data/dateUtils.js';
import { usd } from '../data/dogLists.js';
import { EXPENSE_CATEGORIES, descriptor } from '../data/vocab.js';
import { esc } from './ui.js';
import { icon } from './icon.js';
import { row, rows, pill, fmtDate } from './forestRows.js';
import { menu } from './forestMenu.js';
import { ask } from './forestAsk.js';
import { toast } from './forestToast.js';

const enc = encodeURIComponent;

export async function mountExpenses({ screen, paint, dog = null, subject = null }) {
  const on = subject || { type: 'dog', id: dog.id, name: nameOf(dog), event: (id) => `dog-event.html?dog=${enc(dog.id)}&id=${enc(id)}` };
  const isDog = on.type === 'dog';
  let all = [];
  let showArchived = false;
  let current = [];
  const who = on.name;
  const year = todayYMD().slice(0, 4);
  const open = async (x = null) => {
    const { openExpenseForm } = await import('./expensePanel.js');
    openExpenseForm({ subjectType: on.type, subjectId: on.id, expense: x, onSaved: refresh });
  };

  async function refresh() {
    all = (await expenseRepo.getForSubject(on.type, on.id, { includeArchived: true }))
      .sort((a, b) => String(b.expense_date || '').localeCompare(String(a.expense_date || '')) || String(b.created_at || '').localeCompare(String(a.created_at || '')));
    draw();
  }
  function draw() {
    const active = all.filter((x) => !x.is_archived);
    const archived = all.length - active.length;
    const shown = showArchived ? all : active;
    const spent = active.filter((x) => !isDog || String(x.expense_date || '').startsWith(year)).reduce((n, x) => n + (Number(x.amount) || 0), 0);
    const list = shown.map((x, i) => row({
      icon: 'receipt', tone: x.is_archived ? 'gray' : '',
      title: x.description || descriptor(EXPENSE_CATEGORIES, x.category)?.label || 'Expense',
      extra: x.is_archived ? pill(['Archived', 'gray']) : '',
      sub: [fmtDate(x.expense_date), x.vendor, x.event_id ? 'from an event' : ''].filter(Boolean).join(' · '),
      end: `<span class="amt">${esc(usd(Number(x.amount) || 0))}</span>`,
      attr: `data-xp="${i}"`
    }));
    const toggle = archived ? `<button type="button" class="set-link" data-xparch>${icon('folder')}${showArchived ? 'Hide archived' : `Show archived (${archived})`}</button>` : '';
    const entries = !isDog ? '' : `<button type="button" class="set-link" data-href="financials.html?view=expenses&dog=${enc(dog.id)}">${icon('receipt')}See ${esc(who)}'s in Financials › Entries</button>`;
    const add = isReadOnly() ? '' : `<button type="button" class="primary-btn" data-xpadd>${icon('plus')}Add expense</button>`;
    paint(active.length || showArchived
      ? `<div class="card kpi">${icon('receipt')}<span>${isDog ? `Spent on ${esc(who)} in ${esc(year)}` : `Spent on this ${esc(on.type)}`}</span><b>${esc(usd(spent))}</b></div>
        ${rows(list)}${add}${entries}${toggle}`
      : `<section class="card empty">${icon('receipt')}<p>No expenses logged for this ${esc(on.type)}.</p>${add}</section>${toggle}`);
    current = shown;
  }

  screen.addEventListener('click', async (e) => {
    const b = e.target.closest('button');
    if (!b || !screen.contains(b)) return;
    if (b.hasAttribute('data-xpadd')) { open(); return; }
    if (b.hasAttribute('data-xparch')) { showArchived = !showArchived; draw(); return; }
    if (b.dataset.xp == null) return;
    const x = current[Number(b.dataset.xp)];
    if (!x) return;
    if (isReadOnly()) { if (x.event_id) location.href = on.event(x.event_id); return; }
    const pick = await menu({
      title: x.description || 'Expense',
      lede: `${usd(Number(x.amount) || 0)} · ${fmtDate(x.expense_date)}`,
      rows: [
        { value: 'edit', icon: 'pencil', title: 'Change it' },
        ...(x.event_id ? [{ value: 'event', icon: 'history', title: 'Open the event', sub: 'The cost came from it' }] : []),
        { value: 'arch', icon: 'folder', title: x.is_archived ? 'Bring back' : 'Archive', sub: x.is_archived ? 'Back in totals' : 'Out of lists and totals; kept' },
        { value: 'del', icon: 'trash-2', tone: 'red', title: 'Delete', sub: 'For good' }
      ]
    });
    try {
      if (pick === 'edit') open(x);
      else if (pick === 'event') location.href = on.event(x.event_id);
      else if (pick === 'arch') { if (x.is_archived) await expenseRepo.unarchive(x.id); else await expenseRepo.archive(x.id); await refresh(); toast(x.is_archived ? 'Expense back' : 'Expense archived'); }
      else if (pick === 'del' && await ask({ title: 'Delete this expense?', text: `${usd(Number(x.amount) || 0)}, for good. Archive keeps it out of totals instead.`, ok: 'Delete' })) { await expenseRepo.hardDelete(x.id); await refresh(); toast('Expense deleted'); }
    } catch (err) { toast(err.message || String(err)); }
  });
  await refresh();
}
