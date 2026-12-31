// usualPrices.js — the Prices card a new litter asks with (the prototype's Prices: her usual or
// Custom), on Add breeding and on Finished (Tester Findings plan §1d, B4). Her usual is her last
// priced litter of the dam's breed (guidedLitter.suggestedPrices); with none, she types them or
// leaves them for the litter's Pricing.
import { suggestedPrices } from '../data/guidedLitter.js';

const usd = (n) => `$${Number(n).toLocaleString('en-US')}`;

/** The card for `u` (suggestedPrices, or null). `form.prices` is 'usual' or 'own'. */
export function pricesCard(kit, form, u) {
  if (!u && form.prices === 'usual') form.prices = 'own';
  const line = u ? [u.expected_price_male && `${usd(u.expected_price_male)} male`, u.expected_price_female && `${usd(u.expected_price_female)} female`, (u.expected_deposit_male || u.expected_deposit_female) && `${usd(u.expected_deposit_male || u.expected_deposit_female)} deposit`].filter(Boolean).join(' · ') : '';
  return kit.formCard('Prices', `${u ? kit.fChips('prices', '', [['usual', `Default: ${line}`], ['own', 'Custom']]) : ''}
    ${form.prices === 'own' ? `<div class="dates">${kit.fIn('pm', 'Male price ($)', { type: 'number' })}${kit.fIn('pf', 'Female price ($)', { type: 'number' })}${kit.fIn('dep', 'Deposit ($)', { type: 'number' })}</div>` : ''}
    ${u ? '' : '<p class="f-hint">Leave blank to set them on the litter later.</p>'}`, u ? 'From your last litter of the breed' : '');
}

export const usualFor = (litters, dogsById, breed) => (breed ? suggestedPrices({ litters, dogsById, breed }) : null);
