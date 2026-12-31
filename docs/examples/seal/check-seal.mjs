#!/usr/bin/env node
// Checks a Kabto seal on the command line. This file stands alone: it needs only Node 20 and the signature kit of X Layer.
//   node check-seal.mjs SEAL FILE...      one or more files, alone or out of a sealed list
//   node check-seal.mjs SEAL FOLDER       a whole folder: changed, missing and extra files are named
// Options: --maker CODE   fail unless this maker signed (the code K7QF-… or the 64 digits behind #m= in a link)
//          --record       fail unless X Layer has it on record        --offline   ask nobody
//          --rpc URL      another address of X Layer                  --json      one line for programs
// Exit code: 0 good, 1 not good, 2 could not check.
import { createHash } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { readdir, readFile, stat } from 'node:fs/promises';
import { basename, join, resolve } from 'node:path';

const CONTRACT = '0x2f9D654C82d59C041d2d51049933100b12747b1C', ML_DSA = '0x786c617965720000000000000000000000000100';
const RPC = ['https://rpc.xlayer.tech', 'https://xlayerrpc.okx.com'], MOST_FILES = 5000, MOST_SEAL = 2_000_000;
const HIDDEN = /[\p{Cc}\p{Cf}\p{Cs}\p{Zl}\p{Zp}]/gu;
/** Names and notes are the words of strangers: nothing in them may move the cursor or turn the text around. */
const show = (t) => String(t).slice(0, 700).replace(HIDDEN, (c) => `\\u{${c.codePointAt(0).toString(16)}}`);
const sha = (...parts) => { const h = createHash('sha256'); for (const p of parts) h.update(p); return h.digest(); };
class Stop extends Error {}

/* ---------- the question ---------- */
const o = { files: [], maker: '', record: false, offline: false, json: false, rpc: RPC }, args = process.argv.slice(2);
for (let i = 0; i < args.length; i++) {
  const a = args[i];
  if (a === '--maker' || a === '--rpc') { const v = args[++i]; if (!v) usage(); o[a.slice(2)] = a === '--rpc' ? [v] : v; } else if (['--record', '--offline', '--json'].includes(a)) o[a.slice(2)] = true; else if (a.startsWith('--')) usage(); else o.files.push(a);
}
if (o.files.length < 2 || (o.record && o.offline)) usage();
function usage() { console.error('node check-seal.mjs SEAL FILE... | FOLDER   [--maker CODE] [--record | --offline] [--rpc URL] [--json]'); process.exit(2); }

/* ---------- the seal ---------- */
function bytes(v, size) { const b = Buffer.from(typeof v === 'string' && /^[A-Za-z0-9+/]*={0,2}$/.test(v) ? v : '', 'base64'); if (b.length !== size) throw new Stop('This is not a Kabto seal, or it is damaged.'); return b; }
async function readSeal(path) {
  if ((await stat(path)).size > MOST_SEAL) throw new Stop('This is not a Kabto seal, or it is damaged.');
  let s; try { s = JSON.parse(await readFile(path, 'utf8')); } catch { s = null; }
  if (s?.kabto_seal !== 1 || s.scheme !== 'ML-DSA-65' || typeof s.note !== 'string' || !/^[0-9a-f]{64}$/i.test(s.file?.sha256)) throw new Stop('This is not a Kabto seal, or it is damaged.');
  const key = bytes(s.key, 1952), backup = bytes(s.backup, 32), signature = bytes(s.signature, 3309), file = Buffer.from(s.file.sha256, 'hex'), note = sha(s.note);
  const maker = sha('Kabto Seal v1 maker\n', sha(key), backup), message = sha('Kabto Seal v1 seal\n', maker, file, note); // worked out, never believed
  let says = {}; try { says = JSON.parse(s.note) ?? {}; } catch { /* a note need not be ours */ }
  const count = Number.isSafeInteger(says.files) && says.files > 0 ? says.files : 0;
  return { key, backup, signature, file, note, maker, message, says, count, list: count ? readList(s.list, file, count) : null };
}
/** The list has to be the text that was signed, and every line exactly as it should be. */
function readList(text, signed, count) {
  if (typeof text !== 'string') throw new Stop(`This seal is for a list of ${count} files, but the list is not in it.`);
  const lines = text.split('\n'), files = new Map();
  let good = sha(text).equals(signed) && lines.shift() === '# Kabto list 1' && lines.pop() === '' && lines.length === count && count <= MOST_FILES, before = '';
  for (const l of good ? lines : []) {
    const m = /^([0-9a-f]{64}) {2}(.+)$/u.exec(l), name = m?.[2] ?? '';
    good &&= !!m && name > before && name === name.normalize('NFC') && !/^[a-z]:|\\/i.test(name) && name.replace(HIDDEN, '') === name && name.split('/').every((p) => p && p !== '.' && p !== '..');
    before = name; files.set(name, m?.[1]);
  }
  return good ? files : false;
}
/** 80 bits in letters that are hard to mix up. */
function codeOf(maker) { let n = BigInt(`0x${maker.subarray(0, 10).toString('hex')}`), t = ''; for (let i = 0; i < 16; i++) { t = '0123456789ABCDEFGHJKMNPQRSTVWXYZ'[Number(n & 31n)] + t; n >>= 5n; } return t.match(/.{4}/g).join('-'); }

/* ---------- the files ---------- */
const hash = async (path) => { const h = createHash('sha256'); for await (const part of createReadStream(path, { highWaterMark: 1 << 20 })) h.update(part); return h.digest('hex'); };
const LEAVE = new Set(['.ds_store', 'thumbs.db', 'desktop.ini']);
/** Every file under a folder. Links are named but never followed: they could lead anywhere. */
async function walk(root, sealPath, s) {
  const found = [], left = [];
  /** This seal, also a copy of it, is not something extra in its folder. */
  const own = async (path, full) => resolve(full) === resolve(sealPath) || (/^[^/]+\.seal\.json$/i.test(path) && await readSeal(full).then((x) => x.message.equals(s.message), () => false));
  async function into(dir, at) {
    for (const e of await readdir(dir, { withFileTypes: true })) {
      const path = at + e.name, full = join(dir, e.name);
      if (e.isDirectory()) { if (e.name === '.git') left.push(`${path}/`); else await into(full, `${path}/`); } else if (LEAVE.has(e.name.toLowerCase())) left.push(path); else if (!e.isFile() || !await own(path, full)) found.push({ path, hash: e.isFile() ? await hash(full) : 'a link' });
      if (found.length > MOST_FILES * 2) throw new Stop('Too many files in this folder.');
    }
  }
  await into(root, '');
  return { found, left };
}
function compare(list, found, folder) {
  const r = { same: [], changed: [], missing: [], extra: [], renamed: [] }, seen = new Set();
  for (const { path, hash: h } of found) {
    const p = path.normalize('NFC');
    if (folder) { if (!list.has(p) || seen.has(p)) r.extra.push(path); else { seen.add(p); r[list.get(p) === h ? 'same' : 'changed'].push(path); } continue; }
    const named = [...list].filter(([n]) => basename(n) === p), hit = named.find(([, x]) => x === h), other = [...list].find(([, x]) => x === h);
    if (hit) r.same.push(hit[0]); else if (named.length) r.changed.push(path); else if (other) { r.same.push(other[0]); r.renamed.push([path, other[0]]); } else r.extra.push(path);
  }
  if (folder) for (const n of list.keys()) if (!seen.has(n)) r.missing.push(n);
  return r;
}

/* ---------- X Layer ---------- */
async function ask(method, params) {
  for (const url of o.rpc) {
    try { const r = await (await fetch(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }), signal: AbortSignal.timeout(15_000) })).json(); if (typeof r.result === 'string') return r.result; } catch { /* the next one */ }
  }
  return null;
}
const call = (to, data) => ask('eth_call', [{ to, data: `0x${data}` }, 'latest']);
/** signature: true, false, or null for no answer. record: {time, ended, since, next} or null. */
async function chain(s) {
  const y = await call(ML_DSA, Buffer.concat([s.key, s.signature, s.message]).toString('hex'));
  const r = await call(CONTRACT, `c5c8b4f3${Buffer.concat([s.maker, s.file, s.note]).toString('hex')}`), w = /^0x[0-9a-f]{448}$/i.test(r) ? r.slice(2).match(/.{64}/g) : null, n = (i) => Number(BigInt(`0x${w[i]}`));
  return { signature: /^0x[0-9a-f]{64}$/i.test(y) ? BigInt(y) === 1n : null, record: w && { time: n(0), ended: n(3), since: n(4), next: /[1-9a-f]/i.test(w[6]) ? codeOf(Buffer.from(w[6], 'hex')) : '' }, notThere: r === '0x' };
}

/* ---------- the answer ---------- */
async function main() {
  let ml; try { ml = await import('xlayer-pqc/ml-dsa'); } catch { throw new Stop("X Layer's kit is missing. See README.md: npm install ./xlayer-sdk/pqc/js"); }
  const [sealPath, ...paths] = o.files, s = await readSeal(sealPath), code = codeOf(s.maker), bad = [], lines = [], say = (label, text) => lines.push(`${label.padEnd(10)} ${text}`);
  const folder = (await stat(paths[0])).isDirectory();
  if (folder && (paths.length > 1 || s.list === null)) throw new Stop(s.list === null ? 'This seal is for one file. Name the file, not its folder.' : 'One folder at a time.');

  let signed = false; try { signed = ml.verify(s.key, s.message, s.signature) === true; } catch { /* no */ }
  if (!signed || s.list === false) bad.push('The seal is false.');
  say('Signature', !signed ? 'wrong: the maker did not sign this' : s.list === false ? 'the list is not the one that was signed' : 'good');

  const { found, left } = folder ? await walk(paths[0], sealPath, s) : { found: [], left: [] };
  if (!folder) for (const p of paths) { if (!(await stat(p)).isFile()) throw new Stop(`Not a file: ${show(p)}`); found.push({ path: basename(p), hash: await hash(p) }); }
  let files = null;
  if (s.list) {
    files = compare(s.list, found, folder);
    const off = files.changed.length + files.missing.length + files.extra.length;
    if (off) bad.push('This is not what was sealed.');
    say('Files', off ? `${files.changed.length} changed, ${files.missing.length} missing, ${files.extra.length} not in the list` : folder ? `all ${s.list.size} as they were sealed` : `${files.same.length} of ${s.list.size}, as sealed`);
    for (const k of ['changed', 'missing', 'extra']) for (const n of files[k].slice(0, 100)) say('', `${k}: ${show(n)}`);
    for (const [a, b] of files.renamed) say('', `${show(a)} is ${show(b)} in the list`);
    if (left.length) say('', `not looked at: ${left.slice(0, 20).map(show).join(', ')}`);
  } else if (s.list === null) {
    const off = found.filter((f) => f.hash !== s.file.toString('hex'));
    if (off.length) bad.push('This is not the file that was sealed.');
    say('File', off.length ? `not the same: ${off.map((f) => show(f.path)).join(', ')}` : 'as it was sealed');
  }

  const want = o.maker.toLowerCase().replace(/-/g, ''), is = want.length === 64 ? want === s.maker.toString('hex') : want === code.toLowerCase().replace(/-/g, '');
  if (o.maker && !is) bad.push('This is from another maker.');
  say('Maker', `${code}${!o.maker ? '   compare this with the code on a page of the maker' : is ? ', as asked' : ', not the one you asked for'}`);

  let x = null;
  if (!o.offline) {
    x = await chain(s);
    say('X Layer', x.signature === null ? 'did not check it. The check here stands' : x.signature ? 'checked the signature too: good' : 'checked the signature: wrong');
    if (x.signature === false && signed) bad.push('X Layer says that the seal is false.');
    const r = x.record, day = (t) => new Date(t * 1000).toISOString().slice(0, 16).replace('T', ' ') + ' UTC', late = r?.since && r.time >= r.since;
    say('On record', !r ? (x.notThere ? 'the contract is not on this chain' : 'could not be read') : r.time ? `since ${day(r.time)}` : 'no');
    if (r?.ended) { say('', `the maker ended this key on ${day(r.ended)}${r.since ? `, stolen since ${day(r.since)}` : ''}${r.next ? `, goes on as ${r.next}` : ''}`); if (!r.time) bad.push('The seal came after the end of this maker, or it was never recorded.'); else if (late) bad.push('This may be from a thief.'); }
    if (o.record && !r?.time) bad.push('It is not on record.');
  }
  const note = Object.fromEntries(['name', 'kind', 'by', 'made_with', 'says', 'date'].filter((k) => typeof s.says[k] === 'string').map((k) => [k, s.says[k]]));
  if (signed) for (const [k, v] of Object.entries(note)) say(k === 'name' ? 'It says' : '', `${k}: "${show(v)}"`);
  if (o.json) console.log(JSON.stringify({ good: !bad.length, problems: bad, maker: s.maker.toString('hex'), code, signature: signed, files, xlayer: x && { signature: x.signature, ...x.record }, note: signed ? note : null }));
  else console.log(`${bad.length ? `NOT GOOD   ${bad.join(' ')}` : 'GOOD       The seal is good.'}\n${lines.join('\n')}`);
  process.exitCode = bad.length ? 1 : 0;
}
main().catch((e) => { const text = e instanceof Stop ? e.message : ['ENOENT', 'EACCES', 'EISDIR'].includes(e?.code) ? `Cannot read ${show(e.path ?? '')}` : `Something went wrong: ${show(e?.message)}`; if (o.json) console.log(JSON.stringify({ good: false, problems: [text] })); else console.error(text); process.exitCode = 2; });
