// litterPicksView.js — a litter's Picks (UI Redesign plan Phase 4, batch B; Pro), loaded when
// opened: the waitlist picks panel (assets/waitlistPicksPanel.js) as it is until the Waitlist
// phase draws it anew. Its writes change the litter and its pups, so it re-reads after each.
import { renderWaitlistPicksPanel } from './waitlistPicksPanel.js';

export async function mountPicks(ctx) {
  ctx.paint('<div id="picks-panel"></div>');
  const mount = document.getElementById('picks-panel');
  const show = async () => {
    await renderWaitlistPicksPanel({ mount, litter: ctx.D.litter, onChange: async () => { await ctx.refresh(); await show(); } });
    mount.querySelectorAll(':scope > .card').forEach((c) => c.classList.add('app-card'));
  };
  await show();
}
