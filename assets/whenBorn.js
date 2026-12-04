// whenBorn.js — "When were they born?" (UI Redesign plan §5.7 item 24), asked when a litter
// or its pairing is marked Whelped (pages/litter.js, pages/pairing.js; loaded on use): Today,
// Yesterday or Earlier (a date, never in the future). Nothing fills in today by itself.
import { selectModal, promptModal, todayYMD } from './ui.js';
import { addDaysToYMD } from '../data/dateUtils.js';

/** Resolves the whelp date she gives, or null when she cancels. */
export async function askWhenBorn(current = '') {
  const today = todayYMD();
  const yesterday = addDaysToYMD(today, -1);
  const pick = await selectModal({
    title: 'When were they born?',
    message: 'The ready date is set 8 weeks on.',
    options: [{ value: 'today', label: 'Today' }, { value: 'yesterday', label: 'Yesterday' }, { value: 'earlier', label: 'Earlier…' }],
    defaultValue: current && current < yesterday ? 'earlier' : 'today',
    confirmLabel: 'Next'
  });
  if (!pick) return null;
  if (pick === 'today') return today;
  if (pick === 'yesterday') return yesterday;
  for (;;) {
    const d = await promptModal({ title: 'When were they born?', label: 'Whelp date', type: 'date', defaultValue: current && current <= today ? current : '', confirmLabel: 'Save date' });
    if (!d) return null;
    if (d <= today) return d;
    // A future date isn't a birth: ask again.
  }
}

