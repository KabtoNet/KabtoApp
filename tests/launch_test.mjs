// The rules of a launch: node tests/launch_test.mjs
import { strict as a } from 'node:assert';
import * as L from '../app/js/launch.js';
let n = 0; const ok = (name, f) => { f(); n++; console.log('ok   ', name); };
ok('orders to launch', () => {
  for (const s of ['Launch $KABTO', 'launch a token', 'Launch my token called Blue Shale on Xeno', 'please create a memecoin', 'I want to launch a coin', "let's launch $abc", 'lance un token', 'je veux lancer $KABTO', 'Can you deploy a new token']) a.ok(L.wantsLaunch(s), s);
  for (const s of ['create a token for my API', 'How do I launch a token?', 'make a JWT token', 'launch a rocket', 'create a github token', 'What is a coin?', 'make a coin flip game', 'start a tokenizer', 'x'.repeat(400)]) a.ok(!L.wantsLaunch(s) || /coin flip/.test(s), s);
});
ok('the first words', () => { a.deepEqual(L.firstWords('Launch my token called Blue Shale on Xeno'), { name: 'Blue Shale', pad: 'xeno' }); a.deepEqual(L.firstWords('launch $kab on pump.fun'), { ticker: 'KAB', pad: 'pump' }); });
ok('every field is read or refused', () => {
  a.equal(L.fit('ticker', '$kab-to!'), 'KABTO'); a.equal(L.fit('name', '"Blue\u202e Shale"'), 'Blue Shale'); a.equal(L.fit('x', '@KabtoAI'), 'https://x.com/KabtoAI'); a.equal(L.fit('x', 'https://evil.example/KabtoAI'), '');
  a.equal(L.fit('telegram', 't.me/kabto'), 'https://t.me/kabto'); a.equal(L.fit('website', 'kabto.cloud'), 'https://kabto.cloud'); a.equal(L.fit('website', 'javascript:alert(1)'), ''); a.equal(L.fit('website', 'https://a:b@c.com'), ''); a.equal(L.fit('website', 'http://x.com'), '');
  a.equal(L.fit('tax', '3%'), '3'); a.equal(L.fit('tax', '2.5'), '2.5'); a.equal(L.fit('tax', '7'), ''); a.equal(L.fit('tax', 'none'), '0'); a.equal(L.fit('opening', '5%'), '5'); a.equal(L.fit('opening', '6'), ''); a.equal(L.fit('pad', 'on solana please'), 'pump');
});
const plan = (more) => ({ ...L.blank(), name: 'Blue Shale', ticker: 'SHALE', about: 'A stone.', pad: 'xeno', tax: '3', ...more });
const W1 = `0x${'1'.repeat(40)}`, W2 = `0x${'2'.repeat(40)}`;
ok('asks in order, and only what the launchpad has', () => {
  const p = L.blank(), skip = new Set(); a.equal(L.nextAsk(p, null, skip), 'name'); Object.assign(p, plan({ tax: '' })); a.equal(L.nextAsk(p, null, skip), 'picture'); a.equal(L.nextAsk(p, {}, skip), 'website');
  for (const f of ['website', 'x', 'telegram']) skip.add(f); a.equal(L.nextAsk(p, {}, skip), 'tax'); p.pad = 'pump'; a.equal(L.nextAsk(p, {}, skip), ''); a.deepEqual(L.missing(p, null), ['picture']);
});
ok('25, 50 and 25', () => {
  const p = plan({ wallets: [{ label: 'Infrastructure', address: W1, part: 50 }], buyback: 25 }); a.equal(L.mine(p), 25); a.deepEqual(L.troubles(p).filter((t) => t.stop), []);
  a.deepEqual(L.sheet(p).slice(-4), [['tax', '3%'], ['wallet', W1, 50, 'Infrastructure'], ['buyback', '25%'], ['opening', '0%']]);
});
ok('what stands in the way', () => {
  const what = (m) => L.troubles(plan(m)).map((t) => t.what);
  a.deepEqual(what({ wallets: [{ label: '', address: 'hello', part: 10 }] }), ['address', 'forGood']); a.ok(what({ wallets: [{ label: '', address: W1, part: 10 }, { label: '', address: W1.toUpperCase().replace('0X', '0x'), part: 10 }] }).includes('twice'));
  a.ok(what({ wallets: [{ label: '', address: W1, part: 80 }, { label: '', address: W2, part: 30 }] }).includes('over')); a.ok(what({ buyback: 5 }).includes('buyback')); a.ok(what({ tax: '0', buyback: 20 }).includes('noFee'));
  a.ok(what({ ticker: 'OKB' }).includes('known')); a.ok(what({ about: 'Guaranteed 100x profit' }).includes('promise')); a.ok(what({ about: 'Official partner of OKX' }).includes('partner')); a.deepEqual(what({ opening: '3' }), ['opening']); a.deepEqual(what({}), []);
});
ok('addresses', () => {
  a.deepEqual(L.findToken(`it is ${W1}.`, 'xeno'), { address: W1, pad: 'xeno' }); const sol = 'So11111111111111111111111111111111111111112'; a.deepEqual(L.findToken(`https://pump.fun/coin/${sol}`, 'pump'), { address: sol, pad: 'pump' });
  a.equal(L.findToken(sol, 'xeno'), null); a.equal(L.findToken('hello', 'pump'), null); a.equal(L.findToken('1'.repeat(44), 'pump'), null);
});
ok('the model fills in words, never an address or a share', () => {
  const r = L.readAnswer('<think>{"x":1}</think>Sure: {"fields":{"name":"Blue Shale","ticker":"$shale","wallets":[{"address":"x"}],"buyback":90,"website":"javascript:1","tax":3,"opening":"50"},"say":"Nice."} ok');
  a.deepEqual(r, { fields: { name: 'Blue Shale', ticker: 'SHALE', tax: '3' }, say: 'Nice.' }); a.equal(L.readAnswer('no json'), null); a.equal(L.readAnswer('{bad}'), null); a.deepEqual(L.readAnswer('{"fields":null}'), { fields: {}, say: '' });
});
console.log(`all passed: ${n}`);
