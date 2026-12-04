// dogContractsView.js — a dog's Contracts in the forest look (UI Redesign plan Phase 3, batch
// C, §5.8; the prototype's dogsec "contracts"; §5.7 items 14–15): dog.html?id=&s=contracts,
// Pro only (editionFlags.contracts), loaded only when opened. Every contract naming the dog
// (its own, its sales' and its stud services'), under a header for each kind it has (Sale,
// Co-own, Lease, Foster, Stud service, Other), each with + New starting from the dog (and its
// sale, or stud service). A co-owned or leased dog's arrangement is the first row under its
// kind: the co-owner or the other side, opening their person. Then New contract, and All
// contracts. Until e-sign is set up (no Firma templates on record, data/esignTemplates
// firmaAccountOf), Connect Firma opens Contracts › Contract templates, where it's set up.
// The rules are data/dogSections.contractGroups.
import { contractRepo } from '../data/contractRepo.js';
import { saleRepo } from '../data/saleRepo.js';
import { contactRepo } from '../data/contactRepo.js';
import { dogName as nameOf } from '../data/dogRepo.js';
import { editionFlags } from '../data/editionConfig.js';
import { contractGroups, newContractHref, saleParts } from '../data/dogSections.js';
import { CONTRACT_TYPE, CONTRACT_STATUS, OWNERSHIP_TYPE, descriptor } from '../data/vocab.js';
import { row, group, empty, primary, pill, rows, fmtDate } from './forestRows.js';

const enc = encodeURIComponent;
const label = (vocab, v) => (v ? descriptor(vocab, v)?.label || v : '');
const ST_TONE = { draft: 'gray', sent: 'amber', signed: 'green', declined: 'red', cancelled: 'gray', void: 'gray' };

/** Whether e-signing is set up: her Firma templates' account is on record. */
async function esignSetUp() {
  const [{ esignOffered }, { accountRepo }, { firmaAccountOf }] = await Promise.all([
    import('../data/cloud/cloudEsign.js'), import('../data/accountRepo.js'), import('../data/esignTemplates.js')
  ]);
  if (!esignOffered()) return true; // nothing to connect where e-sign isn't offered
  return Boolean(firmaAccountOf(await accountRepo.getAll()));
}

export async function mountContracts({ paint, dog }) {
  const [contracts, sales, contacts, studServices, setUp] = await Promise.all([
    contractRepo.getAll(),
    saleRepo.getByDog(dog.id),
    contactRepo.getAll({ includeArchived: true }),
    editionFlags.studServices ? import('../data/studServiceRepo.js').then((m) => m.studServiceRepo.getForDog(dog.id)) : [],
    esignSetUp().catch(() => true)
  ]);
  const person = (id) => contacts.find((c) => c.id === id)?.name || '';
  const saleById = new Map(sales.map((s) => [s.id, s]));
  const studById = new Map(studServices.map((s) => [s.id, s]));
  const g = contractGroups(dog, { contracts, sales, studServices });
  const sale = saleParts(dog, sales).current;
  const stud = studServices.find((s) => !s.is_archived && ['arranged', 'in_progress'].includes(s.status)) || null;
  const who = nameOf(dog);

  const whoSigns = (c) => person(c.related_contact_id)
    || person(saleById.get(c.related_sale_id)?.buyer_contact_id)
    || person(studById.get(c.related_stud_service_id)?.partner_contact_id);
  const ctLine = (c) => (c.status === 'signed' ? (c.signed_date ? `Signed ${fmtDate(c.signed_date)}` : 'Signed')
    : c.status === 'sent' ? 'Sent · not signed' : label(CONTRACT_STATUS, c.status));
  const ctRow = (c) => row({
    icon: 'file-pen-line', tone: c.status === 'signed' ? 'green' : c.status === 'sent' ? 'amber' : '',
    title: c.title || `${label(CONTRACT_TYPE, c.contract_type)} contract: ${who}`,
    extra: pill([label(CONTRACT_STATUS, c.status), ST_TONE[c.status]]),
    sub: [label(CONTRACT_TYPE, c.contract_type), whoSigns(c) || 'No one yet', ctLine(c)].join(' · '),
    href: `contract.html?id=${enc(c.id)}`
  });
  // The co-own or lease arrangement, first under its kind.
  const arrangementRow = () => {
    const other = dog.ownership_type === 'leased_in' ? dog.owner_contact_id : (dog.co_owner_contact_ids || [])[0] || dog.lives_with_contact_id || dog.owner_contact_id;
    const name = person(other);
    return row({
      icon: 'heart-handshake', tone: 'green',
      title: `${label(OWNERSHIP_TYPE, dog.ownership_type)}${name ? ` with ${name}` : ''}`,
      sub: dog.ownership_type === 'co_owned' && dog.lives_with_contact_id ? `Lives with ${person(dog.lives_with_contact_id) || 'them'}` : 'Their details',
      href: other ? `contact.html?id=${enc(other)}` : `dog-edit.html?id=${enc(dog.id)}`
    });
  };
  const connect = setUp ? '' : rows([row({ icon: 'link', tone: 'amber', title: 'Connect Firma', sub: 'Send contracts for e-signature, signed copies filed for you', href: 'contracts.html#templates' })]);
  const addFor = (t) => newContractHref(dog, t, { sale, studService: stud });
  // A kind's + New: a sale contract needs the dog's sale; a stud service contract its booking.
  const canAdd = (t) => (t === 'sale' ? Boolean(sale) : t === 'stud_service' ? Boolean(stud) : true);

  paint(g.groups.length
    ? `${connect}${g.groups.map(({ type, contracts: list }) => group(label(CONTRACT_TYPE, type),
        `${type === g.arrangement ? arrangementRow() : ''}${list.map(ctRow).join('')}`,
        canAdd(type) ? { add: addFor(type), addLabel: `New ${label(CONTRACT_TYPE, type).toLowerCase()} contract` } : {})).join('')}
      ${primary('New contract', addFor(''))}
      ${rows([row({ icon: 'file-pen-line', title: 'All contracts', sub: 'Every dog and family', href: 'contracts.html' })])}`
    : `${empty('file-pen-line', `No contracts for ${who} yet.`, { btn: 'New contract', href: addFor('') })}${connect}`);
}
