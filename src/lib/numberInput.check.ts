// Run: node --experimental-strip-types src/lib/numberInput.check.ts
// "12,5" or "١٢٫٥" used to become 125 (ten times too much money or fuel); "1,000" used to save 1 (BUG-009).
import assert from 'node:assert/strict';

import { clean, num, shown } from './numberInput.ts';

assert.equal(clean('12.5', 'money'), '12.5');
assert.equal(clean('12,5', 'money'), '12,5'); // kept as typed; num() decides
assert.equal(clean('١٢٫٥', 'money'), '12.5');
assert.equal(clean('1.2.3', 'money'), '1.23');
assert.equal(clean('٤٥٠', 'money'), '450');
assert.equal(clean('١٢٬٥٠٠', 'money'), '12500');
assert.equal(clean('125,000'), '125000');
assert.equal(clean('١٢٥٠٠٠'), '125000');
assert.equal(clean('abc', 'money'), '');
assert.equal(clean('1234567890123456789', 'money'), ''); // past the cap: the key is ignored

// BUG-009: typed key by key, "1,000" passes through "1,00" and must still save 1000.
let typed = '';
for (const s of ['1', '1,', '1,0', '1,00', '1,000']) assert.equal((typed = clean(s, 'money', typed)), s);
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

// Grouped while typing (#55, #76): the field shows "87,450", the value stays "87450".
assert.equal(shown('87450'), '87,450');
assert.equal(shown('1234567.5'), '1,234,567.5');
assert.equal(shown('12,5'), '12,5'); // the owner's own comma shows as typed
assert.equal(shown(''), '');
// Typing key by key through the grouped display keeps a clean value.
let v = '';
for (const k of '87450') v = clean(shown(v) + k, 'reading', v);
assert.equal(v, '87450');
v = '';
for (const k of '1234.5') v = clean(shown(v) + k, 'money', v);
assert.equal(v, '1234.5');
assert.equal(clean('1,2345', 'money', '1234'), '12345'); // the display's comma is dropped, not read as a decimal comma
assert.equal(clean('1,234,', 'money', '1234'), '1234,'); // a comma typed after a grouped value is the owner's
assert.equal(num('1234,5'), 1234.5);
assert.equal(clean('1,23', 'money', '1234'), '123'); // backspace through a grouped value
// Caps (C#10, C#11, C#17): readings 7 digits, money numeric(10,2), litres numeric(7,2). The extra key is ignored.
assert.equal(clean('99999999', 'reading', '9999999'), '9999999');
assert.equal(clean('12345678'), ''); // 8 digits pasted at once: refused
assert.equal(clean('99,999,9999', 'money', '99999999'), '99999999');
assert.equal(clean('99999999.99', 'money', '99999999.9'), '99999999.99');
assert.equal(clean('950950900', 'money', '95095090'), '95095090');
assert.equal(clean('100000', 'liters', '10000'), '10000');

console.log('numberInput ok');
