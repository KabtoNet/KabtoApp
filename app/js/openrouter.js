// openrouter.js: connect an OpenRouter account with one click. OAuth with PKCE, no server of ours, no secret.
// Docs read on 29 Dec 2026: https://openrouter.ai/docs/guides/overview/auth/oauth
//
// startLogin(model) leaves this page for openrouter.ai. Call it from a click. Chats and the draft stay in this browser.
//                model: the one that was chosen before, given back by finishLogin().
// finishLogin()  call it once at startup, before anything reads the address or the settings.
//                null: this page load is not the return from a login. Nothing was sent.
//                {connected:true, model}: provider is now 'openrouter' and the key is in store.js, for this tab only.
//                The key itself is never returned. Next: listModels(), then save the chosen model.
// listModels()   public list, sent without a key. Free models first, otherwise in OpenRouter's order.
//
// Errors are OpenRouterError with a .code. Messages are plain English and never hold a code, a verifier or a key:
//   'unsupported' no https page (desktop app, file): paste a key instead    'storage'  this tab cannot remember the login
//   'denied'      refused on openrouter.ai      'state'    the answer does not belong to a login started in this tab
//   'expired'     too late, start again         'refused'  OpenRouter did not accept the code, start again
//   'offline'     no answer                     'limit'    too many requests        'server'  unusable answer
//
// Each login creates a new key in the user's account. Closing the tab forgets it here; it does not delete it there.

import { saveSettings, setKey } from './store.js';

const SITE = 'https://openrouter.ai';
export const KEYS_PAGE = `${SITE}/settings/keys`; // where the user deletes keys
const PENDING = 'kabto.openrouter';
const CODE_LIFE = 10 * 60_000; // theirs, from the moment the code is issued
const LOGIN_LIFE = 60 * 60_000; // ours: signing up and adding a payment can take a while
const TIMEOUT = 20_000;
const MAX_MODELS = 5000;

export class OpenRouterError extends Error {
  constructor(code, message) {
    super(message);
    this.name = 'OpenRouterError';
    this.code = code;
  }
}

const base64url = (bytes) => btoa(String.fromCharCode(...bytes)).replaceAll('+', '-').replaceAll('/', '_').replaceAll('=', '');
const random = () => base64url(crypto.getRandomValues(new Uint8Array(32))); // 43 characters, the PKCE minimum

/* ---------- login ---------- */

const usable = (id) => typeof id === 'string' && /^[\x21-\x7e]{1,200}$/.test(id);

export async function startLogin(model = '') {
  if (!/^https?:$/.test(location.protocol) || !crypto.subtle || '__TAURI_INTERNALS__' in window) {
    throw new OpenRouterError('unsupported', 'Connecting with one click needs the web app. Here, paste an OpenRouter key instead.');
  }
  const verifier = random();
  const state = random();
  const challenge = base64url(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier))));
  try {
    sessionStorage.setItem(PENDING, JSON.stringify({ verifier, state, at: Date.now(), hash: location.hash, model: usable(model) ? model : '' }));
  } catch {
    throw new OpenRouterError('storage', 'This browser blocks storage for this page, so the login cannot come back. Paste an OpenRouter key instead.');
  }
  const url = new URL('/auth', SITE);
  url.search = new URLSearchParams({
    callback_url: location.origin + location.pathname, // no query, no hash: a chat id is none of their business
    code_challenge: challenge,
    code_challenge_method: 'S256',
    state,
    key_label: 'Kabto',
  });
  location.assign(url);
}

// Read once, then gone: a verifier is never used twice.
function takePending() {
  let p = null;
  try {
    p = JSON.parse(sessionStorage.getItem(PENDING));
    sessionStorage.removeItem(PENDING);
  } catch { /* blocked or damaged: no login */ }
  return typeof p?.verifier === 'string' && typeof p.state === 'string' && Number.isFinite(p.at) ? p : null;
}

export async function finishLogin() {
  const here = new URL(location.href);
  const q = here.searchParams;
  if (!q.has('code') && !q.has('error')) return null; // a login may still be open: the user can go forward again
  const code = q.get('code');
  const state = q.get('state');
  const pending = takePending();

  // First of all, before any wait: the code leaves the address bar and the history entry.
  for (const name of ['code', 'state', 'error', 'error_description']) q.delete(name);
  if (pending && !here.hash && typeof pending.hash === 'string') here.hash = pending.hash;
  history.replaceState(history.state, '', here);

  if (!pending) throw new OpenRouterError('state', 'This login was not started in this tab. Click Connect again.');
  if (!code) throw new OpenRouterError('denied', 'OpenRouter was not connected. Nothing changed.');
  // Without this, a prepared link could connect the user to somebody else's account.
  if (state !== pending.state) throw new OpenRouterError('state', 'The answer does not match the login started here. Click Connect again.');
  const age = Date.now() - pending.at;
  if (age < 0 || age > LOGIN_LIFE) throw new OpenRouterError('expired', 'The login took too long. Click Connect again.');

  // Never retried: a code works once.
  const { status, body } = await request('/api/v1/auth/keys', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ code, code_verifier: pending.verifier, code_challenge_method: 'S256' }),
  });
  if (status === 429) throw new OpenRouterError('limit', 'OpenRouter is receiving too many requests. Wait a minute, then click Connect again.');
  if (status >= 400 && status < 500) {
    throw age > CODE_LIFE
      ? new OpenRouterError('expired', 'The login took too long. Click Connect again.')
      : new OpenRouterError('refused', 'OpenRouter did not accept this login. Click Connect again.');
  }
  const key = body?.key;
  if (status !== 200 || typeof key !== 'string' || !/^[\x21-\x7e]{8,4096}$/.test(key)) {
    throw new OpenRouterError('server', 'OpenRouter did not send a usable key. Try again later.');
  }
  saveSettings({ provider: 'openrouter' }); // address first: store.js ties the key to it
  setKey(key);
  return { connected: true, model: usable(pending.model) ? pending.model : '' };
}

/* ---------- models ---------- */

// [{id, name, context, free, prompt, completion, created, sees, tools, weights, published}]
// prompt and completion are OpenRouter's own strings, US dollars per token, or null when there is no fixed price.
// created: seconds since 1970. sees, tools: true, false, or null when the list does not say. weights: where its files are.
// published: the list itself says that the files are public, or not. null when it does not say.
export async function listModels({ signal } = {}) {
  const { status, body } = await request('/api/v1/models', {}, signal);
  if (status === 429) throw new OpenRouterError('limit', 'OpenRouter is receiving too many requests. Wait a minute.');
  if (status !== 200 || !Array.isArray(body?.data)) throw new OpenRouterError('server', 'OpenRouter did not send its model list. Try again later.');
  const seen = new Set();
  const models = [];
  for (const m of body.data.slice(0, MAX_MODELS)) {
    const id = m?.id;
    if (!usable(id) || seen.has(id)) continue;
    const out = m.architecture?.output_modalities;
    if (Array.isArray(out) && !out.includes('text')) continue;
    if (Date.parse(m.expiration_date) < Date.now()) continue;
    if (Array.isArray(m.endpoints) && !m.endpoints.some((e) => String(e).endsWith('/chat/completions'))) continue; // "(batch)": cheaper, answers hours later, cannot chat
    seen.add(id);
    const prompt = price(m.pricing?.prompt);
    const completion = price(m.pricing?.completion);
    models.push({
      id,
      name: label(m.name) || id,
      context: Number.isSafeInteger(m.context_length) && m.context_length > 0 ? m.context_length : null,
      free: prompt !== null && completion !== null && costsNothing(m.pricing),
      prompt,
      completion,
      created: Number.isSafeInteger(m.created) && m.created > 0 ? m.created : null,
      sees: says(m.architecture?.input_modalities, 'image'),
      tools: says(m.supported_parameters, 'tools'),
      weights: typeof m.hugging_face_id === 'string' && /^[\w.-]+\/[\w.-]+$/.test(m.hugging_face_id),
      published: typeof m.is_open_weight === 'boolean' ? m.is_open_weight : null,
    });
  }
  return [...models.filter((m) => m.free), ...models.filter((m) => !m.free)];
}

const says = (list, word) => (Array.isArray(list) ? list.includes(word) : null);

// "-1" means the price depends on the model a router picks.
const price = (v) => (typeof v === 'string' && v.trim() && Number(v) >= 0 && Number.isFinite(Number(v)) ? v : null);

// Free only when every price they list is zero, time and length dependent ones included.
function costsNothing(v) {
  if (v === null || v === undefined) return true;
  if (Array.isArray(v)) return v.every((x) => costsNothing(isObject(x) ? (x.pricing ?? pricesIn(x)) : x));
  if (isObject(v)) return Object.entries(v).every(([k, x]) => (k === 'discount' ? true : costsNothing(x)));
  return v !== '' && Number(v) === 0;
}
const isObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const PRICES = ['prompt', 'completion', 'request', 'image', 'internal_reasoning', 'input_cache_read', 'input_cache_write'];
const pricesIn = (o) => Object.fromEntries(PRICES.filter((k) => k in o).map((k) => [k, o[k]]));

// Text from outside: no control or direction characters, one short line.
const label = (v) => (typeof v === 'string'
  ? v.replace(/[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u202a-\u202e\u2066-\u2069]+/g, ' ').trim().slice(0, 120)
  : '');

/* ---------- request ---------- */

async function request(path, init, signal) {
  signal?.throwIfAborted();
  const ctl = new AbortController();
  const stop = () => ctl.abort();
  signal?.addEventListener('abort', stop, { once: true });
  const timer = setTimeout(stop, TIMEOUT);
  try {
    const answer = await fetch(SITE + path, {
      ...init,
      signal: ctl.signal,
      credentials: 'omit',
      cache: 'no-store',
      redirect: 'error', // the code goes to openrouter.ai and nowhere else
      referrerPolicy: 'no-referrer',
    });
    const text = await answer.text(); // the deadline covers the body too
    let body = null;
    try { body = JSON.parse(text); } catch { /* reported by the caller */ }
    return { status: answer.status, body };
  } catch {
    signal?.throwIfAborted();
    throw new OpenRouterError('offline', 'OpenRouter does not answer. Check your connection and try again.');
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener('abort', stop);
  }
}
