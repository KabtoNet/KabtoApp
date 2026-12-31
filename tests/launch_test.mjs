// The rules of a launch: node tests/launch_test.mjs
import { strict as a } from 'node:assert';
import * as L from '../app/js/launch.js';
let n = 0; const ok = (name, f) => { f(); n++; console.log('ok   ', name); };
ok('orders to launch', () => {
  for (const s of ['Launch $KABTO', 'launch a token', 'Launch my token called Blue Shale on Xeno', 'please create a memecoin', 'I want to launch a coin', "let's launch $abc", 'lance un token', 'je veux lancer $KABTO', 'Can you deploy a new token']) a.ok(L.wantsLaunch(s), s);
  for (const s of ['create a token for my API', 'How do I launch a token?', 'make a JWT token', 'launch a rocket', 'create a github token', 'What is a coin?', 'make a coin flip game', 'start a tokenizer', 'make a coin sorter', 'create a token counter', 'make a token bucket limiter', 'start a coin collection', 'create $TSLA analysis', 'make a coin in CSS', 'make a coin-operated machine', 'x'.repeat(400)]) a.ok(!L.wantsLaunch(s), s);
  for (const s of ['Launch token KABTO', 'launch $kab token on pump', 'launch a coin \u{1F680}', 'make a memecoin about frogs', 'launch my token, please', 'cr\u00e9e un token appel\u00e9 Lune']) a.ok(L.wantsLaunch(s), s);
});
ok('the command', () => { a.deepEqual(['/launch', '/Launch  $KAB on pump', '/launch Blue Shale', '/launch my token called Lune', '/launcher', 'say /launch', '/launch\n'].map(L.launchCommand), ['Launch a token', 'Launch $KAB on pump', 'Launch a token called Blue Shale', 'Launch my token called Lune', null, null, 'Launch a token']); a.equal(L.firstWords(L.launchCommand('/launch Blue Shale')).name, 'Blue Shale'); });
ok('the first words', () => { a.deepEqual(L.firstWords('Launch my token called Blue Shale on Xeno'), { name: 'Blue Shale', pad: 'xeno' }); a.deepEqual(L.firstWords('launch $kab on pump.fun'), { ticker: 'KAB', pad: 'pump' });
  a.deepEqual(L.firstWords('Launch a token called Pumpkin'), { name: 'Pumpkin' }); a.deepEqual(L.firstWords('launch $PUMP on Xeno'), { ticker: 'PUMP', pad: 'xeno' }); a.equal(L.fit('pad', 'Xeno or Pump.fun?'), ''); });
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
  a.ok(what({ wallets: [{ label: '', address: W1, part: 80 }, { label: '', address: W2, part: 30 }] }).includes('over')); a.ok(what({ buyback: 5 }).includes('buyback'));
  const thirds = plan({ wallets: [W1, W2, `0x${'3'.repeat(40)}`].map((address, i) => ({ label: '', address, part: i === 2 ? 33.4 : 33.3 })) }); a.equal(L.mine(thirds), 0); a.deepEqual(L.troubles(thirds).filter((t) => t.stop), []); thirds.wallets[0].part = 33.4; a.deepEqual(L.troubles(thirds).filter((t) => t.stop).map((t) => t.about), [100.1]);
  a.ok(what({ tax: '0', buyback: 20 }).includes('noFee'));
  a.ok(what({ ticker: 'OKB' }).includes('known')); a.ok(what({ about: 'Guaranteed 100x profit' }).includes('promise')); a.ok(what({ about: 'Official partner of OKX' }).includes('partner')); a.deepEqual(what({ opening: '3' }), ['opening']); a.deepEqual(what({}), []);
});
ok('addresses', () => {
  a.deepEqual(L.findToken(`it is ${W1}.`, 'xeno'), { address: W1, pad: 'xeno' }); const sol = 'So11111111111111111111111111111111111111112'; a.deepEqual(L.findToken(`https://pump.fun/coin/${sol}`, 'pump'), { address: sol, pad: 'pump' });
  a.equal(L.findToken(sol, 'xeno'), null); a.equal(L.findToken('hello', 'pump'), null); a.equal(L.findToken('1'.repeat(44), 'pump'), null);
  a.equal(L.findToken(W1, 'pump'), null); a.equal(L.findToken(`${W1} ${W2}`, 'xeno'), null); a.deepEqual(L.findToken(`${W1} ${W1}`, ''), { address: W1, pad: 'xeno' });
  a.equal(L.findToken(sol + sol, 'pump'), null, 'a piece of a transaction'); a.equal(L.findToken(`0x${'a1'.repeat(32)}`, ''), null);
});
ok('a post with another address is noticed', () => {
  const t = { address: `0x${'aB'.repeat(20)}`, pad: 'xeno' }, sol = { address: 'So11111111111111111111111111111111111111112', pad: 'pump' };
  a.ok(!L.strangeAddress(`Buy nothing. ${t.address.toLowerCase()}`, t)); a.ok(L.strangeAddress(t.address.replace(/B$/, 'C'), t)); a.ok(L.strangeAddress(t.address.slice(0, -1), t)); a.ok(!L.strangeAddress(`${t.address} and ${W2}`, t, `send it to ${W2}`));
  a.ok(!L.strangeAddress(`https://pump.fun/coin/${sol.address}`, sol)); a.ok(L.strangeAddress(sol.address.replace('So1', 'So2'), sol)); a.ok(!L.strangeAddress('An internationalization text without any.', t));
});
ok('a seed phrase or a key is seen, a sentence is not', () => {
  const words = 'apple river stone cloud window table garden forest silver orange purple yellow';
  for (const s of [words, words.replace('apple', 'Apple'), words.split(' ').map((w, i) => `${i + 1}. ${w}`).join('\n'), words.replaceAll(' ', ', '), `my words are: ${words}`, 'a1'.repeat(32), `0x${'a1'.repeat(32)}`, '5'.repeat(20) + 'Kj'.repeat(34), JSON.stringify(Array.from({ length: 64 }, (_, i) => (i * 37) % 256)), `[${Array.from({ length: 64 }, (_, i) => i).join(', ')}]`]) a.ok(L.isSecret(s), s);
  for (const s of ['A cute frog token with friends that jump over every chart and never stop smiling today', W1, `https://www.okx.com/web3/explorer/xlayer/tx/0x${'a1'.repeat(32)}`, 'Blue Shale', '[1, 2, 3]', `[${'7, '.repeat(20)}7]`, '']) a.ok(!L.isSecret(s), s);
});
ok('the model fills in words, never an address or a share', () => {
  const r = L.readAnswer('<think>{"x":1}</think>Sure: {"fields":{"name":"Blue Shale","ticker":"$shale","wallets":[{"address":"x"}],"buyback":90,"website":"javascript:1","tax":3,"opening":"50"},"say":"Nice."} ok');
  a.deepEqual(r, { fields: { name: 'Blue Shale', ticker: 'SHALE', tax: '3' }, ideas: [], plan: '', say: 'Nice.' }); a.equal(L.readAnswer('no json'), null); a.equal(L.readAnswer('{bad}'), null); a.deepEqual(L.readAnswer('{"fields":null}'), { fields: {}, ideas: [], plan: '', say: '' });
  const f = { name: 'Blue', website: 'https://blue.example', x: 'https://x.com/blue_shale', telegram: 'https://t.me/fake', tax: '3', opening: '5', pair: 'USDC' };
  a.deepEqual(L.fromPerson(f, 'find a name', 'find a name'), { name: 'Blue' }, 'a link, a fee or a buy that nobody said'); a.deepEqual(L.fromPerson(f, '3% and I buy 5%, in USDC', 'www.Blue.example, @blue_shale'), { name: 'Blue', website: 'https://blue.example', x: 'https://x.com/blue_shale', tax: '3', opening: '5', pair: 'USDC' });
  a.deepEqual(L.fromPerson({ tax: '0', opening: '3' }, 'no fee, and 13 friends', ''), { tax: '0' });
});
ok('Flap, on X Layer', () => {
  a.equal(L.fit('pad', 'launch it on Flap'), 'flap'); a.equal(L.fit('pad', 'flap.sh on x layer'), 'flap'); a.equal(L.fit('pad', 'x layer'), 'xeno'); a.equal(L.fit('pad', 'flap or xeno?'), '');
  a.equal(L.fit('tax', '7%', 'flap'), '7'); a.equal(L.fit('tax', '10', 'flap'), '10'); a.equal(L.fit('tax', '11', 'flap'), ''); a.equal(L.fit('tax', '7%'), ''); a.equal(L.fit('tax', 'none', 'flap'), '0');
  a.equal(L.fit('pair', 'usdt', 'flap'), 'USDT0'); a.equal(L.fit('pair', 'USDC', 'flap'), ''); a.equal(L.fit('dex', 'PotatoSwap please', 'flap'), 'PotatoSwap'); a.equal(L.fit('dex', 'uniswap'), '');
  const p = plan({ pad: 'flap', tax: '5' }), skip = new Set(['website', 'x', 'telegram']);
  a.equal(L.nextAsk(p, {}, skip), 'dex'); p.dex = 'Uniswap'; a.equal(L.nextAsk(p, {}, skip), 'split'); skip.add('split'); a.equal(L.nextAsk(p, {}, skip), ''); a.deepEqual(L.missing(p, {}), []);
  a.deepEqual(L.troubles(p).filter((t) => t.stop), []); p.split = L.splitOf({ creator: 60, burn: 30 }); a.deepEqual(L.troubles(p).map((t) => t.what), ['split']);
  p.split = L.splitOf({ creator: 50, dividend: 50 }); a.deepEqual(L.troubles(p).map((t) => t.what), ['dividend']);
  a.deepEqual(L.sheet(p).slice(3, 7), [['pair', 'OKB'], ['dex', 'Uniswap'], ['tax', '5% on buys, 5% on sells'], ['split', '50%', 'creator']]);
  p.tax = '0'; a.equal(L.nextAsk(p, {}, new Set(['website', 'x', 'telegram'])), ''); a.ok(!L.sheet(p).some(([k]) => k === 'split'));
  const q = plan({ pad: 'flap', tax: '10', pair: 'USDT0', dex: 'Uniswap' }); q.pad = 'xeno'; L.settle(q); a.equal(q.tax, ''); a.equal(q.pair, 'OKB'); a.equal(q.dex, '');
  const t = L.findToken(`0x${'a'.repeat(36)}7777`, 'flap'); a.equal(t.pad, 'flap'); a.ok(L.flapLike(t.address)); a.ok(!L.flapLike(W2));
  a.deepEqual(L.readAnswer('{"fields":{"pad":"flap","tax":8,"dex":"PotatoSwap"},"say":""}').fields, { pad: 'flap', tax: '8', dex: 'PotatoSwap' });
  a.ok(L.workPrompt(p, t, []).includes('launched on Flap'));
});
ok('three launchpads, X Layer first', () => {
  a.deepEqual(L.ORDER_PADS, ['xeno', 'flap', 'pump']); for (const id of L.ORDER_PADS) a.ok(L.PADS[id]);
  a.deepEqual(L.ORDER_PADS.map((id) => L.PADS[id].chain), ['X Layer', 'X Layer', 'Solana']);
});
ok('where every 100 of fees goes', () => {
  const p = plan({}); a.deepEqual(L.flow(p), [{ to: 'xeno', part: 33.3 }, { to: 'mine', part: 66.7 }]); a.equal(L.planOf(p), 'build');
  a.ok(L.usePlan(p, 'buildBurn')); a.equal(p.buyback, 50); a.equal(L.planOf(p), 'buildBurn'); a.deepEqual(L.flow(p).map((r) => r.part), [33.3, 33.3, 33.3]);
  a.ok(L.usePlan(p, 'burn')); a.equal(L.mine(p), 0); a.deepEqual(L.flow(p).map((r) => r.to), ['xeno', 'buyback']); a.ok(!L.usePlan(p, 'holders'), 'Xeno has no share for holders'); a.equal(p.buyback, 100);
  const shared = plan({ tax: '2.5', wallets: [{ label: 'Team', address: W1, part: 40 }] }); L.usePlan(shared, 'buildBurn'); a.equal(shared.buyback, 30, 'half of what is left after the other wallets'); a.equal(L.mine(shared), 30);
  a.deepEqual(L.flow(shared), [{ to: 'xeno', part: 35 }, { to: 'mine', part: 19.5 }, { to: 'wallet', label: 'Team', part: 26 }, { to: 'buyback', part: 19.5 }]); a.deepEqual(L.troubles(shared).filter((t) => t.stop), []);
  a.equal(L.usePlan(shared, 'build') && shared.buyback, 0); a.deepEqual(shared.wallets.length, 1, 'a plan never takes a wallet away');
  a.deepEqual(L.flow(plan({ tax: '0' })), []); a.deepEqual(L.flow(plan({ tax: '' })), []); a.deepEqual(L.flow(plan({ wallets: [{ label: '', address: W1, part: 120 }] })), [], 'more than 100');
  const f = plan({ pad: 'flap', tax: '5' }); a.deepEqual(L.flow(f), [{ to: 'creator', part: 100 }]); a.ok(L.usePlan(f, 'holders')); a.deepEqual(L.flow(f), [{ to: 'dividend', part: 100 }]); a.equal(L.planOf(f), 'holders'); a.deepEqual(L.troubles(f).map((t) => t.what), ['dividend']);
  L.usePlan(f, 'buildBurn'); a.equal(L.flowLine(f), '50 to the creator wallet, 50 to burning'); f.split = L.splitOf({ creator: 70 }); a.deepEqual(L.flow(f), []); a.equal(L.planOf(f), '');
  a.ok(!L.usePlan(plan({ pad: 'pump' }), 'build'));
});
ok('the model suggests, the person chooses', () => {
  const r = L.readAnswer('{"fields":{"name":"Blue Shale"},"ideas":[{"name":"Blue Shale","ticker":"SHALE"},{"name":"Flint","ticker":"$flint"},"Slate",{"name":"Bitcoin","ticker":"BTC2"},{"name":"Granite","ticker":"OKB"},{"name":"Basalt"},{"name":"Quartz"}],"plan":"buildBurn","say":"Ideas."}');
  a.deepEqual(r.ideas, [{ name: 'Flint', ticker: 'FLINT' }, { name: 'Slate', ticker: '' }, { name: 'Basalt', ticker: '' }], 'no copy of the form, no known coin, three at most'); a.equal(r.plan, 'buildBurn');
  a.equal(L.readAnswer('{"plan":"holders"}').plan, '', 'Xeno has no plan for holders'); a.equal(L.readAnswer('{"fields":{"pad":"flap"},"plan":"holders"}').plan, 'holders'); a.equal(L.readAnswer('{"plan":"moon"}', 'flap').plan, ''); a.deepEqual(L.readAnswer('{"ideas":"Flint"}').ideas, []);
  a.deepEqual(L.fromPerson({ name: 'Flint', pad: 'flap' }, 'find me a name', 'a token about stones'), { name: 'Flint' }, 'the launchpad comes from the person');
  a.deepEqual(L.fromPerson({ pad: 'flap' }, 'on Flap please', ''), { pad: 'flap' }); a.deepEqual(L.fromPerson({ pad: 'xeno' }, 'yes', 'I want it on X Layer'), { pad: 'xeno' });
  const prompt = L.readPrompt(plan({ pad: 'xeno', tax: '3', buyback: 50 }), 'the fee');
  for (const s of ['seed phrase', 'never call a share for holders income', '"buildBurn"', 'Of every 100 paid in fees now: 33.3 to Xeno, 33.3 to the wallet that launches, 33.3 to buying back and burning', 'up to 7 wallets', 'Never choose them for the person']) a.ok(prompt.includes(s), s);
});
ok('a model that promises money is caught, one that says no is not', () => {
  for (const s of ['This will pump hard!', 'Easy 10x for holders.', 'Burning guarantees the price.', 'To the moon \u{1F680}', 'Holders get passive income.', 'Un gain garanti.']) a.ok(L.promises(s), s);
  for (const s of ['Nobody can guarantee a price.', "I can't promise it will go up.", 'Burning does not raise the price. Here are three names.', 'A calm token about stones.', '', null, 'Ne promettez jamais un gain garanti.']) a.ok(!L.promises(s), s);
});
console.log(`all passed: ${n}`);
