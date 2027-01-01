// The one place for addresses. An empty string means: not ready, so its button or icon is not shown.
// Only paste a full https:// address that you opened yourself.
export const DOMAIN = 'https://www.kabto.cloud'; // the site's own address
export const GITHUB = 'https://github.com/KabtoNet/KabtoApp'; // where the code is
export const X = 'https://x.com/KabtoAI';
export const TELEGRAM = 'https://t.me/KabtoAI';  // the public group
export const HUGGINGFACE = 'https://huggingface.co/spaces/Kabto/KabtoAI'; // the app as a Space on Hugging Face
export const CONTACT = '';   // an e-mail address, for privacy questions

// $KABTO. Fill it in on the day of the launch, copied from the page of the token itself: live.js shows the rest by itself.
export const TOKEN = {
  address: '0xa965a7468286dd7914bb5068f7092a973ca17777', // 0x and 40 signs, on X Layer
  page: 'https://flap.sh/xlayer/0xa965a7468286dd7914bb5068f7092a973ca17777',    // the page of the token on flap.sh
  bought: 'We bought 15,000,000 at the launch, 1.5% of the supply, and burned all of it on 31 December 2026.',  // what we bought at the launch, as one sentence
  wallet: '0x02E87cB5aF4082696F67D7b41CB24d97Cd6A8595', // our wallet, for the numbers on the $KABTO page
  fees: '0x8ccbc7287025de1f7ed11ab4767b58195a8e01a0',   // the contract of Flap that divides the fee: taxProcessor() of the token
  wallets: '0x02E87cB5aF4082696F67D7b41CB24d97Cd6A8595 made the token and gets our 75% of the fee.', // the wallet that gets our part of the fee
};

// The files of a GitHub release. The site asks GitHub which of them exist, so a button never leads to nothing.
export const DOWNLOADS = {
  windows: [{ name: 'Download for Windows (.exe)', file: 'Kabto-windows-x64-setup.exe' }],
  mac: [{ name: 'Download for macOS (.dmg)', file: 'Kabto-macos-universal.dmg' }],
  linux: [{ name: 'AppImage', file: 'Kabto-linux-x64.AppImage' }, { name: 'Debian, Ubuntu (.deb)', file: 'Kabto-linux-x64.deb' }],
};

// What each system needs. Shown on its card once there is a file for it.
export const NEEDS = {
  windows: 'Windows 10 or 11, 64-bit.',
  mac: 'Apple silicon and Intel. We have not opened it on a Mac ourselves yet.',
  linux: 'Ubuntu 22.04 or later, and other systems of that age.',
};
