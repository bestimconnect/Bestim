// Run: node --experimental-strip-types src/lib/numberInput.check.ts
// "12,5" or "١٢٫٥" used to become 125 (ten times too much money or fuel); "1,000" used to save 1 (BUG-009).
import assert from 'node:assert/strict';

import { clean, num } from './numberInput.ts';

assert.equal(clean('12.5', true), '12.5');
assert.equal(clean('12,5', true), '12,5'); // kept as typed; num() decides
assert.equal(clean('١٢٫٥', true), '12.5');
assert.equal(clean('1.2.3', true), '1.23');
assert.equal(clean('٤٥٠', true), '450');
assert.equal(clean('١٢٬٥٠٠', true), '12500');
assert.equal(clean('125,000', false), '125000');
assert.equal(clean('١٢٥٠٠٠', false), '125000');
assert.equal(clean('abc', true), '');
assert.equal(clean('1234567890123456789', true).length, 15);

// BUG-009: typed key by key, "1,000" passes through "1,00" and must still save 1000.
for (const s of ['1', '1,', '1,0', '1,00', '1,000']) assert.equal(clean(s, true), s);
assert.equal(num('1,000'), 1000);
assert.equal(num('1,000,000'), 1000000);
assert.equal(num('1,000.5'), 1000.5);
assert.equal(num('١٬٠٠٠'), 1000);
assert.equal(num('١،٠٠٠'), 1000);
assert.equal(num('١٢،٥'), 12.5);
assert.equal(num('12,5'), 12.5);
assert.equal(num('12,50'), 12.5);
assert.equal(num('1,2345'), 1.2345);
assert.equal(num('١٢٫٥'), 12.5);
assert.equal(num('450'), 450);
assert.equal(num(''), 0);
assert.equal(num('.'), 0);
assert.equal(num('abc'), 0);

console.log('numberInput ok');
