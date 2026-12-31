// address.js: the chain Kabto reads, and how an address looks. Small, because every start needs it; chain.js does the reading.
export const CHAIN = Object.freeze({
  id: 196,
  name: 'X Layer',
  rpcUrls: Object.freeze(['https://rpc.xlayer.tech', 'https://xlayerrpc.okx.com']),
  explorer: 'https://www.okx.com/web3/explorer/xlayer',
});

/** The address when the text is one address and nothing else, otherwise null. */
export function findAddress(text) {
  const t = String(text ?? '').trim();
  return /^0x[0-9a-fA-F]{40}$/.test(t) ? t : null;
}

/** A coin on Solana: its address alone, or a link to it on Pump.fun. An address there is 32 to 44 letters and digits, without 0, O, I and l. */
export function findMint(text) {
  const t = String(text ?? '').trim(), link = /^(?:https?:\/\/)?(?:www\.)?pump\.fun\/(?:coin\/|advanced\/coin\/)?([1-9A-HJ-NP-Za-km-z]{32,44})(?:[/?#]\S*)?$/.exec(t);
  const a = link?.[1] ?? t;
  return /^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(a) && /[0-9]/.test(a) && /[a-z]/.test(a) && /[A-Z]/.test(a) ? a : null;
}
/** A transaction on X Layer: its hash alone, or a link to it in the explorer of OKX. */
export function findTx(text) {
  const t = String(text ?? '').trim(), link = /^(?:https?:\/\/)?(?:www\.|web3\.)?(?:okx\.com|oklink\.com)\/\S{0,80}?(?:xlayer|x-layer)\S{0,20}?\/tx\/(0x[0-9a-fA-F]{64})(?:[/?#]\S*)?$/.exec(t);
  const h = link?.[1] ?? t;
  return /^0x[0-9a-fA-F]{64}$/.test(h) ? h.toLowerCase() : null;
}
/** What a report can be made of: a token or a wallet on X Layer, also as a link to it on Flap, a transaction there, or a coin on Solana. */
export const findToken = (text) => findAddress(text) ?? /^(?:https?:\/\/)?(?:www\.)?flap\.sh\/xlayer\/(0x[0-9a-fA-F]{40})(?:[/?#]\S*)?$/.exec(String(text ?? '').trim())?.[1] ?? findTx(text) ?? findMint(text);
