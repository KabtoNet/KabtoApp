// teach-text.js: is a text good to learn from? What it looks like, and the sentences in the code of a page or in data. Works in node too.

/** 'page' for HTML, 'data' for JSON, 'signs' for tables and numbers, 'block' for what has no words, or '' for a text. */
export function look(text) {
  const n = text.length, middle = text.slice(Math.max(0, (n >> 1) - 10_000), (n >> 1) + 10_000), t = n > 40_000 ? text.slice(0, 20_000) + middle : text;
  if (t.trim().length < 400) return '';
  const share = (re) => (t.match(re) ?? []).reduce((sum, x) => sum + x.length, 0) / t.length;
  if (share(/<\/?[a-z][^<>]{0,400}>/gi) > 0.12) return 'page';
  if (/^\s*[[{]/.test(t) && share(/[{}[\]":,]/g) > 0.06) return 'data';
  if (share(/[\p{L}\p{M}\s]/gu) < 0.6) return 'signs';
  // Words of forty letters and more, in a script that has spaces.
  if (share(/[A-Za-z0-9+/=_-]{40,}/g) > 0.3) return 'block';
  return '';
}

/** Only what reads like sentences: the text of a page, or the longer strings of data such as a chat export. */
export function sentences(text) {
  const out = [];
  if (/^\s*[[{]/.test(text)) {
    const walk = (v) => { if (typeof v === 'string') { if (/\s\S+\s\S/.test(v)) out.push(v.trim()); } else if (v && typeof v === 'object') for (const x of Object.values(v)) walk(x); };
    try { walk(JSON.parse(text)); } catch { for (const line of text.split('\n')) try { walk(JSON.parse(line)); } catch { /* not a line of data */ } }
    return out.join('\n\n');
  }
  const page = new DOMParser().parseFromString(text, 'text/html'); // runs nothing and loads nothing
  for (const n of page.querySelectorAll('script, style, noscript, svg, template')) n.remove();
  for (const n of page.body.querySelectorAll('p, div, h1, h2, h3, h4, li, tr, br, td, section, article, blockquote, pre, dt, dd, figcaption, button, label, option')) n.append('\n');
  return page.body.textContent.replace(/[ \t\u00a0]+/g, ' ').split('\n').map((l) => l.trim()).filter((l) => /\s\S+\s\S/.test(l)).join('\n');
}
