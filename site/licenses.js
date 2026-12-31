// Licenses in plain words. explain(license) -> { group: 'free' | 'share' | 'limits' | 'unknown', short, long }
// A reading aid, not legal advice. Takes the values of `l` in projects.json, and the usual other spellings.

const FREE = 'Use it, change it and sell what you make, also in closed products.';
const KEEP = 'Keep the copyright and license text with it.';

/** key: [group, what you may do] */
const KNOWN = {
  'MIT': ['free', `${FREE} ${KEEP}`],
  'MIT-0': ['free', `${FREE} You do not even have to name the author.`],
  'Apache-2.0': ['free', `${FREE} Keep the license and notices, and say which files you changed. Includes a patent license. Names and logos are not included.`],
  'BSD-2-Clause': ['free', `${FREE} ${KEEP}`],
  'BSD-3-Clause': ['free', `${FREE} ${KEEP} Do not use the authors' names to promote your product.`],
  'BSD': ['free', `${FREE} ${KEEP} There are several BSD versions: check which one.`],
  'ISC': ['free', `${FREE} ${KEEP}`],
  'PostgreSQL': ['free', `${FREE} ${KEEP}`],
  'Zlib': ['free', `${FREE} Do not claim you wrote the original, and mark your changes.`],
  'Unlicense': ['free', 'Given to the public domain. Use it for anything, no conditions.'],
  'CC0-1.0': ['free', 'Given to the public domain as far as the law allows. Use it for anything, no conditions.'],
  'CC-BY-4.0': ['free', 'Use, change and sell it. Name the author, link the license and say what you changed.'],
  'OpenMDW-1.1': ['free', 'Made for AI models. Use, change and sell it. Keep the license and notices when you pass it on.'],
  'MPL-2.0': ['share', 'Free to use, also in products you sell. If you give it to others, publish the files of this project that you changed. Your own files can stay closed.'],
  'LGPL-2.1': ['share', 'Free to use, also from a closed product. If you give it to others, publish your changes to this project and let people replace it with their own version.'],
  'LGPL-3.0': ['share', 'Free to use, also from a closed product. If you give it to others, publish your changes to this project and let people replace it with their own version.'],
  'GPL-2.0': ['share', 'Free to use and sell. If you give others a program built on it, give them the full source code under the same license.'],
  'GPL-3.0': ['share', 'Free to use and sell. If you give others a program built on it, give them the full source code under the same license.'],
  'AGPL-3.0': ['share', 'Free to use and sell. If you give others a program built on it, or change it and let people use it over a network, offer them the full source code under the same license.'],
  'EUPL-1.2': ['share', 'Free to use and sell. If you share a changed version, also as an online service, publish its source code.'],
  'CC-BY-SA-4.0': ['share', 'Use, change and sell it. Name the author, and share changed versions under the same license.'],
  'CC-BY-NC-4.0': ['limits', 'Not for commercial use. Otherwise use and change it, and name the author.'],
  'CC-BY-NC-SA-4.0': ['limits', 'Not for commercial use. Name the author, and share changed versions under the same license.'],
  'CC-BY-ND-4.0': ['limits', 'Share it as it is and name the author. Changed versions may not be shared.'],
  'CC-BY-NC-ND-4.0': ['limits', 'Not for commercial use, and changed versions may not be shared. Name the author.'],
  'BUSL-1.1': ['limits', 'The code is public, but use in production is limited by the terms in the file. Each version becomes open source later, on a date set there.'],
  'Elastic-2.0': ['limits', 'Free to use and change. You may not offer it to others as a hosted service, remove its license key checks or its notices.'],
  'SSPL-1.0': ['limits', 'Free to use. If you offer it as a service, you must publish the code of everything that runs that service.'],
  'RSALv2': ['limits', 'Free to use and change. You may not sell it or offer it to others as a hosted service.'],
  'FSL-1.1': ['limits', 'Free to use, but not to build a competing product. Each version becomes open source after two years.'],
  'Sustainable Use License': ['limits', 'Free for your own internal business, personal or non-commercial use. You may pass it on only free of charge and for non-commercial purposes.'],
  'PolyForm Noncommercial 1.0.0': ['limits', 'For non-commercial use. A commercial use needs an agreement with the author: the file may say how to ask.'],
  'PolyForm Shield 1.0.0': ['limits', 'Free to use, but not to make a product that competes with it.'],
  'Open WebUI License': ['limits', 'Free to use and change, also in business. The Open WebUI name and logo must stay, unless you have fewer than 50 users in 30 days, written permission or an enterprise license.'],
  'Llama Community License': ['limits', 'Meta\'s own terms. Commercial use is allowed with conditions: a use policy, naming Llama, and a separate license for very large companies.'],
  'MITNC-1.0': ['limits', 'MIT-style permissions, except for one named company, Anthropic, and those acting for it. Changed versions must keep that exclusion.'],
};

const QUALIFIERS = {
  '(parts excluded)': 'Some folders are under other terms, often paid or more limited. The LICENSE or README file names them.',
  '(weights differ)': 'This covers the code. Some of the model weights have stricter terms, sometimes no commercial use: check each model.',
  'with extra conditions': 'The project adds its own conditions to the standard license, for example on credit, branding or very large use. Read its LICENSE file.',
  'with Commons Clause': 'Free to use and change, but an added clause forbids selling it, and selling hosting or support for it. For the rest the standard license applies.',
};
const NAMES = { free: 'free to use', share: 'free, share your changes', limits: 'with limits' };
const ORDER = ['free', 'share', 'limits'];
const UNKNOWN = { group: 'unknown', short: 'Not stated', long: "Not stated in the list. Check the project's own LICENSE file." };

/** One license name in any usual spelling -> a key of KNOWN, or ''. */
function key(text) {
  const t = text.toLowerCase().replace(/[\s_,]+/g, '-').replace(/^the-/, '').replace(/-(only|or-later)$|\+$/, '')
    .replace(/-version-/, '-').replace(/-licen[sc]ed?$|-licen[sc]e(?=-\d|-v\d)/, '').replace(/-v(?=\d)/, '-').replace(/-+/g, '-');
  const version = /(\d)(?:\.(\d))?/.exec(t);
  const major = version?.[1];
  if (/^(mit|expat|mit-expat)$/.test(t)) return 'MIT';
  if (t === 'mit-0') return 'MIT-0';
  if (/^(apache|asl)(-?2(\.0)?)?$/.test(t)) return 'Apache-2.0';
  if (/^(new-|modified-)bsd$|^bsd-?3(-clause)?$|^3-clause-bsd$/.test(t)) return 'BSD-3-Clause';
  if (/^(simplified-|freebsd)|^bsd-?2(-clause)?$|^2-clause-bsd$/.test(t)) return 'BSD-2-Clause';
  if (/^(gnu-)?agpl(-?v?3(\.0)?)?$/.test(t)) return 'AGPL-3.0';
  if (/^(gnu-)?lgpl-?v?2(\.\d)?$/.test(t)) return 'LGPL-2.1';
  if (/^(gnu-)?lgpl(-?v?3(\.0)?)?$/.test(t)) return 'LGPL-3.0';
  if (/^(gnu-)?gpl(-?v?[23](\.0)?)?$/.test(t)) return major === '2' ? 'GPL-2.0' : 'GPL-3.0';
  if (t === 'unlicense') return 'Unlicense';
  if (/^mpl(-?2(\.0)?)?$/.test(t)) return 'MPL-2.0';
  if (/^cc0(-1(\.0)?)?$/.test(t)) return 'CC0-1.0';
  if (/^cc-by(-nc)?(-sa|-nd)?(-\d(\.\d)?)?$/.test(t)) return `${t.replace(/-\d.*$/, '').toUpperCase()}-4.0`;
  if (/^(busl|bsl|business-source)(-?1(\.1)?)?$/.test(t)) return 'BUSL-1.1';
  if (/^(elastic|elv2)(-?2(\.0)?)?$/.test(t)) return 'Elastic-2.0';
  if (/^sspl(-?1(\.0)?)?$/.test(t)) return 'SSPL-1.0';
  if (/^fsl(-|$)/.test(t)) return 'FSL-1.1';
  if (/^polyform-(noncommercial|shield)/.test(t)) return t.includes('shield') ? 'PolyForm Shield 1.0.0' : 'PolyForm Noncommercial 1.0.0';
  const same = (a) => a.toLowerCase().replace(/[^a-z0-9]+/g, '').replace(/license$/, '');
  return Object.keys(KNOWN).find((k) => same(k) === same(text)) || '';
}

const named = (license) => ({ group: 'unknown', short: license, long: "We have no plain reading of this license. Read the project's own LICENSE file before you use it." });

export function explain(license) {
  const text = typeof license === 'string' ? license.trim().replace(/\s+/g, ' ') : '';
  if (!text || /^(null|none|unknown|not stated|n\/a)$/i.test(text)) return { ...UNKNOWN };

  const extra = Object.keys(QUALIFIERS).find((q) => text.toLowerCase().endsWith(q.toLowerCase()));
  const base = extra ? text.slice(0, -extra.length).trim() : text;
  const choice = !/ and |\+(?=.)| & /i.test(base);
  const parts = base.split(/\s+or\s+(?!later)|\s+and\s+|\s*\/\s*|\s*&\s*|\s+\+\s+/i).filter(Boolean);
  const keys = parts.map(key);
  if (keys.some((k) => !k)) return named(text);

  const groups = keys.map((k) => ORDER.indexOf(KNOWN[k][0]));
  const group = extra ? 'limits' : ORDER[choice ? Math.min(...groups) : Math.max(...groups)];
  let long = KNOWN[keys[0]][1];
  if (keys.length > 1) {
    const each = [...new Set(keys)].map((k) => `${k}: ${KNOWN[k][1]}`).join(' ');
    long = choice ? `You choose which one applies to you. ${each}` : `Different parts are under different licenses. ${each}`;
  }
  // The limit comes first: nobody should stop reading at "sell what you make".
  if (extra) long = extra.includes('Commons') ? QUALIFIERS[extra] : `${QUALIFIERS[extra]} The rest, ${base}: ${long}`;
  return { group, short: `${text}: ${NAMES[group]}`, long };
}
