// The site: links from settings.js, the ask box, the lists that change a panel, the index, the install files, the motion.
// Every text from data goes in with textContent. No request leaves this site.
// The page is complete without this file. Nothing is hidden while it waits for an observer: motion only starts from what is already there.
import { NAMES, latest, mySystem } from './download.js';
import * as settings from './settings.js';
import './live.js';

const $ = (id) => document.getElementById(id);
const link = (value) => (typeof value === 'string' && /^https:\/\/[^\s[\]]+$/.test(value) ? value : '');
const NS = 'http://www.w3.org/2000/svg';
const still = matchMedia('(prefers-reduced-motion: reduce)');
const EASE = 'cubic-bezier(.2, .7, .2, 1)';

function el(tag, props = {}, ...children) {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(props)) {
    if (key in node) node[key] = value;
    else node.setAttribute(key, value);
  }
  node.append(...children.filter((c) => c !== null && c !== ''));
  return node;
}
function svg(tag, props = {}, ...children) {
  const node = document.createElementNS(NS, tag);
  for (const [key, value] of Object.entries(props)) node.setAttribute(key, value);
  node.append(...children);
  return node;
}
const icon = (name) => svg('svg', { class: 'i', 'aria-hidden': 'true' }, svg('use', { href: `#i-${name}` }));
const outside = (href, props = {}, ...children) => el('a', { href, target: '_blank', rel: 'noopener noreferrer', ...props }, ...children);
const appLink = (q) => (q ? `app/#${new URLSearchParams({ q })}` : 'app/'); // after the #: the browser does not send it to the host
/** Plays from hidden to the state the element already has. */
const enter = (node, frames, options) => still.matches || node.animate(frames, { duration: 500, easing: EASE, fill: 'backwards', ...options });

/* ---------- header and footer, on every page ---------- */
const SOCIAL = [
  ['X', settings.X, 'M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z', '0 0 24 24'],
  ['GitHub', settings.GITHUB, 'M8 0C3.58 0 0 3.58 0 8c0 3.54 2.29 6.53 5.47 7.59.4.07.55-.17.55-.38 0-.19-.01-.82-.01-1.49-2.01.37-2.53-.49-2.69-.94-.09-.23-.48-.94-.82-1.13-.28-.15-.68-.52-.01-.53.63-.01 1.08.58 1.23.82.72 1.21 1.87.87 2.33.66.07-.52.28-.87.51-1.07-1.78-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82.64-.18 1.32-.27 2-.27s1.36.09 2 .27c1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48 0 1.07-.01 1.93-.01 2.2 0 .21.15.46.55.38A8.01 8.01 0 0 0 16 8c0-4.42-3.58-8-8-8', '0 0 16 16'],
  ['Telegram', settings.TELEGRAM, 'M18.5 2.5 1.5 9.2l5 1.7 2 6 2.8-3.4 4.4 3.3zM7.6 10.6l7.6-5.2-6 6.2-.3 2.6z', '0 0 20 20'],
  ['Hugging Face', settings.HUGGINGFACE, 'M12 1a11 11 0 1 0 0 22 11 11 0 0 0 0-22zm0 2a9 9 0 1 1 0 18 9 9 0 0 1 0-18zM8.5 8.5a1.5 1.5 0 1 0 0 3 1.5 1.5 0 0 0 0-3zm7 0a1.5 1.5 0 1 0 0 3 1.5 1.5 0 0 0 0-3zM7 14h10a5 5 0 0 1-10 0z', '0 0 24 24'],
];
for (const box of document.querySelectorAll('[data-social]')) {
  for (const [name, href, d, view] of SOCIAL) {
    if (link(href)) box.append(outside(href, { 'aria-label': name, title: name }, svg('svg', { viewBox: view, 'aria-hidden': 'true' }, svg('path', { d }))));
  }
}
const menu = $('menu');
menu.addEventListener('click', (event) => {
  if (event.target.closest('a') && menu.matches(':popover-open')) menu.hidePopover();
});
const drop = document.querySelector('.drop');
document.addEventListener('click', (event) => {
  if (!drop.contains(event.target) || event.target.closest('a')) drop.open = false;
});
drop.addEventListener('keydown', (event) => {
  if (event.key !== 'Escape' || !drop.open) return;
  event.preventDefault();
  drop.open = false;
  drop.firstElementChild.focus();
});
drop.addEventListener('focusout', (event) => {
  if (event.relatedTarget && !drop.contains(event.relatedTarget)) drop.open = false;
});
// The address of the token: the page holds it as text, this only copies it.
document.querySelector('[data-copy]')?.addEventListener('click', async (event) => {
  const from = event.currentTarget;
  try { await navigator.clipboard.writeText(document.querySelector('[data-fill="address"]').textContent); from.textContent = 'Copied'; } catch { from.textContent = 'Select it and copy'; }
  setTimeout(() => { from.textContent = 'Copy'; }, 1800);
});
if ($('get-title')) drawInstall(); // the download page. The home page calls it below
const contact = document.querySelector('[data-contact]');
if (contact && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(settings.CONTACT || '')) {
  contact.querySelector('p').append(el('a', { href: `mailto:${settings.CONTACT}` }, settings.CONTACT));
  contact.hidden = false;
}

function home() {
  const form = $('ask'), text = $('ask-1');
  form.addEventListener('submit', (event) => { event.preventDefault(); location.href = appLink(text.value.trim()); });
  text.addEventListener('keydown', (event) => {
    if (event.key !== 'Enter' || event.shiftKey || event.isComposing) return;
    event.preventDefault();
    form.requestSubmit();
  });
  form.addEventListener('click', (event) => { if (!event.target.closest('button')) text.focus(); });
  const models = tabs(document.querySelector('[data-tabs]'), (tab, first) => {
    const box = $('models-panels');
    for (const panel of box.children) panel.toggleAttribute('data-now', `#${panel.id}` === tab.hash);
    box.dataset.on = '';
    if (!first) build(box.querySelector('[data-now]'));
  });
  const named = document.querySelector('#models-panels > :target');
  if (named) models(document.querySelector(`.pick [href="#${named.id}"]`));

  drawApproval();
  drawInstall();
  near($('skills'), drawSkills);
  const old = decodeURIComponent(location.hash.slice(1)); // the older addresses of a category, such as #agents
  if (/[?&][slc]=/.test(location.search) || (old && !$(old))) startIndex(); else near($('index'), startIndex);
  addEventListener('keydown', (event) => {
    if (event.key !== '/' || /^(input|textarea|select)$/i.test(event.target.tagName) || event.metaKey || event.ctrlKey || event.altKey) return;
    event.preventDefault();
    $('search').focus();
  });
  reveal();
}

/** Runs once, a good screen before the visitor gets there. What nobody looks at is not loaded. */
function near(node, run) {
  const seen = new IntersectionObserver(([entry]) => { if (entry.isIntersecting) { seen.disconnect(); run(); } }, { rootMargin: '900px 0px' });
  seen.observe(node);
}

async function getJson(url) {
  const answer = await fetch(url);
  if (!answer.ok) throw new Error(`${url}: ${answer.status}`);
  return answer.json();
}

/* ---------- motion ---------- */
/** Sections come up once, when they enter from below. Someone who jumps into the middle of one sees it at once. */
function reveal() {
  const seen = new IntersectionObserver((entries) => {
    for (const { isIntersecting, boundingClientRect: box, target } of entries) {
      if (box.top > innerHeight && !isIntersecting) continue;
      seen.unobserve(target);
      if (box.top < innerHeight * .72) continue;
      enter(target, { opacity: [0, 1], transform: ['translateY(20px)', 'none'] }, { duration: 800 });
      if (target.classList.contains('panels')) build(target.querySelector('.panel[data-now], .panel'), 150);
    }
  });
  for (const node of document.querySelectorAll('.reveal')) seen.observe(node);
}
/** A panel puts itself together: its parts one after the other, then the bars. */
function build(panel, delay = 0) {
  if (!panel || still.matches) return;
  const parts = panel.querySelectorAll('header, li, dl > div, footer, .line, .what, .sheet-text h3, .bubble, .approve');
  parts.forEach((part, i) => enter(part, { opacity: [0, 1], transform: ['translateY(8px)', 'none'] }, { delay: delay + Math.min(i, 16) * 35 }));
  panel.querySelectorAll('.meter').forEach((bar, i) => bar.animate({ transform: ['scaleX(0)', 'none'] },
    { duration: 450, easing: EASE, fill: 'backwards', delay: delay + 200 + i * 90, pseudoElement: '::before' }));
}

/* ---------- a list that changes the panel beside it ---------- */
function tabs(list, show) {
  const all = [...list.querySelectorAll('a')];
  list.setAttribute('role', 'tablist');
  list.setAttribute('aria-orientation', 'vertical');
  for (const item of list.children) item.setAttribute('role', 'presentation');
  for (const tab of all) {
    tab.setAttribute('role', 'tab');
    const panel = $(tab.hash.slice(1));
    panel.setAttribute('role', 'tabpanel');
    tab.setAttribute('aria-controls', panel.id);
  }
  let now;
  function pick(tab, first = false) {
    if (!tab || tab === now) return;
    now = tab;
    for (const other of all) {
      other.setAttribute('aria-selected', String(other === tab));
      other.tabIndex = other === tab ? 0 : -1;
    }
    show(tab, first);
  }
  list.addEventListener('click', (event) => {
    const tab = event.target.closest('a');
    if (!tab || event.metaKey || event.ctrlKey || event.shiftKey) return;
    event.preventDefault();
    pick(tab);
  });
  list.addEventListener('keydown', (event) => {
    const at = all.indexOf(now);
    const to = { ArrowDown: at + 1, ArrowRight: at + 1, ArrowUp: at - 1, ArrowLeft: at - 1, Home: 0, End: all.length - 1, ' ': at }[event.key];
    if (to === undefined) return;
    event.preventDefault();
    pick(all[(to + all.length) % all.length]);
    now.focus();
  });
  pick(all[0], true);
  return pick;
}

/* ---------- skills ---------- */
const GOOD = ['write-email', 'read-letter', 'plan-project', 'write-quote', 'improve-cv', 'explain-error']; // one of each group. The app shows them all
async function drawSkills() {
  const list = $('skill-list');
  let skills;
  try {
    skills = (await getJson('app/skills.json')).filter((s) => s.id && s.name && s.body);
  } catch { skills = []; }
  if (!skills.length) { list.remove(); return; }          // the text in the panel stays
  for (const node of document.querySelectorAll('[data-skills]')) node.textContent = skills.length;
  skills = GOOD.map((id) => skills.find((s) => s.id === id)).filter(Boolean);
  if (!skills.length) { list.remove(); return; }
  list.append(...skills.map((s) => el('li', {}, el('a', { href: '#skill-panel', id: `skill-${s.id}` }, icon('skill'), s.name))));
  tabs(list, (tab, first) => {
    const skill = skills.find((s) => `skill-${s.id}` === tab.id);
    $('skill-panel').setAttribute('aria-labelledby', tab.id);
    const body = el('div', { className: 'sheet-scroll', tabIndex: 0 }, ...lines(skill.body));
    body.setAttribute('aria-label', `What the model is told: ${skill.name}`);
    body.setAttribute('role', 'region');
    $('skill-text').replaceChildren(el('h3', {}, skill.name), el('p', { className: 'what' }, skill.description), body);
    if (!first) build($('skill-panel'));
  });
}
/** The exact text, line by line: only the look of a line changes, never its words. */
function lines(text) {
  return text.trim().split('\n').map((line) => el('div', {
    className: `line${/^#/.test(line) ? ' line-head' : /^\s*([-*]|\d+\.)\s/.test(line) ? ' line-item' : ''}`,
  }, line));
}

/* ---------- the question before a call: the same card as in the app, and nothing behind it ---------- */
function drawApproval() {
  const card = $('approve'), said = $('said');
  card.addEventListener('click', (event) => {
    const button = event.target.closest('button');
    if (!button) return;
    card.hidden = true;
    const again = el('button', { type: 'button', className: 'btn btn-line' }, 'Show the card again');
    again.onclick = () => { said.replaceChildren(); card.hidden = false; button.focus(); };
    said.replaceChildren(el('p', {}, button.dataset.say), again);
    enter(said, { opacity: [0, 1], transform: ['translateY(8px)', 'none'] });
    again.focus({ preventScroll: true });
  });
}

/* ---------- install ---------- */
// The page says that there are no files, which is true until GitHub names some. Then those sentences go and the files come.
async function drawInstall() {
  const release = await latest(), mine = mySystem();
  if ($('get-title')) for (const item of $('systems').children) item.classList.toggle('is-yours', item.dataset.system === mine);
  if (!release) return;
  for (const node of document.querySelectorAll('[data-until]')) if (node.dataset.until === 'files' || release.command) node.hidden = true;
  delete $('systems').dataset.few;
  for (const item of $('systems').querySelectorAll('[data-system]')) {
    const system = item.dataset.system, files = release.files[system] ?? [], yours = system === mine;
    item.hidden = false;
    item.classList.toggle('is-yours', yours);
    if (yours) item.querySelector('h3').append(el('span', { className: 'label' }, 'Your system'));
    item.querySelector('p').textContent = files.length ? settings.NEEDS[system] : 'No file for this system yet. Use the app in the browser.';
    item.append(el('div', { className: 'files' }, ...files.map((f, i) => el('a', { href: f.url, className: yours && !i ? 'btn' : 'btn btn-line', 'aria-label': `Download for ${NAMES[system]}: ${f.name}, ${f.mb} MB` }, f.name))));
  }
  const raw = settings.GITHUB.replace('https://github.com/', 'https://raw.githubusercontent.com/');
  $('line-sh').textContent = `curl -fsSL ${raw}/main/install.sh | sh`;
  $('line-ps').textContent = `irm ${raw}/main/install.ps1 | iex`;
  $('terminal').hidden = !release.command;
  $('unsigned').hidden = false;
  $('unsigned').append(' ', outside(`${settings.GITHUB}/releases`, {}, 'All files and their SHA-256 sums'));
  if ($('get-github')) { $('get-github').href = `${settings.GITHUB}/releases/latest`; $('get-github').textContent = 'Release on GitHub'; }
  const best = release.files[mine]?.[0]; // the right file, one click from the top
  if (best && $('get-line')) {
    $('get-line').replaceChildren(el('a', { href: best.url }, `Download for ${NAMES[mine]}`), `, ${release.version}, ${best.mb} MB. `, el('a', { href: 'docs/download.html' }, 'How to install'), '.');
    $('get-line').hidden = false;
  }
}

/* ---------- the index ---------- */
const FEW = 6;
const PAGE = 40;
const slug = (text) => text.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
const count = (n) => `${n.toLocaleString('en')} ${n === 1 ? 'project' : 'projects'}`;
const GROUPS = { free: 'Free to use', share: 'Share changes', limits: 'With limits', unknown: 'Not stated' };

async function startIndex() {
  const results = $('results');
  let json, explain;
  try {
    const [data, licenses] = await Promise.all([getJson('projects.json'), import('./licenses.js')]);
    json = data;
    explain = licenses.explain;
  } catch {
    $('results').replaceChildren(el('div', { className: 'empty' },
      el('p', {}, 'The index did not load. Check your connection, then try again.'),
      el('button', { type: 'button', className: 'btn', onclick: () => location.reload() }, 'Try again')));
    return;
  }

  const items = json.projects.filter((p) => link(p.u)).map((p) => {
    const address = clean(p.u);
    return {
      ...p, tab: slug(p.c), license: explain(p.l), name: p.n.toLowerCase(), address,
      repo: address.split('/').pop(), all: `${p.n} ${address} ${p.c} ${p.s} ${p.l || ''} ${p.d}`.toLowerCase(),
    };
  });
  const names = [...new Map(items.map((p) => [p.tab, p.c]))];
  const mixed = mix(items, names.map(([id]) => id));
  for (const node of document.querySelectorAll('[data-count]')) node.textContent = items.length.toLocaleString('en');
  if (/^\d{4}-\d\d-\d\d$/.test(json.checked)) {
    const date = new Date(`${json.checked}T00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
    $('index-note').firstChild.data = $('index-note').firstChild.data.replace('own files where', `own files on ${date} where`);
  }
  for (const [id, name] of Object.entries(GROUPS)) {
    if (items.some((p) => p.license.group === id)) $('license').append(el('option', { value: id }, name));
  }

  /* state, kept in the address so a view can be shared */
  const params = new URLSearchParams(location.search);
  const state = { q: params.get('s') || $('search').value, license: params.get('l') || '', tab: params.get('c') || '' };
  const hash = decodeURIComponent(location.hash.slice(1));
  if (!$(hash) && names.some(([id]) => id === hash)) state.tab = hash; // the older addresses, such as #agents
  if ($('search').value !== state.q) $('search').value = state.q;
  $('license').value = state.license;
  if ($('license').selectedIndex < 0) $('license').value = state.license = '';
  const shared = Boolean(params.get('s') || state.license || state.tab);

  function draw() {
    const q = state.q.trim();
    const pool = state.license ? items.filter((p) => p.license.group === state.license) : items;
    const all = q ? find(pool, q) : state.license ? mix(pool, names.map(([id]) => id)) : mixed;
    const inTabs = names.map(([id, name]) => [id, name, all.filter((p) => p.tab === id).length]).filter((t) => t[2]);
    if (!inTabs.some((t) => t[0] === state.tab)) state.tab = '';
    $('tabs').replaceChildren(...[['', 'All', all.length], ...inTabs].map(([id, name, n]) => el('button', { type: 'button', 'data-id': id, 'aria-pressed': String(id === state.tab) }, name, el('span', {}, n.toLocaleString('en')))));
    const found = state.tab ? all.filter((p) => p.tab === state.tab) : all;
    $('results-line').textContent = [count(found.length), state.tab && names.find(([id]) => id === state.tab)[1], q && `for "${q}"`, state.license && GROUPS[state.license]].filter(Boolean).join(', ');

    if (!found.length) {
      results.replaceChildren(el('div', { className: 'empty' },
        el('p', {}, state.license ? 'Nothing found with this license.' : 'Nothing found. Try one word, such as voice or agent.'),
        el('button', { type: 'button', className: 'btn btn-line', onclick: reset }, 'Show everything')));
    } else {
      const list = el('div', {}, ...found.slice(0, FEW).map(row));
      const more = el('button', { type: 'button', className: 'more' });
      const label = () => {
        const left = found.length - list.children.length;
        more.hidden = !left;
        more.textContent = `Show ${Math.min(left, PAGE)} more`;
      };
      more.onclick = () => {
        const from = list.children.length;
        list.append(...found.slice(from, from + PAGE).map(row));
        label();
        list.children[from].querySelector('button').focus({ preventScroll: true });
      };
      label();
      results.replaceChildren(list, more);
    }
    const next = new URLSearchParams();
    if (q) next.set('s', q);
    if (state.license) next.set('l', state.license);
    if (state.tab) next.set('c', state.tab);
    const query = next.toString();
    history.replaceState(null, '', `${location.pathname}${query ? `?${query}` : ''}${query ? '' : location.hash}`);
  }
  /** Keeps the first result under the search bar when the list gets shorter. */
  function toTop(force = false) {
    const bar = document.querySelector('.bar');
    const y = bar.previousElementSibling.getBoundingClientRect().bottom + parseFloat(getComputedStyle(bar.previousElementSibling).marginBottom) + scrollY - document.querySelector('.top').offsetHeight;
    if (force || scrollY > y) scrollTo({ top: y, behavior: 'instant' });
  }
  function reset() {
    Object.assign(state, { q: '', license: '', tab: '' });
    $('search').value = $('license').value = '';
    draw();
    $('search').focus();
  }
  $('tabs').addEventListener('click', (event) => {
    const tab = event.target.closest('button');
    if (!tab) return;
    const at = $('tabs').scrollLeft;
    state.tab = tab.dataset.id;
    draw();
    toTop();
    $('tabs').scrollLeft = at;
    $('tabs').querySelector('[aria-pressed="true"]').focus({ preventScroll: true });
  });
  $('search').addEventListener('input', () => { state.q = $('search').value; state.tab = ''; draw(); toTop(); });
  $('license').addEventListener('change', () => { state.license = $('license').value; draw(); toTop(); });
  draw();
  if (shared) toTop(true);
}

/** One of each category, then the second of each, and so on: the first rows show what the index holds. */
function mix(pool, ids) {
  const piles = ids.map((id) => pool.filter((p) => p.tab === id));
  const out = [];
  for (let i = 0; out.length < pool.length; i++) for (const pile of piles) if (pile[i]) out.push(pile[i]);
  return out;
}

/** A pasted link and a stored one become the same text: github.com/owner/name */
function clean(text) {
  return text.trim().toLowerCase().replace(/^(git\+)?https?:\/\//, '').replace(/^git@github\.com:/, 'github.com/').replace(/^www\./, '')
    .replace(/[?#].*$/, '').replace(/\/+$/, '').replace(/\.git$/, '').replace(/^(github\.com\/[^/]+\/[^/]+)\/.*$/, '$1');
}

/** Exact name first, then names that start with it, then the rest. */
function find(pool, text) {
  const isLink = /^(https?:|git@|www\.|github\.com\/)/i.test(text.trim());
  const q = isLink ? clean(text) : text.trim().toLowerCase();
  if (isLink) return pool.filter((p) => p.address === q || p.address.startsWith(q));
  const words = q.split(/\s+/);
  const ranks = [[], [], [], [], []];
  for (const p of pool) {
    if (!words.every((w) => p.all.includes(w))) continue;
    if (p.name === q || p.repo === q) ranks[0].push(p);
    else if (p.name.startsWith(q)) ranks[1].push(p);
    else if (words.every((w) => p.name.includes(w))) ranks[2].push(p);
    else if (p.address.includes(q) || p.s.toLowerCase().includes(q)) ranks[3].push(p);
    else ranks[4].push(p);
  }
  return ranks.flat();
}

let panels = 0;
function row(p) {
  const id = `p${++panels}`;
  const host = p.address.split('/')[0];
  const main = el('button', { type: 'button', className: 'row-main' },
    el('span', { className: 'row-name' }, p.n), el('span', { className: 'row-line' }, p.d), el('span', { className: 'row-meta' }, p.l || 'Not stated'), el('i', { className: 'row-sign' }));
  main.setAttribute('aria-expanded', 'false');
  const box = el('div', { className: 'row' }, main);
  let panel;
  main.onclick = () => {
    const open = !box.hasAttribute('data-open');
    if (open && !panel) {
      panel = makePanel(p, host);
      panel.id = id;
      main.setAttribute('aria-controls', id);
      box.append(panel);
    }
    panel.hidden = !open;
    box.toggleAttribute('data-open', open);
    main.setAttribute('aria-expanded', String(open));
    if (open) enter(panel, { opacity: [0, 1], transform: ['translateY(-6px)', 'none'] }, { duration: 300 });
  };
  return box;
}
function makePanel(p, host) {
  const question = `Tell me about ${p.n} (${p.u}). An index describes it as: "${p.d}" License: ${p.l || 'not stated'}. What could I build with it, and what should I check first?`;
  return el('div', { className: 'row-panel' },
    el('p', {}, p.d),
    el('dl', {},
      el('dt', {}, 'License'), el('dd', {}, el('strong', {}, p.license.short), p.license.long),
      el('dt', {}, 'Category'), el('dd', {}, p.s === p.c ? p.c : `${p.c}, ${p.s}`)),
    el('div', { className: 'row-actions' },
      el('a', { className: 'btn', href: appLink(question) }, 'Ask Kabto about this'),
      outside(p.u, { className: 'btn btn-line' }, `Open on ${host === 'github.com' ? 'GitHub' : host}`, icon('out'))));
}

if ($('index')) home();
