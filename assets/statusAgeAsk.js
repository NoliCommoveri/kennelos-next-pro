// statusAgeAsk.js — the question Add and Edit dog ask when the kind or status she picked doesn't fit
// the dog's age (data/dogForm.js ageMismatch, statusMismatch): a young dog going into breeding, or a
// grown one going in as, or back to, a young one. The prototype's breedAgeBox; the look is
// forestAsk.js's box.
//   askStatusAge({ name, sex, mismatch, today, kennel, saveAge, adding }) resolves true for her yes,
//   false for the no, null for Escape or a tap outside. mismatch.to is what she picked.
//   - The i says what the other choice does, a line under the question.
//   - "Update kennel breeding age setting" unfolds the kennel's ages now, males and females, both hers
//     to change. saveAge({ male, female }) saves them right away, apart from the form; the question
//     stays open, its text now the new ages, with the yes reading "Promote Ruby". Left out when
//     there's no kennel of hers.
import { esc } from './ui.js';
import { icon } from './icon.js';
import { ageWords, breedingAge } from '../data/dogForm.js';

const months = (n) => `${n} month${n === 1 ? '' : 's'}`;

export function statusAskWords({ name, sex, mismatch, today, adding = false }) {
  const age = ageWords(mismatch.born, today), up = mismatch.to === 'breeding';
  const setting = `your kennel’s setting for when puppies you kept or bought move into breeding: ${months(mismatch.limit)} for ${sex === 'male' ? 'males' : 'females'}.`;
  const words = up ? {
    title: `${name} is only ${age} old`,
    text: `That’s younger than ${setting} Are you sure you’d like to ${adding ? 'add them to your breeding dogs' : 'promote them'} now?`
  } : {
    title: `${name} is ${age} old`,
    text: `That’s past ${setting} Are you sure you’d like to ${adding ? 'add them as Young/future breeding' : 'move them back to Puppy'}?`
  };
  if (adding) return { ...words, ...(up ? {
    why: 'Young/future breeding adds them as a Puppy with the plan Keeping, and they show in your Next generation.',
    no: 'No, make it Young/future breeding', yes: 'Yes, add to breeding dogs', after: `Add ${name} to breeding dogs`
  } : {
    why: 'Young/future breeding is for a dog not old enough to breed yet. They show in your Next generation, not with your breeding dogs.',
    no: 'No, make it Current breeding age', yes: 'Yes, keep Young/future breeding', after: 'Keep Young/future breeding'
  }) };
  return { ...words, no: 'No, leave them', ...(up ? {
    why: 'Leave a young dog as a Puppy with the plan Keeping, and they show in your Next generation.',
    yes: 'Yes, promote to breeding dogs', after: `Promote ${name}`
  } : {
    why: 'Done breeding? Choose Retired breeding instead. A Puppy leaves your breeding dogs, and counts with the pups you’re selling unless the plan is Keeping.',
    yes: 'Yes, move back to Puppy', after: `Move ${name} back to Puppy`
  }) };
}

export function askStatusAge({ name, sex, mismatch, today, kennel = null, saveAge = null, adding = false }) {
  const w = statusAskWords({ name, sex, mismatch, today, adding });
  const ages = { male: breedingAge(kennel, 'male'), female: breedingAge(kennel, 'female') };
  const box = document.createElement('div');
  box.innerHTML = `<div class="ask-back"><div class="ask" role="alertdialog" aria-modal="true" aria-labelledby="sa-t" aria-describedby="sa-d">
    <h2 id="sa-t">${esc(w.title)}</h2>
    <p id="sa-d" role="status"><span data-sa-text>${esc(w.text)}</span> <button type="button" class="why-i in-line" data-sa-why aria-expanded="false" aria-label="What this changes">${icon('info')}</button></p>
    <p class="why-note" data-sa-note hidden>${esc(w.why)}</p>
    ${kennel && saveAge ? `<details class="ask-fold"><summary>Update kennel breeding age setting</summary><div class="form-stack">
      <div class="dates">${[['male', 'Males (months)'], ['female', 'Females (months)']].map(([k, t]) => `<label>${t}<input type="number" min="1" step="1" inputmode="numeric" value="${esc(ages[k])}" data-sa-age="${k}"></label>`).join('')}</div>
      <small class="f-hint">For ${esc(kennel.kennel_name || 'your kennel')}. Saved right away.</small>
      <button type="button" class="btn-2" data-sa-save>Update setting</button></div></details>` : ''}
    <p class="why-note" data-sa-said role="status" hidden></p>
    <div class="actions-2"><button type="button" class="btn-2" data-sa-no>${esc(w.no)}</button><button type="button" class="primary-btn" data-sa-yes>${esc(w.yes)}</button></div>
  </div></div>`;
  (document.getElementById('app') || document.body).appendChild(box);
  const back = box.firstElementChild, $ = (s) => back.querySelector(s);
  $('[data-sa-no]').focus();
  const say = (text) => { const p = $('[data-sa-said]'); p.hidden = false; p.textContent = text; };
  return new Promise((resolve) => {
    let busy = false;
    const done = (v) => { if (busy) return; document.removeEventListener('keydown', key); box.remove(); resolve(v); };
    const key = (e) => { if (e.key === 'Escape') done(null); };
    document.addEventListener('keydown', key);
    back.addEventListener('click', async (e) => {
      if (e.target.closest('[data-sa-yes]')) return done(true);
      if (e.target.closest('[data-sa-no]')) return done(false);
      if (e.target === back) return done(null);
      const why = e.target.closest('[data-sa-why]');
      if (why) { const n = $('[data-sa-note]'); n.hidden = !n.hidden; why.setAttribute('aria-expanded', String(!n.hidden)); return; }
      if (!e.target.closest('[data-sa-save]') || busy) return;
      const next = { male: Number($('[data-sa-age="male"]').value), female: Number($('[data-sa-age="female"]').value) };
      if (Object.keys(next).some((k) => next[k] !== ages[k] && !(Number.isInteger(next[k]) && next[k] >= 1))) { say('Type a whole number of months, 1 or more.'); return; }
      busy = true;
      try {
        await saveAge(next);
        Object.assign(ages, next);
        $('.ask-fold').open = false;
        $('[data-sa-said]').hidden = true;
        $('[data-sa-text]').textContent = `Updated: males now move into breeding at ${months(next.male)}, females at ${months(next.female)}.`;
        $('[data-sa-yes]').textContent = w.after;
      } catch (err) { say(err.message || String(err)); } finally { busy = false; }
    });
  });
}
