// litterRecordsView.js — a litter's Puppy records (UI Redesign plan Phase 4, batch C; the
// prototype's recordsScreen; Pro), loaded when opened: each pup's record to open, print or
// send, with when it was last printed (Dog.record_printed_on, set by pages/puppy-record.js).
// Print all opens them in one file; Send to families lists the sold pups, each opening its
// record ready to share.
import { dogName } from '../data/dogRepo.js';
import { pupSale } from '../data/prepPups.js';
import { esc } from './ui.js';
import { icon } from './icon.js';
import { row, rows, pill, empty } from './forestRows.js';
import { menu } from './forestMenu.js';

const enc = encodeURIComponent;
const count = (n, one, many = `${one}s`) => (n ? `${n} ${n === 1 ? one : many}` : '');

export async function mountRecords(ctx) {
  const { D } = ctx;
  const pups = D.home;
  if (!pups.length) { ctx.paint(empty('file-text', 'Puppy records show here while pups are home.')); return; }
  const url = (ids, extra = '') => `puppy-record.html?dogs=${ids.map(enc).join(',')}&back=litter${extra}`;
  const buyer = (d) => D.contactName(pupSale(D.sales.filter((s) => s.dog_id === d.id))?.buyer_contact_id);
  const line = (d) => {
    const n = (t) => D.pupEvents.filter((e) => !e.is_archived && e.subject_id === d.id && e.event_type === t).length;
    return [count(n('vaccination'), 'shot'), count(n('preventative'), 'dewormer'), n('vet_visit') ? 'vet exam' : '', d.microchip_id ? 'microchip' : '', count(n('weight_check'), 'weight')].filter(Boolean).join(' · ') || 'Nothing logged yet';
  };
  const sold = pups.filter(buyer);
  ctx.paint(`<p class="lede">Each pup’s record: parents, birth, weights, shots, deworming, vet visits and microchip, kept up from its history.</p>
    ${rows(pups.map((d) => row({ icon: 'file-text', title: dogName(d), extra: pill(d.record_printed_on ? [`Printed ${ctx.say(d.record_printed_on)}`, 'green'] : ['Not printed', 'gray']), sub: [buyer(d), line(d)].filter(Boolean).join(' · '), href: url([d.id]) })))}
    <div class="actions-2"><button type="button" class="btn-2" data-send${sold.length ? '' : ' disabled'}>${icon('send')}Send to families</button><button type="button" class="primary-btn" data-href="${esc(url(pups.map((d) => d.id), '&autoprint=1'))}">${icon('file-text')}Print all ${pups.length}</button></div>`);
  ctx.screen.addEventListener('click', async (e) => {
    if (!e.target.closest('[data-send]')) return;
    const id = await menu({ title: 'Send to families', lede: 'Opens the record: Share as PDF sends it by text or email.', rows: sold.map((d) => ({ value: d.id, icon: 'send', title: dogName(d), sub: buyer(d) })) });
    if (id) location.href = url([id]);
  });
}
