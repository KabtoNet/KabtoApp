// node contracts/build.mjs    needs solc 0.8.30 from npm. Writes KabtoSeal.json: the interface and the code that goes on the chain.
import { readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
const require = createRequire(process.env.KABTO_MODULES ? `file://${process.env.KABTO_MODULES}/` : import.meta.url), solc = require('solc');
const at = (f) => new URL(f, import.meta.url);
const input = { language: 'Solidity', sources: { 'KabtoSeal.sol': { content: readFileSync(at('KabtoSeal.sol'), 'utf8') } },
  settings: { optimizer: { enabled: true, runs: 10_000 }, evmVersion: 'paris', outputSelection: { '*': { '*': ['abi', 'evm.bytecode.object', 'evm.deployedBytecode.object', 'evm.methodIdentifiers'] } } } };
const out = JSON.parse(solc.compile(JSON.stringify(input)));
for (const e of out.errors ?? []) console.error(e.formattedMessage);
if (out.errors?.length) process.exit(1);
const c = out.contracts['KabtoSeal.sol'].KabtoSeal;
writeFileSync(at('KabtoSeal.json'), `${JSON.stringify({ compiler: solc.version(), settings: input.settings.optimizer, evmVersion: 'paris', abi: c.abi, selectors: c.evm.methodIdentifiers, bytecode: `0x${c.evm.bytecode.object}`, deployedBytecode: `0x${c.evm.deployedBytecode.object}` }, null, 1)}\n`);
writeFileSync(at('../app/seal-contract.json'), `${JSON.stringify({ compiler: solc.version(), bytecode: `0x${c.evm.bytecode.object}`, deployed: `0x${c.evm.deployedBytecode.object}` })}\n`);
console.log(`KabtoSeal.json: ${c.evm.deployedBytecode.object.length / 2} bytes on the chain`, c.evm.methodIdentifiers);
