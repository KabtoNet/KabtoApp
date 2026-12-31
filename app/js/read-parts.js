// read-parts.js: reads a file that Kabto saved, one part after the other. With hundreds of pictures it is longer than the
// longest text a browser can hold, so it is never one text here: only one chat, or one document box, at a time.
const MOST = 400_000_000; // letters of one part

/** Did Kabto write this file? Its own files begin with their name. */
export const isOurs = async (file) => /^\s*\{\s*"app"\s*:\s*"kabto"/.test(await file.slice(0, 300).text());

/** The object in the file, as [name, value], and each entry of a list by itself, as [name, entry]. An empty list gives nothing,
 *  and a part that is longer than `most` comes as undefined.
 *  Throws when the file is not one whole object: what came before was good. */
export async function* readParts(file, most = MOST) {
  const reader = file.stream().pipeThrough(new TextDecoderStream()).getReader(), no = () => new Error('format');
  // at: 'start', 'name', 'value', 'list' (in a list of the object), 'after' (such a list), 'end'. comma: one stands before this place.
  let at = 'start', depth = 0, quoted = false, skip = 0, name = '', comma = false, held = [], size = 0, big = false;
  const keep = (t) => { size += t.length; if (size > most) { big = true; held = []; } else if (t) held.push(t); };
  const take = () => { const t = held.join(''); held = []; size = 0; big = false; return t; };
  const nothing = () => { if (big || /[^ \t\r\n]/.test(take())) throw no(); };
  const value = () => { if (big) { take(); return undefined; } try { return JSON.parse(take()); } catch { throw no(); } };
  try {
    for (let step = await reader.read(); !step.done; step = await reader.read()) {
      const s = step.value;
      let from = 0, i = skip;
      skip = 0;
      if (at === 'end') { keep(s); nothing(); continue; }
      for (;;) {
        const look = quoted ? /["\\]/g : /["[\]{},:]/g;
        look.lastIndex = i;
        const m = look.exec(s);
        if (!m) break;
        const c = m[0], here = m.index;
        i = here + 1;
        if (quoted) { if (c === '"') quoted = false; else if (++i > s.length) skip = 1; continue; } // a backslash: the next letter is no sign
        if (c === '"') { quoted = true; continue; }
        const upTo = () => { keep(s.slice(from, here)); from = i; };
        if (at === 'end') throw no();
        if (c === '{' || c === '[') {
          if (at === 'start') { upTo(); nothing(); if (c !== '{') throw no(); at = 'name'; }
          else if (c === '[' && at === 'value' && depth === 1 && !/[^ \t\r\n]/.test(held.join('') + s.slice(from, here))) { upTo(); take(); at = 'list'; comma = false; }
          depth++;
        } else if (at === 'start') throw no();
        else if (c === '}' || c === ']') {
          if (depth === 1) {
            upTo();
            if (c !== '}' || (at === 'name' && comma)) throw no();
            if (at === 'value') yield [name, value()]; else nothing();
            at = 'end';
          } else if (depth === 2 && at === 'list') {
            upTo();
            if (c !== ']') throw no();
            if (comma || big || /[^ \t\r\n]/.test(held.join(''))) yield [name, value()]; else take();
            at = 'after';
          }
          depth--;
        } else if (c === ',' && depth === 1) {
          upTo();
          if (at === 'value') yield [name, value()]; else if (at === 'after') nothing(); else throw no();
          at = 'name'; comma = true;
        } else if (c === ',' && depth === 2 && at === 'list') { upTo(); yield [name, value()]; comma = true; }
        else if (c === ':' && depth === 1) {
          if (at !== 'name') throw no();
          upTo(); name = value(); at = 'value';
          if (typeof name !== 'string') throw no();
        }
      }
      keep(s.slice(from));
    }
    if (at !== 'end') throw no();
    nothing();
  } finally { reader.cancel().catch(() => {}); }
}
