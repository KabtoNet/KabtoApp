// The sidebar of the app on the pages that open alone (check, xlayer, prize): the same places, as links into the app.
import { W } from './words.js';

const PLACES = [["agent", "M2.5 5.2l1.5 1.5L6.8 4M2.5 10.7l1.5 1.5 2.8-2.7M3 16h3.5M10 5.5h7.5M10 11h7.5M10 16h7.5"], ["create", "M3 4h14v12H3zM3 13l4-4 3 3 2.500-2.500L17 14M13 7.500h.01"], ["library", "M3 3.5h3.5v13H3zM6.5 3.5H10v13H6.5zM11.5 4.6l3.3-.9 3 12-3.3.9z"], ["projects", "M2.5 5h5l2 2.5h8V16h-15z"], ["models", "M5 5h10v10H5zM8 2v3M12 2v3M8 15v3M12 15v3M2 8h3M2 12h3M15 8h3M15 12h3"], ["skills", "M5 3h10v14H5zM8 7h4M8 10h4M8 13h2"], ["extensions", "M7 3v4M13 3v4M4 7h12v4H4zM7 11v3h6v-3M10 14v4"], ["game", "M6 6h8a4 4 0 0 1 4 4.6l-.5 2.6a1.9 1.9 0 0 1-3.4.8L13 12.5H7L5.9 14a1.9 1.9 0 0 1-3.4-.8L2 10.6A4 4 0 0 1 6 6zM5.5 9.3h3M7 7.8v3M12.5 9.3h.01M14.5 9.3h.01"], ["scene", "M10 2.5l6.5 3.7v7.6L10 17.5l-6.5-3.7V6.2zM3.5 6.2L10 10l6.5-3.8M10 10v7.5"], ["teach", "M10 4L2 8l8 4 8-4zM5 9.6V14c2.6 2 7.4 2 10 0V9.6M18 8v5"], ["launch", "M10 2.5c3 1.8 4.2 4.6 4.2 7.6L12.6 14H7.4l-1.6-3.9c0-3 1.200-5.800 4.200-7.600zM10 7.500h.01M7.800 14l-1 3.500M12.200 14l1 3.500"], ["seal", "M10 2.5l6 2.2v4.6c0 3.7-2.5 6.6-6 8.2-3.5-1.6-6-4.5-6-8.2V4.7zM7.3 9.8l2 2 3.6-3.8"], ["web", "M2.5 4h15v12h-15zM2.5 7.5h15M5 5.8h.01M7 5.8h.01"], ["settings", "M3 6h7M14 6h3M10 4h4v4h-4zM3 14h3M10 14h7M6 12h4v4H6z"]];
const NS = 'http://www.w3.org/2000/svg';
function icon(d) { const s = document.createElementNS(NS, 'svg'); s.setAttribute('class', 'icon'); s.setAttribute('viewBox', '0 0 20 20'); s.setAttribute('aria-hidden', 'true'); const p = document.createElementNS(NS, 'path'); p.setAttribute('d', d); s.append(p); return s; }
function link(href, d, text, here) { const a = document.createElement('a'); a.className = 'side-btn'; a.href = href; a.append(icon(d)); const t = document.createElement('span'); t.textContent = text; a.append(t); if (here) a.setAttribute('aria-current', 'page'); return a; }

/** Puts the sidebar and a top bar around the page. here: the place of the app this page belongs to. */
export function shell(here) {
  const page = document.querySelector('body.alone > main');
  if (!page || document.getElementById('sidebar')) return;
  const S = W.sidebar, side = document.createElement('aside'); side.id = 'sidebar'; side.setAttribute('aria-label', 'Kabto');
  const brand = document.createElement('a'); brand.className = 'brand'; brand.href = '../';
  const logo = document.createElement('img'); logo.src = 'logo.webp'; logo.alt = 'Kabto'; logo.width = 46; logo.height = 39; brand.append(logo);
  const nav = document.createElement('nav'); nav.id = 'nav'; nav.setAttribute('aria-label', 'Kabto');
  nav.append(link('./', "M10 4v12M4 10h12", S.newChat), ...PLACES.map(([go, d]) => link(go === 'chat' ? './' : `./#v=${go}`, d, S[go] ?? go, go === here)));
  const foot = document.createElement('div'); foot.className = 'side-two';
  foot.append(link('https://github.com/KabtoNet/KabtoApp/releases/latest', "M10 3v9M6.500 8.800L10 12.200l3.500-3.400M4 16.500h12", S.getApp));
  side.append(brand, nav, foot);
  const main = document.createElement('div'); main.id = 'main';
  const bar = document.createElement('header'); bar.className = 'topbar';
  const menu = document.createElement('button'); menu.id = 'menu'; menu.className = 'icon-btn'; menu.type = 'button'; menu.setAttribute('aria-controls', 'sidebar'); menu.setAttribute('aria-label', S.open);
  menu.append(icon('M3 4h14v12H3zM8 4v12')); menu.lastChild.classList.add('icon-menu'); menu.append(icon('M5 5l10 10M15 5L5 15')); menu.lastChild.classList.add('icon-close');
  const wide = matchMedia('(min-width: 860px)');
  const set = (open) => { document.body.dataset.sidebar = open ? 'open' : 'closed'; menu.setAttribute('aria-label', open ? S.close : S.open); menu.setAttribute('aria-expanded', String(open)); };
  menu.onclick = () => set(document.body.dataset.sidebar !== 'open');
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !wide.matches && document.body.dataset.sidebar === 'open') { set(false); menu.focus(); } });
  set(wide.matches); wide.addEventListener('change', () => set(wide.matches));
  const title = document.createElement('span'); title.id = 'topbar-title'; title.textContent = document.querySelector('main h1')?.textContent ?? '';
  bar.append(menu, title);
  const scroll = document.createElement('div'); scroll.className = 'alone-scroll';
  page.before(side, main); scroll.append(page); main.append(bar, scroll);
  document.body.classList.add('shell');
}
