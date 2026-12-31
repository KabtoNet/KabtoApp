// download.js: which files of the latest release exist, and which one fits this computer. Used by the site and by soon/.
import * as settings from './settings.js';

export const NAMES = { windows: 'Windows', mac: 'macOS', linux: 'Linux' };

/** 'windows', 'mac', 'linux', or '' for a phone and for everything else. */
export function mySystem() {
  const text = `${navigator.userAgentData?.platform || ''} ${navigator.userAgent}`;
  if (/android|iphone|ipad|mobile/i.test(text) || (/mac/i.test(text) && navigator.maxTouchPoints > 1)) return '';
  if (/win/i.test(text)) return 'windows';
  if (/mac/i.test(text)) return 'mac';
  return /linux/i.test(text) ? 'linux' : '';
}

/** {version, files: {windows: [{name, url, mb}], ...}, command}. Null when nothing is published, so that no button leads to nothing. */
export async function latest() {
  if (!settings.GITHUB) return null;
  try {
    const r = await fetch(`${settings.GITHUB.replace('https://github.com/', 'https://api.github.com/repos/')}/releases/latest`, { headers: { accept: 'application/vnd.github+json' } });
    if (!r.ok) return null;
    const release = await r.json();
    const size = new Map(release.assets.map((a) => [a.name, a.size]));
    const files = Object.fromEntries(Object.entries(settings.DOWNLOADS).map(([system, list]) => [system, list.filter((f) => size.has(f.file)).map((f) => ({ name: f.name, url: `${settings.GITHUB}/releases/latest/download/${f.file}`, mb: Math.max(1, Math.round(size.get(f.file) / 1e6)) }))]));
    if (!Object.values(files).some((l) => l.length)) return null;
    return { version: String(release.tag_name), files, command: [...size.keys()].some((n) => n.startsWith('Kabto-command-')) };
  } catch { return null; }
}
