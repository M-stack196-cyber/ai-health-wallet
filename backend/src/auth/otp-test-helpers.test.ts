import {test} from 'node:test';
import assert from 'node:assert/strict';
import {leaksCode,otpFromEnvelope,wrongOtp} from './otp-test-helpers.js';
// Standalone: no database, no network. Run with: node --import tsx --test src/auth/otp-test-helpers.test.ts

test('H-01 wrongOtp gives a different valid-format six-digit string and keeps leading zeroes',()=>{
 for(const otp of ['000000','012345','123456','999999','100000']){assert.match(wrongOtp(otp),/^[0-9]{6}$/);assert.notEqual(wrongOtp(otp),otp);}
 assert.equal(wrongOtp('012345'),'112345');assert.equal(wrongOtp('912345'),'012345');
});
test('H-02 leaksCode catches genuine leaks',()=>{
 assert.equal(leaksCode('code 482913 sent','482913'),true,'normal leak');
 assert.equal(leaksCode('code=012345.','012345'),true,'leading zero');
 assert.equal(leaksCode('{"otp":"482913","to":"a@example.invalid"}','482913'),true,'inside JSON');
 assert.equal(leaksCode('OTP=12.482913','482913'),true,'preceded by two digits and a period');
 assert.equal(leaksCode('x 2026-01-01T00:00:01.482913Z otp=482913','482913'),true,'a real leak on the same line as a timestamp');
 assert.equal(leaksCode('x 482913 y 482913','482913'),true,'multiple occurrences');
 assert.equal(leaksCode('2026-01-01T00:00:01.482913Z first 482913 then 482913','482913'),true,'timestamp plus repeated leaks');
 assert.equal(leaksCode('2026-01-01T00:00:01.482913Z482913','482913'),true,'a code glued to a timestamp');
 assert.equal(leaksCode('00:00:01.482913','482913'),true,'a time without a date is not a complete timestamp');
 assert.equal(leaksCode('2026-13-45T25:61:61.482913Z','482913'),true,'an impossible timestamp is not ignored');
 assert.equal(leaksCode('ts=2026-01-01T00:00:01.482913','482913'),true,'a timestamp without a zone is not ignored');
});
test('H-03 leaksCode ignores only complete valid timestamps and longer digit runs',()=>{
 assert.equal(leaksCode('x 2026-01-01T00:00:01.482913Z y','482913'),false,'incidental fractional seconds');
 assert.equal(leaksCode('2026-01-01T00:00:01.482913+05:00 a 2026-01-02T10:00:00.482913Z','482913'),false,'two timestamps with an offset');
 assert.equal(leaksCode('id 1482913','482913'),false,'a longer number');
 assert.equal(leaksCode('id 4829130','482913'),false,'a longer number');
 assert.equal(leaksCode('nothing here','482913'),false);
 assert.throws(()=>leaksCode('x','12345'),/six-digit/);assert.throws(()=>leaksCode('x','1234567'));
});
const id='0a1b2c3d-1111-4222-8333-444455556666';
test('H-04 otpFromEnvelope returns exactly six digits and keeps leading zeroes',()=>{
 assert.equal(otpFromEnvelope(id+'.482913',id),'482913');
 assert.equal(otpFromEnvelope(id+'.000123',id),'000123');
 assert.equal(typeof otpFromEnvelope(id+'.000000',id),'string');
 assert.equal(otpFromEnvelope(id+'.482913',id.toUpperCase()),'482913','the expected id is compared case-insensitively');
});
test('H-05 otpFromEnvelope fails explicitly on malformed envelopes and on another challenge',()=>{
 for(const bad of [undefined,'',id,id+'.',id+'.12345',id+'.1234567',id+'.48291a',id+'.'+'a'.repeat(64),'482913','x.482913',id+'.482913.1',' '+id+'.482913',id+'.482913\n',id.toUpperCase()+'.482913'])assert.throws(()=>otpFromEnvelope(bad as string|undefined,id),String(bad));
 assert.throws(()=>otpFromEnvelope('ffffffff-1111-4222-8333-444455556666.482913',id),/different challenge/);
});
