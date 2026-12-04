// Run: node --experimental-strip-types src/lib/voiceGround.check.ts
// BUG-008: the server refuses AI answers that the phone's own recognizer never heard.
import assert from 'node:assert/strict';

import { grounded, nearEmpty } from '../../supabase/functions/process-voice-log/understand.ts';

// The QA case: silence, the phone heard a breath, the model wrote a whole sentence about the other car.
assert.equal(grounded('أنا ركبت سنسور ركنة في السبورتاج ب 1500 جنيه النهارده', 'اممم'), false);
// Real speech: spelling, hamza and digits differ between the two, still the same words.
assert.equal(grounded('غيّرت زيت الموتور والفلتر النهارده عند 88,500 كيلو', 'غيرت زيت الموتور والفلتر النهاردة عند ٨٨٥٠٠ كيلو'), true);
assert.equal(grounded('Changed the oil for 900 pounds', 'changed oil 900'), true);
assert.equal(grounded('', 'غيرت الزيت'), false);
assert.equal(nearEmpty(''), true);
assert.equal(nearEmpty(' اه. '), true);
assert.equal(nearEmpty('زيت'), false);
console.log('voiceGround ok');
