// live.js: what changes on the day $KABTO is launched. TOKEN in settings.js holds the address. Without a right address nothing happens.
// It fills the $KABTO page and shows one small note, on the site and in the app, until the visitor closes it. Nothing is sent.
import { TOKEN } from './settings.js';

const KEY = 'kabto.token-note', page = new URL('token.html', import.meta.url).href;
const ok = /^0x[0-9a-fA-F]{40}$/.test(TOKEN.address);
const kept = () => { try { return localStorage.getItem(KEY); } catch { return null; } };
const make = (tag, props, ...kids) => { const n = Object.assign(document.createElement(tag), props); n.append(...kids); return n; };

function fill() {
  const put = { address: TOKEN.address, bought: TOKEN.bought || 'We bought none at the launch.', wallets: TOKEN.wallets || 'See the page of the token on Flap.' };
  const go = { page: /^https:\/\/([a-z0-9-]+\.)?flap\.sh\//.test(TOKEN.page) ? TOKEN.page : '', check: `app/#${new URLSearchParams({ q: `What does this token on X Layer say about itself? ${TOKEN.address}` })}`, pump: `https://pump.fun/coin/${TOKEN.address}`, explorer: `https://www.okx.com/web3/explorer/xlayer/address/${TOKEN.address}` };
  for (const [k, v] of Object.entries(put)) for (const n of document.querySelectorAll(`[data-fill="${k}"]`)) n.textContent = v;
  for (const [k, v] of Object.entries(go)) for (const n of document.querySelectorAll(`[data-fill="${k}"]`)) { if (v) n.href = v; else n.remove(); }
  for (const n of document.querySelectorAll('[data-when]')) n.hidden = n.dataset.when !== 'live';
}

function note() {
  if (kept() === TOKEN.address || document.getElementById('token-note')) return;
  const css = new CSSStyleSheet();
  css.replaceSync(`
    #token-note { position: fixed; z-index: 40; inset: calc(72px + env(safe-area-inset-top)) 16px auto auto; width: min(320px, calc(100vw - 32px)); box-sizing: border-box; padding: 14px 52px 14px 16px; border: 1px solid #7c7467; border-radius: 12px; background: #1a1918; color: #f3f0ec; font: 400 14px/1.45 "Geist", system-ui, sans-serif; box-shadow: 0 12px 32px rgb(0 0 0 / .45); }
    #token-note strong { display: block; font-size: 15px; font-weight: 600; }
    #token-note a { color: inherit; text-underline-offset: 3px; }
    #token-note button { position: absolute; inset: 4px 4px auto auto; width: 44px; height: 44px; padding: 0; border: 0; border-radius: 9px; background: none; color: inherit; font: 400 22px/1 system-ui, sans-serif; cursor: pointer; }
    #token-note :focus-visible { outline: 2px solid #f3f0ec; outline-offset: -4px; }
    @media (prefers-reduced-motion: no-preference) { #token-note { animation: token-note .35s cubic-bezier(.2, .7, .2, 1) backwards; } @keyframes token-note { from { opacity: 0; transform: translateX(24px); } } }
    @media (max-width: 999px), (max-height: 599px) { body[data-view] #token-note { display: none; } }
    body[data-view]:not([data-view="home"]) #token-note { display: none; } /* in the app only on the first page: elsewhere it would lie on buttons */
    @media print { #token-note { display: none; } }`);
  document.adoptedStyleSheets = [...document.adoptedStyleSheets, css];
  const close = make('button', { type: 'button', textContent: '\u00d7', onclick: () => { try { localStorage.setItem(KEY, TOKEN.address); } catch { /* it comes back on the next page */ } box.remove(); } });
  close.setAttribute('aria-label', 'Close');
  const box = make('aside', { id: 'token-note' }, make('strong', { textContent: '$KABTO is live on X Layer' }), 'Check the address on our own page: ', make('a', { href: page, textContent: 'see it' }), '.', close);
  box.setAttribute('aria-label', '$KABTO');
  document.body.append(box);
}

if (ok) { fill(); if (!document.querySelector('[data-fill="address"]')) note(); }
