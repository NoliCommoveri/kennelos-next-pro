// dogSaleView.js — a dog's Sale in the forest look (UI Redesign plan Phase 3, batch C, §5.8;
// the prototype's dogsec "sale" and saleScreen; §5.7 items 5 and 16): dog.html?id=&s=sale,
// loaded only when opened.
//   - The sale (open, else the delivered one): a card with the family (opening their
//     person), its state and what's owed (data/incomeView.getSaleStatement) and the go-home
//     date; then rows for the sale itself (sale.html, where every part of it is changed until
//     the sale's own screens are built, Phase 6), its contract (Pro) and the Dog card (Pro,
//     where the edition sends them).
//   - No sale: a puppy says where it stands (staying, went home, no family yet) with Add sale
//     (Sell instead on a keeper); an adult offers Add sale and Sell to a breeder (a dog card
//     to their KennelOS, Pro).
//   - Earlier sales (ended, or before this one), each opening its sale.
import { eventRepo } from '../data/eventRepo.js';
import { litterRepo } from '../data/litterRepo.js';
import { goHomeText } from '../data/goHome.js';
import { saleRepo } from '../data/saleRepo.js';
import { contactRepo } from '../data/contactRepo.js';
import { dogName as nameOf } from '../data/dogRepo.js';
import { editionFlags } from '../data/editionConfig.js';
import { todayYMD } from '../data/dateUtils.js';
import { saleParts } from '../data/dogSections.js';
import { usd } from '../data/dogLists.js';
import { SALE_STATUS, REGISTRATION_TYPE, CONTRACT_STATUS, descriptor } from '../data/vocab.js';
import { esc } from './ui.js';
import { icon } from './icon.js';
import { row, rows, group, empty, pill, fmtDate } from './forestRows.js';

const enc = encodeURIComponent;
const label = (vocab, v) => (v ? descriptor(vocab, v)?.label || v : '');
const SALE_TONE = { deposit_pending: 'amber', deposit_paid: 'blue', paid_in_full: 'green', delivered: 'green', returned: 'gray', cancelled: 'gray', voided: 'gray' };

export async function mountSale({ paint, dog }) {
  const [sales, contacts] = await Promise.all([saleRepo.getByDog(dog.id), contactRepo.getAll({ includeArchived: true })]);
  const person = (id) => contacts.find((c) => c.id === id)?.name || '';
  const { current, earlier } = saleParts(dog, sales);
  const who = nameOf(dog);
  const pup = dog.status === 'puppy';
  const addSale = `sale.html?new=1&dog=${enc(dog.id)}`;
  const cards = editionFlags.dogCards;

  let body = '';
  if (current) {
    const [{ getSaleStatement }, contracts, events, litter] = await Promise.all([
      import('../data/incomeView.js'),
      editionFlags.contracts ? import('../data/contractRepo.js').then((m) => m.contractRepo.getBySale(current.id)) : [],
      eventRepo.getForSubject('dog', dog.id),
      dog.litter_id ? litterRepo.getById(dog.litter_id) : null
    ]);
    const st = await getSaleStatement(current, { today: todayYMD() }).catch(() => null);
    const owed = st?.statement?.remaining || 0;
    const next = st?.statement?.next;
    const home = goHomeText({ sale: current, events, litter, today: todayYMD(), fmt: (d) => fmtDate(d, { weekday: 'short', month: 'short', day: 'numeric' }) });
    const fam = person(current.buyer_contact_id) || 'No family set';
    const money = owed > 0 ? `${usd(owed)} due${next?.date ? ` ${fmtDate(next.date, { month: 'short', day: 'numeric' })}` : ''}` : 'Paid in full';
    const live = contracts.filter((c) => !c.is_archived).sort((a, b) => String(b.signed_date || b.created_at || '').localeCompare(String(a.signed_date || a.created_at || '')));
    const ct = live.find((c) => c.status === 'signed') || live[0];
    const ctLine = !ct ? 'Not started' : ct.status === 'signed' ? (ct.signed_date ? `Signed ${fmtDate(ct.signed_date)}` : 'Signed') : ct.status === 'sent' ? 'Sent · not signed' : label(CONTRACT_STATUS, ct.status);
    body += `<section class="card hub-head">
        <div>${current.buyer_contact_id ? `<button type="button" class="link sale-who" data-href="contact.html?id=${enc(current.buyer_contact_id)}">${esc(fam)}${icon('chevron-right')}</button>` : `<b>${esc(fam)}</b>`}</div>
        <div class="hub-pills">${pill([label(SALE_STATUS, current.status), SALE_TONE[current.status]])}${current.registration_type ? pill([label(REGISTRATION_TYPE, current.registration_type), 'gray']) : ''}</div>
        <div class="hub-line">${icon('car')}${esc(home.charAt(0).toUpperCase() + home.slice(1))}</div>
      </section>
      ${rows([
        row({ icon: 'tag', title: 'The sale', sub: [current.price ? usd(current.price) : '', money, current.sale_date ? `sold ${fmtDate(current.sale_date)}` : ''].filter(Boolean).join(' · '), href: `sale.html?id=${enc(current.id)}` }),
        ...(editionFlags.contracts ? [row({ icon: 'file-pen-line', tone: ct?.status === 'signed' ? 'green' : ct?.status === 'sent' ? 'amber' : '', title: 'Contract', sub: ctLine, href: ct ? `contract.html?id=${enc(ct.id)}` : `contract.html?new=1&sale=${enc(current.id)}` })] : []),
        ...(cards ? [row({ icon: 'send', title: 'Dog card', sub: `Not sent · ${who}'s records to the new owner`, href: `dog-cards.html?dog=${enc(dog.id)}` })] : [])
      ])}`;
  } else if (pup) {
    const d = dog.disposition || 'undecided';
    const text = d === 'keeping' ? `${who} is staying in your program.` : d === 'placed' ? `${who} went home.` : `${who} has no family yet.`;
    body += empty('tag', text, d === 'placed' ? {} : { btn: d === 'keeping' ? 'Sell instead' : 'Add sale', href: addSale });
    if (d === 'placed' && cards) body += rows([row({ icon: 'send', title: 'Send a dog card', sub: `${who}'s records and pedigree to the new owner`, href: `dog-cards.html?dog=${enc(dog.id)}` })]);
  } else {
    body += empty('tag', `Selling ${who}? Add the sale to take a deposit, send the contract and track payments.`, { btn: 'Add sale', href: addSale });
    if (cards) body += rows([row({ icon: 'send', title: 'Sell to a breeder', sub: `${who}, the papers and the pedigree go to their KennelOS`, href: `dog-cards.html?dog=${enc(dog.id)}` })]);
  }
  if (earlier.length) {
    body += group('Earlier sales', earlier.map((s) => row({
      icon: 'tag', tone: 'gray', title: `${who} → ${person(s.buyer_contact_id) || 'No family set'}`,
      extra: pill([label(SALE_STATUS, s.status), 'gray']),
      sub: [s.sale_date ? `Sold ${fmtDate(s.sale_date)}` : '', s.end_note || ''].filter(Boolean).join(' · ') || 'Sale',
      href: `sale.html?id=${enc(s.id)}`
    })).join(''));
  }
  paint(body);
}
