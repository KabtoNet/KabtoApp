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
