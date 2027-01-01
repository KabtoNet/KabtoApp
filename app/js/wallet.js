// wallet.js: the only place where Kabto speaks to a wallet, and the wallet is the person's own. Kabto never sees its key. It asks
// for one transaction to an address that is written in the code. There is money in it only when somebody buys in Kabto Market, and
// then the amount stands on the button. The wallet shows it and asks the person.
import { CHAIN } from './chain.js';
import { ask, balanceOf, feeFor } from './seal.js';
import { openMenu } from './ui.js';

const wallets = new Map();
addEventListener('eip6963:announceProvider', ({ detail: d }) => { if (d?.provider?.request && typeof d.info?.name === 'string') wallets.set(d.info.uuid, { name: d.info.name.slice(0, 40), provider: d.provider }); });

/** The wallet in this browser, or null. With more than one, a small menu at `from` asks which: closing it is a no. */
export async function wallet(from, title) {
  dispatchEvent(new Event('eip6963:requestProvider'));
  await new Promise((r) => { setTimeout(r, 150); });
  const all = [...wallets.values()];
  if (!all.length && globalThis.okxwallet?.request) all.push({ name: 'OKX Wallet', provider: globalThis.okxwallet });
  if (!all.length && globalThis.ethereum?.request) all.push({ name: 'Wallet', provider: globalThis.ethereum });
  if (all.length < 2) return all[0]?.provider ?? null;
  return new Promise((yes, no) => { openMenu(from, title, [{ title, items: all.map((w) => ({ name: w.name, act: () => yes(w.provider) })) }], () => no(Object.assign(new Error('closed'), { code: 4001 }))); });
}

/** The address of the wallet, after the person said yes in it. Nothing is signed. */
export async function walletAddress(provider) {
  const [a] = await provider.request({ method: 'eth_requestAccounts' }) ?? [];
  return /^0x[0-9a-f]{40}$/i.test(a) ? a : null;
}
/** The same on Solana: OKX Wallet first, then whatever wallet is there. null: none. */
export async function solanaAddress() {
  const w = globalThis.okxwallet?.solana ?? globalThis.phantom?.solana ?? globalThis.solana;
  if (typeof w?.connect !== 'function') return null;
  const got = await w.connect(), a = String(got?.publicKey ?? w.publicKey ?? '');
  return /^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(a) ? a : null;
}

/** Resolves with the hash of the transaction. Code 4001 is a no from the person, 'chain' a wallet that stays on another chain,
 *  'funds' (with fee and balance) one that cannot pay: said before the wallet is asked. tell(what, about) says what is going on:
 *  'other' the wallet is on another chain, 'fee' {fee, balance} right before the question, 'sent' {tx}. */
export async function send(provider, to, data, { chain = CHAIN, urls = CHAIN.rpcUrls, tell = () => {}, value = 0n } = {}) {
  const id = `0x${chain.id.toString(16)}`, onChain = async () => Number(await provider.request({ method: 'eth_chainId' })) === chain.id;
  const [from] = await provider.request({ method: 'eth_requestAccounts' }) ?? [];
  if (!/^0x[0-9a-f]{40}$/i.test(from)) throw new Error('tx');
  if (!await onChain()) {
    tell('other');
    try { await provider.request({ method: 'wallet_switchEthereumChain', params: [{ chainId: id }] }); } catch (e) {
      if (e?.code === 4001) throw e;
      await provider.request({ method: 'wallet_addEthereumChain', params: [{ chainId: id, chainName: chain.name, rpcUrls: [chain.rpcUrls[0]], nativeCurrency: { name: 'OKB', symbol: 'OKB', decimals: 18 }, blockExplorerUrls: [chain.explorer] }] });
    }
    if (!await onChain()) throw new Error('chain');
  }
  const coins = `0x${value.toString(16)}`, t = value ? { from, to, data, value: coins } : { from, to, data };
  await ask('eth_call', [t, 'latest'], urls); // a refusal costs nothing here
  // The fee and the balance come from the chain, not from the wallet. When they cannot be read, the wallet will say it.
  const [fee, balance] = await Promise.all([feeFor(t, urls).catch(() => null), balanceOf(from, urls).catch(() => null)]);
  if (fee !== null && balance !== null && balance < fee + value) throw Object.assign(new Error('funds'), { fee: fee + value, balance });
  tell('fee', { fee, balance });
  const tx = await provider.request({ method: 'eth_sendTransaction', params: [{ from, to, data, value: coins }] });
  if (!/^0x[0-9a-f]{64}$/i.test(tx)) throw new Error('tx');
  tell('sent', { tx });
  return tx;
}

/** true: on the chain. false: refused there. null: not known after a while. */
export async function landed(tx, urls) {
  for (let i = 0; i < 40; i++) {
    const r = await ask('eth_getTransactionReceipt', [tx], urls).catch(() => null);
    if (r) return r.status === '0x1';
    await new Promise((d) => { setTimeout(d, 2500); });
  }
  return null;
}
