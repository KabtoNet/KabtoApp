// node contracts/build.mjs    needs solc 0.8.30 from npm. Writes KabtoSeal.json and app/prize-contract.json: the interface and the code that goes on the chain.
import { readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
const require = createRequire(process.env.KABTO_MODULES ? `file://${process.env.KABTO_MODULES}/` : import.meta.url), solc = require('solc');
const at = (f) => new URL(f, import.meta.url);
const input = { language: 'Solidity', sources: Object.fromEntries(['KabtoSeal.sol', 'KabtoPrize.sol', 'KabtoMarket.sol'].map((f) => [f, { content: readFileSync(at(f), 'utf8') }])),
  settings: { optimizer: { enabled: true, runs: 10_000 }, evmVersion: 'paris', outputSelection: { '*': { '*': ['abi', 'evm.bytecode.object', 'evm.deployedBytecode.object', 'evm.methodIdentifiers'] } } } };
const out = JSON.parse(solc.compile(JSON.stringify(input)));
for (const e of out.errors ?? []) console.error(e.formattedMessage);
if (out.errors?.length) process.exit(1);
const c = out.contracts['KabtoSeal.sol'].KabtoSeal;
writeFileSync(at('KabtoSeal.json'), `${JSON.stringify({ compiler: solc.version(), settings: input.settings.optimizer, evmVersion: 'paris', abi: c.abi, selectors: c.evm.methodIdentifiers, bytecode: `0x${c.evm.bytecode.object}`, deployedBytecode: `0x${c.evm.deployedBytecode.object}` }, null, 1)}\n`);
writeFileSync(at('../app/seal-contract.json'), `${JSON.stringify({ compiler: solc.version(), bytecode: `0x${c.evm.bytecode.object}`, deployed: `0x${c.evm.deployedBytecode.object}` })}\n`);
console.log(`KabtoSeal.json: ${c.evm.deployedBytecode.object.length / 2} bytes on the chain`, c.evm.methodIdentifiers);
const p = out.contracts['KabtoPrize.sol'].KabtoPrize;
// Where the usual proxy puts it, with salt 0: sha3(0xff, proxy, salt, sha3(code)).
const { keccak_256 } = await import(process.env.KABTO_MODULES ? `file://${require.resolve('@noble/hashes/sha3.js')}` : '@noble/hashes/sha3.js'), b = (h) => Buffer.from(h, 'hex');
const place = (code) => `0x${Buffer.from(keccak_256(Buffer.concat([b('ff4e59b44847b379578588920ca78fbf26c0b4956c'), Buffer.alloc(32), Buffer.from(keccak_256(b(code)))]))).subarray(12).toString('hex')}`, address = place(p.evm.bytecode.object);
writeFileSync(at('../app/prize-contract.json'), `${JSON.stringify({ compiler: solc.version(), address, selectors: p.evm.methodIdentifiers, bytecode: `0x${p.evm.bytecode.object}`, deployed: `0x${p.evm.deployedBytecode.object}` })}\n`);
console.log(`KabtoPrize: ${p.evm.deployedBytecode.object.length / 2} bytes on the chain`, p.evm.methodIdentifiers);
const m = out.contracts['KabtoMarket.sol'].KabtoMarket;
writeFileSync(at('../app/market-contract.json'), `${JSON.stringify({ compiler: solc.version(), address: place(m.evm.bytecode.object), selectors: m.evm.methodIdentifiers, bytecode: `0x${m.evm.bytecode.object}`, deployed: `0x${m.evm.deployedBytecode.object}` })}\n`);
console.log(`KabtoMarket: ${m.evm.deployedBytecode.object.length / 2} bytes on the chain, at ${place(m.evm.bytecode.object)}`);
