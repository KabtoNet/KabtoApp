// prize-call.js: what the page of the prize and its contract have to agree on. No page is needed to use it.
import { CHAIN } from './chain.js';
import * as S from './seal.js';

export const PRIZE = '0x84bb703fe58690c8286daa55c0f7aeb3a9efd0bc', END = 1_799_280_000, WORDS = 'Kabto: try to break it. Nobody knows the key to these words.';
export const TOKEN = '0xa965a7468286dd7914bb5068f7092a973ca17777';
export const CALL = { claim: 'bb1757cf', burn: '44df8e70', balance: '70a08231' };
/** The public key: 61 hashes of public words, one after the other. Nobody has a secret for it. */
export const prizeKey = async () => S.join(...await Promise.all(Array.from({ length: 61 }, (_, i) => S.sha256(S.utf8(WORDS), Uint8Array.of(i)))));
/** What has to be signed for this winner, the same as in the contract. */
export const prizeMessage = (winner, at = PRIZE) => S.sha256(S.utf8('Kabto prize v1\n'), S.number(CHAIN.id), S.unhex(at, 20), S.unhex(winner, 20));
/** A signature as people bring it: hex, with or without 0x and spaces. null: not one. */
export const readSignature = (t) => { const h = String(t).replace(/\s+/g, '').replace(/^0x/i, '').toLowerCase(); return h.length === S.SIZE.signature * 2 && /^[0-9a-f]+$/.test(h) ? S.unhex(h, S.SIZE.signature) : null; };
export const claimCall = (winner, sig) => { const word = (n) => S.hex(S.number(n)); return `0x${CALL.claim}${winner.slice(2).toLowerCase().padStart(64, '0')}${word(64)}${word(sig.length)}${S.hex(sig).padEnd(Math.ceil(sig.length / 32) * 64, '0')}`; };
