// dogCsv.js — her dogs as a spreadsheet (Import / Export's Export dogs; the old Dogs page's CSV
// export, given its door there by the owner, 2026-12-01). Pure: the columns and one row per
// dog; the page writes the file. Pedigree-only ancestors and archived dogs are left out, as
// the old roster export left them out.
import { descriptor, SEX, DOG_STATUS, DISPOSITION, OWNERSHIP_TYPE } from './vocab.js';

const label = (vocab, v) => (v ? descriptor(vocab, v).label : '');

export function dogCsvColumns(contacts = []) {
  const contactName = (id) => contacts.find((c) => c.id === id)?.name || '';
  return [
    { header: 'Call name', value: (d) => d.call_name || '' },
    { header: 'Registered name', value: (d) => d.registered_name || '' },
    { header: 'Registry', value: (d) => d.registry || '' },
    { header: 'Sex', value: (d) => label(SEX, d.sex) },
    { header: 'Breed', value: (d) => d.breed || '' },
    { header: 'DOB', value: (d) => d.date_of_birth || '' },
    { header: 'Status', value: (d) => label(DOG_STATUS, d.status) },
    { header: 'Disposition', value: (d) => label(DISPOSITION, d.disposition) },
    { header: 'Ownership', value: (d) => label(OWNERSHIP_TYPE, d.ownership_type) },
    { header: 'Owner', value: (d) => contactName(d.owner_contact_id) }
  ];
}

// → { fields, data } for Papa.unparse.
export function dogCsvTable(dogs, contacts = []) {
  const cols = dogCsvColumns(contacts);
  const rows = dogs.filter((d) => !d.is_archived && !d.pedigree_only)
    .sort((a, b) => (a.call_name || a.registered_name || '').localeCompare(b.call_name || b.registered_name || ''));
  return { fields: cols.map((c) => c.header), data: rows.map((d) => cols.map((c) => c.value(d))) };
}
