// Run: node --experimental-strip-types src/lib/appUpdate.check.ts
import assert from 'node:assert/strict';

import { compareVersions, updateState } from './appUpdate.ts';

assert.equal(compareVersions('1.10.0', '1.9.2'), 1);
assert.equal(compareVersions('1.0', '1.0.0'), 0);
assert.equal(compareVersions('1.0.0', '1.0.1'), -1);

const cfg = { min_version: '1.2.0', required_after: '2027-02-01', ios_url: null, android_url: null };
const jan = new Date('2027-01-15');
assert.equal(updateState('1.2.0', cfg, jan), 'ok');
assert.equal(updateState('1.1.9', cfg, jan), 'ask');
assert.equal(updateState('1.1.9', cfg, new Date('2027-02-02')), 'must');
assert.equal(updateState('1.1.9', { ...cfg, required_after: null }, new Date('2030-01-01')), 'ask');
assert.equal(updateState('1.0.0', null), 'ok');
console.log('appUpdate ok');
