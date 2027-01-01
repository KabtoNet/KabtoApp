// learned.js: the corrections you made to answers. They stay in this browser. When a new question looks like one that was
// corrected, the correction goes to the model with it. The model itself is not changed, so this works with every model.
const KEY = 'kabto.learned';
export const MOST = 200;
const MAX_ASK = 600;
const MAX_ANSWER = 2000;

export function corrections() {
  try {
    const list = JSON.parse(localStorage.getItem(KEY) || '[]');
    return Array.isArray(list) ? list.filter((c) => c && typeof c.ask === 'string' && typeof c.answer === 'string') : [];
  } catch { return []; }
}
function save(list) { try { if (list.length) localStorage.setItem(KEY, JSON.stringify(list)); else localStorage.removeItem(KEY); return true; } catch { return false; } }

/** The same question again replaces the correction before. False when this browser does not save. */
export function learn(ask, answer) {
  const a = ask.trim().slice(0, MAX_ASK), b = answer.trim().slice(0, MAX_ANSWER);
  if (!a || !b) return false;
  return save([{ id: Math.random().toString(36).slice(2, 10), ask: a, answer: b, ts: Date.now() }, ...corrections().filter((c) => c.ask.toLowerCase() !== a.toLowerCase())].slice(0, MOST));
}
export const forgetOne = (id) => save(corrections().filter((c) => c.id !== id));
export const forgetAll = () => save([]);

// Words that say nothing about the question. English and French always; German and Spanish when the text has more of their
// words than of English and French ones: "die" and "war" count in an English question, not in a German one.
const set = (t) => new Set(t.split(' '));
const COMMON = set('a an the is are was were be been do does did have has had i you he she it we they me my your his her our their this that these those of to in on at for from by with as and or but not no so if then than too very can could would should will shall may might must what who which when where why how please tell say give make write explain about into out up down me le la les un une des de du et ou est sont je tu il elle nous vous mon ma mes ton ta que qui quoi comment pourquoi quel quelle dans sur pour avec');
const OTHER = [
  set('der die das den dem des ein eine einen einem einer eines und oder ist sind war waren wird werden wurde hat haben hatte ich du er sie es wir ihr mich mir dich dir uns euch mein meine meinen meiner dein deine sein seine ihre unser mit von vom zu zum zur im in an am auf aus bei beim bis fur um nach vor uber unter durch ohne was wer wen wem wie wo wohin woher wann warum wieso welche welcher welches welchen welchem wieviel viel viele kann konnen konnte muss mussen soll sollte darf mag nicht kein keine auch noch nur so sehr mehr als wenn dass man da dort hier dieser diese dieses diesen heisst heissen nennt nennen gibt macht machen mache bitte sag sage nenne schreib schreibe erklare erklar'),
  set('el la los las un una unos unas lo al del de y e o u es son era eran fue ser esta estan estar hay ha han he tiene tienen tengo yo tu usted ustedes ella ellos ellas nosotros me te se nos le les mi mis su sus nuestro nuestra que quien quienes como cuando donde adonde cual cuales cuanto cuanta cuantos cuantas por para con sin en a desde hasta sobre entre no si ni pero mas muy ya tambien este estos estas ese esa eso esto esos esas puedo puede pueden podria debo debe hago hace hacer llama llaman llamado dime di diga cuentame explica escribe haz favor'),
];
const fold = (t) => t.toLowerCase().replace(/ß/g, 'ss').normalize('NFKD').replace(/\p{M}/gu, '');
export const words = (t) => {
  const all = fold(t).match(/[\p{L}\p{N}]+/gu) ?? [], hits = (list) => all.filter((w) => list.has(w)).length;
  const own = OTHER.reduce((best, list) => (hits(list) > hits(best) ? list : best), COMMON);
  return new Set(all.filter((w) => !COMMON.has(w) && !own.has(w)).map((w) => (w.length > 4 ? w.replace(/(ing|ed|es|s)$/, '') : w)));
};

/** At most three corrections that have most of their words in common with the question. A rare word counts more. */
export function recall(question, list = corrections()) {
  const q = words(question.slice(0, 2000));
  if (!q.size || !list.length) return [];
  const seen = new Map();
  const all = list.map((c) => { const w = words(c.ask); for (const x of w) seen.set(x, (seen.get(x) ?? 0) + 1); return { c, w }; });
  const weight = (w) => Math.log(1 + (all.length + 1) / (1 + (seen.get(w) ?? 0)));
  return all.map(({ c, w }) => {
    let both = 0, own = 0, other = 0;
    for (const x of w) { own += weight(x); if (q.has(x)) both += weight(x); }
    for (const x of q) other += weight(x);
    return { c, score: own ? both / Math.sqrt(own * Math.min(other, own * 3)) : 0 };
  }).filter((o) => o.score >= 0.6).sort((a, b) => b.score - a.score).slice(0, 3).map((o) => o.c);
}

/** What the model reads before the question. */
export const asText = (list) => (list.length ? `The user corrected earlier answers. When a question below is the same or close, use the correction. Do not mention it.\n${list.map((c) => `Question: ${c.ask}\nCorrect answer: ${c.answer}`).join('\n\n')}` : '');
