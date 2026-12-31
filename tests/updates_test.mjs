// Is there a newer version? node tests/updates_test.mjs
import assert from 'node:assert/strict';
import { canUpdate, latest, newer, update } from '../app/js/updates.js';

assert.ok(newer('0.3.1', '0.3.0') && newer('v0.10.0', '0.9.9') && newer('1.0.0', '0.99.99'));
assert.ok(!newer('0.3.0', '0.3.0') && !newer('0.2.9', '0.3.0') && !newer('<b>9.9.9</b>', '0.3.0') && !newer('9.9.9', ''));
const says = (ok, json) => async () => ({ ok, status: ok ? 200 : 403, json: async () => json });
assert.equal(await latest(says(true, { tag_name: 'v0.4.0' })), '0.4.0');
for (const bad of [says(false, {}), says(true, {}), says(true, { tag_name: 'latest' })]) await assert.rejects(latest(bad));

// The desktop shell answers with events. A shell without the key says nothing, and the page then offers no update of its own.
assert.equal(canUpdate(), false); globalThis.kabtoUpdates = true; assert.equal(canUpdate(), true);
const hears = new EventTarget(); // Node has no events on the global object
Object.assign(globalThis, { addEventListener: hears.addEventListener.bind(hears), removeEventListener: hears.removeEventListener.bind(hears) });
const shell = (...list) => () => setTimeout(() => { for (const [how, share] of list) hears.dispatchEvent(Object.assign(new Event('kabto-update'), { detail: { how, share } })); });
const heard = [];
await assert.rejects(update((s) => heard.push(s), shell(['part', 40], ['part', 100], ['install', 100], ['failed', 0])), /did not work/);
assert.deepEqual(heard, [40, 100, 'install']);
assert.equal(await update(() => {}, shell(['same', 0])), 'same');
let asked = 0; const both = [update(() => {}, () => { asked++; shell(['same', 0])(); }), update(() => {}, () => { asked++; })];
assert.deepEqual([await Promise.all(both), asked], [['same', 'same'], 1]); // two clicks, one update
await assert.rejects(update(() => {}, () => {}, 30), /no answer/);
// Installing can wait for the password of the person: that is no reason to say that nothing changed while it goes on.
await assert.rejects(update(() => {}, () => { shell(['install', 100])(); setTimeout(shell(['failed', 0]), 90); }, 30), /did not work/);
console.log('updates: all good');
