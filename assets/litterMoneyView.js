// litterMoneyView.js — a litter's Pricing and Income (UI Redesign plan Phase 4, batch B; the
// prototype's littersec "pricing" and "income"), loaded when opened:
//   - Pricing: a row per price that opens to one-tap amounts (her other litters' for the breed)
//     and her own; the deposit and full registration are one answer for both sexes until she
//     says they differ; what getting paid costs, when her kennel covers it; then when deposits
//     and picks open. Each tap saves. Sales already made keep their prices. Price rules and
//     default pricing come with Pricing and schedules (Phase 6).
//   - Income: received and still due over the pups' sales, then each sale. A sale that ended
//     (returned, cancelled, voided) is left out.
import { litterRepo } from '../data/litterRepo.js';
import { editionFlags } from '../data/editionConfig.js';
import { coverRules } from '../data/costCover.js';
import { suggestedPrices } from '../data/guidedLitter.js';
import { waitlistConfig, HALF_HOURS, timeLabel } from '../data/waitlistRules.js';
import { pricingDraft, pricingChanges, paidIn } from '../data/litterHub.js';
import { usd } from '../data/dogLists.js';
import { SALE_STATUS, descriptor } from '../data/vocab.js';
import { dogName } from '../data/dogRepo.js';
import { esc } from './ui.js';
import { icon } from './icon.js';
import { formKit, wireForm, settleForms, guardLeave } from './forestForm.js';
import { row, rows, pill, empty } from './forestRows.js';
import { toast } from './forestToast.js';

const enc = encodeURIComponent;
const PRICE = [['priceM', 'Male price', 'expected_price_male'], ['priceF', 'Female price', 'expected_price_female']];
const BOTH = [['deposit', 'Deposit', 'expected_deposit'], ['full', 'Full registration', 'full_reg_surcharge'], ['fullDep', 'Extra deposit for full', 'full_reg_deposit_surcharge']];
const SPLIT = BOTH.flatMap(([k, t, f]) => [[`${k}M`, `${t}, male`, `${f}_male`], [`${k}F`, `${t}, female`, `${f}_female`]]);
const extra = (k) => k.startsWith('full');

export async function mountPricing(ctx) {
  const { screen, paint } = ctx;
  const ui = { selOpen: null };
  const d = pricingDraft(ctx.D.litter);
  const kit = formKit(d, ui);
  let open = '', own = false, ownText = '';
  const litters = await litterRepo.getAll({ includeArchived: true });
  const breed = ctx.D.dogsById.get(ctx.D.litter.dam_id)?.breed || '';
  const last = suggestedPrices({ litters, dogsById: ctx.D.dogsById, breed, excludeLitterId: ctx.D.litter.id }) || {};
  const kin = litters.filter((l) => l.id !== ctx.D.litter.id && ctx.D.dogsById.get(l.dam_id)?.breed === breed);
  const cover = editionFlags.costCover && Boolean(coverRules(ctx.D.kennel).show);
  const usual = coverRules(ctx.D.kennel).rules?.puppy;
  const usualText = usual ? (usual.percent ? `${usual.percent}%` : usd(usual.amount)) : 'none';
  const cfg = waitlistConfig(ctx.D.kennel);
  const say = (k, v) => (v === '' ? 'Not set' : extra(k) ? (Number(v) ? `+${usd(v)}` : k.startsWith('fullDep') ? 'None' : 'No extra') : usd(v));

  function priceRow([k, title, field]) {
    const on = open === k, v = d[k];
    const fields = /_(fe)?male$/.test(field) ? [field] : [`${field}_male`, `${field}_female`];
    const list = [...new Set([...fields.map((x) => last[x]), ...kin.flatMap((l) => fields.map((x) => l[x]))].filter((x) => x != null && x !== '').map((x) => String(Number(x))))].slice(0, 5);
    if (v !== '' && !list.includes(String(Number(v)))) list.unshift(String(Number(v)));
    list.sort((a, b) => a - b);
    const add = own ? `<div class="fbar-top"><label><input id="own-price" type="number" inputmode="decimal" min="0" step="any" value="${esc(ownText)}" placeholder="${extra(k) ? '750' : k === 'deposit' || k.startsWith('dep') ? '400' : '3800'}" aria-label="${esc(title)}: your amount"${kit.bad('own')}></label><button type="button" class="fbtn" data-ownset="${k}">Set</button></div>${kit.note('own')}`
      : `<button type="button" class="chip own" data-own aria-label="Your own amount" title="Your own amount">${icon('plus')}</button>`;
    return `<div class="q-row"><button type="button" class="q-head" data-q="${k}" aria-expanded="${on}"><span class="q">${esc(title)}</span><span class="a">${esc(say(k, v))}</span>${icon(on ? 'chevron-up' : 'chevron-down')}</button>${on ? `<div class="q-edit"><button type="button" class="chip" data-set="${k}|" aria-pressed="${v === ''}">Not set</button>${list.map((x) => `<button type="button" class="chip" data-set="${k}|${esc(x)}" aria-pressed="${v !== '' && Number(v) === Number(x)}">${esc(say(k, x))}</button>`).join('')}${add}</div>` : ''}</div>`;
  }
  function choiceRow(k, title, cur, opts) {
    const on = open === k;
    return `<div class="q-row"><button type="button" class="q-head" data-q="${k}" aria-expanded="${on}"><span class="q">${esc(title)}</span><span class="a">${esc(cur)}</span>${icon(on ? 'chevron-up' : 'chevron-down')}</button>${on ? `<div class="q-edit">${opts.map(([v, t, p]) => `<button type="button" class="chip" data-set="${k}|${esc(v)}" aria-pressed="${p}">${esc(t)}</button>`).join('')}${k === 'cover' ? `<div class="fbar-top"><label><input id="own-price" type="number" inputmode="decimal" min="0" step="any" value="${esc(ownText)}" placeholder="3" aria-label="Percent or amount"${kit.bad('own')}></label><button type="button" class="fbtn" data-ownset="cover|percent">%</button><button type="button" class="fbtn" data-ownset="cover|amount">$</button></div>${kit.note('own')}` : ''}</div>` : ''}</div>`;
  }
  function draw() {
    const sold = ctx.D.sales.filter((s) => !['returned', 'cancelled', 'voided'].includes(s.status)).length;
    const l = ctx.D.litter;
    const split = d.split === 'by_sex';
    const coverNow = d.coverHow === 'none' ? 'None' : d.coverHow === 'percent' ? `${d.cover}%` : d.coverHow === 'amount' ? usd(d.cover) : `Your usual · ${usualText}`;
    paint(`<section class="card"><div class="rows">${PRICE.map(priceRow).join('')}
        ${choiceRow('split', 'Deposit and full registration', split ? 'Different by sex' : 'Same for both sexes', [['same', 'Same for both sexes', !split], ['by_sex', 'Different by sex', split]])}
        ${(split ? SPLIT : BOTH).map(priceRow).join('')}
        ${cover ? choiceRow('cover', 'Payment costs on the price', coverNow, [['', `Your usual · ${usualText}`, !d.coverHow], ['none', 'None', d.coverHow === 'none']]) : ''}</div></section>
      ${kit.formCard('Dates', `<div class="dates">${kit.fIn('open', 'Deposits open', { type: 'date' })}</div>
        ${editionFlags.waitlist ? kit.fSel('time', 'Picks open at', [['', cfg.picks_open_time ? `Your usual time, ${timeLabel(cfg.picks_open_time)}` : 'No time set'], ...HALF_HOURS.map((t) => [t, timeLabel(t)])]) : ''}
        <small class="f-hint">Ready to go home: ${l.estimated_ready_date ? esc(ctx.wday(l.estimated_ready_date)) : 'not set'} · <button type="button" class="link" data-href="${esc(l.status === 'expected' ? `litter-edit.html?id=${enc(l.id)}` : ctx.href('gohome'))}">Change it</button></small>
        <div class="sa-btns"><button type="button" class="chip go" data-dates>Save dates</button></div>`)}
      ${sold ? `<p class="f-hint">Existing sales (${sold}) keep their prices.</p>` : ''}`);
  }
  async function save(msg = '') {
    if (ctx.readOnly()) { Object.assign(d, pricingDraft(ctx.D.litter)); settleForms(); return; }
    const { changes, problem } = pricingChanges(d, { cover });
    if (problem) { toast(problem); return; }
    try { await litterRepo.update(ctx.D.litter.id, changes); await ctx.refresh(); settleForms(); if (msg) toast(msg); } catch (e) { toast(e.message || String(e)); }
    const split = d.split;
    Object.assign(d, pricingDraft(ctx.D.litter), { split });
  }
  const recheck = wireForm(screen, kit, { redraw: draw });
  guardLeave(() => (own ? ownText.trim() : ''));
  screen.addEventListener('input', (e) => { if (e.target.id === 'own-price') { ownText = e.target.value; recheck(); } });
  screen.addEventListener('click', async (e) => {
    const b = e.target.closest('button');
    if (!b || !screen.contains(b)) return;
    if (b.dataset.q) { open = open === b.dataset.q ? '' : b.dataset.q; own = false; ownText = ''; ui.errs = {}; draw(); return; }
    if (b.hasAttribute('data-own')) { own = true; draw(); document.getElementById('own-price')?.focus(); return; }
    if (b.hasAttribute('data-dates')) { await save('Dates saved'); draw(); return; }
    const set = b.dataset.set ?? b.dataset.ownset;
    if (set == null) return;
    let [k, v] = set.split('|');
    if (b.dataset.ownset != null) {
      if (kit.missing(() => (Number(ownText) >= 0 && String(ownText).trim() !== '' ? [] : [['own', 'Type an amount']]))) return;
      if (k === 'cover') { d.coverHow = v; d.cover = ownText; } else d[k] = String(Number(ownText));
    } else if (k === 'cover') { d.coverHow = v; d.cover = ''; }
    else if (k === 'split') {
      d.split = v;
      // Together again: the male's amounts are both sexes'. Apart: each starts as they were.
      for (const [x] of BOTH) if (v === 'same') d[x] = d[`${x}M`] || d[`${x}F`]; else { d[`${x}M`] = d[`${x}M`] || d[x]; d[`${x}F`] = d[`${x}F`] || d[x]; }
    } else d[k] = v;
    own = false; ownText = ''; open = '';
    await save();
    draw();
  });
  draw();
}

export async function mountIncome(ctx) {
  const all = await ctx.income();
  const live = all.filter((x) => !x.st?.ended && !['returned', 'cancelled', 'voided'].includes(x.sale.status));
  if (!all.length) { ctx.paint(empty('badge-dollar-sign', 'What her pups bring in shows here once one is sold.')); return; }
  const sum = (f) => live.reduce((n, x) => n + (x.st ? f(x.st) : 0), 0);
  const line = ({ sale, pup, st }) => row({
    icon: 'badge-dollar-sign', tone: 'green', title: pup ? dogName(pup) : 'Sale',
    extra: pill([descriptor(SALE_STATUS, sale.status).label, { delivered: 'green', paid_in_full: 'green', deposit_paid: 'blue', deposit_pending: 'amber' }[sale.status] || 'gray']),
    sub: [ctx.D.contactName(sale.buyer_contact_id), st && !st.ended && st.remaining > 0 ? `${usd(st.remaining)} to go` : ''].filter(Boolean).join(' · '),
    end: `<span class="amt">${esc(usd(st?.total ?? sale.price ?? 0))}</span>`, href: `sale.html?id=${enc(sale.id)}`
  });
  const ended = all.filter((x) => !live.includes(x));
  ctx.paint(`<div class="kpis"><div class="card kpi">${icon('badge-dollar-sign')}<span>Received</span><b>${esc(usd(sum(paidIn)))}</b></div><div class="card kpi">${icon('calendar-clock')}<span>Still due</span><b>${esc(usd(sum((s) => Math.max(0, s.remaining))))}</b></div></div>
    ${rows(live.map(line))}${ended.length ? `<div class="group-label">Ended</div>${rows(ended.map(line))}` : ''}`);
}
