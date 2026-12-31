// Is there a newer version? node tests/updates_test.mjs
import assert from 'node:assert/strict';
import { latest, newer } from '../app/js/updates.js';

assert.ok(newer('0.3.1', '0.3.0') && newer('v0.10.0', '0.9.9') && newer('1.0.0', '0.99.99'));
assert.ok(!newer('0.3.0', '0.3.0') && !newer('0.2.9', '0.3.0') && !newer('<b>9.9.9</b>', '0.3.0') && !newer('9.9.9', ''));
const says = (ok, json) => async () => ({ ok, status: ok ? 200 : 403, json: async () => json });
assert.equal(await latest(says(true, { tag_name: 'v0.4.0' })), '0.4.0');
for (const bad of [says(false, {}), says(true, {}), says(true, { tag_name: 'latest' })]) await assert.rejects(latest(bad));
console.log('updates: all good');
