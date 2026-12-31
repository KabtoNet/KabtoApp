// tuning-view.js: the four choices of tuning.js, in Settings and in the menu of models.
import { CHOICES, setTuning, tuning } from './tuning.js';
import { el, field } from './ui.js';
import { W } from './words.js';

const T = W.settings.tuning;
export function tuningFields() {
  const now = tuning();
  return el('div', { className: 'tuning' }, ...Object.entries(CHOICES).map(([k, all]) => {
    const s = el('select', {}, ...all.map((v) => el('option', { value: v, textContent: v ? (/^\d/.test(v) ? T.tokens(Number(v)) : T.names[v]) : T.auto })));
    s.value = now[k]; s.name = `tuning-${k}`;
    s.onchange = () => { setTuning({ [k]: s.value }); for (const o of document.querySelectorAll(`select[name="tuning-${k}"]`)) o.value = s.value; };
    return field(T.fields[k], s, T.hints[k]);
  }));
}
