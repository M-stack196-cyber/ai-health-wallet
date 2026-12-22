// Test helpers for the six-digit email OTP. Used by phase6.test.ts (C2-04, P6-*) and phase9.test.ts. Pure functions, no database.

/** A valid-format six-digit code that differs from `otp`. Works on strings so leading zeroes survive. */
export const wrongOtp=(otp:string)=>(otp[0]==='0'?'1':'0')+otp.slice(1);

/** A COMPLETE ISO-8601 timestamp with fractional seconds and a zone, e.g. 2026-01-01T00:00:01.482913Z. Month, day, hour, minute and second are range-checked. */
const TIMESTAMP=/[0-9]{4}-(?:0[1-9]|1[0-2])-(?:0[1-9]|[12][0-9]|3[01])T(?:[01][0-9]|2[0-3]):[0-5][0-9]:[0-5][0-9]\.[0-9]{1,9}(?:Z|[+-](?:[01][0-9]|2[0-3]):[0-5][0-9])/g;

/**
 * True when `code` appears in `text` as its own run of digits, i.e. it may have leaked.
 * The only text that is ignored is a complete, valid ISO-8601 timestamp (its fractional seconds can equal a code by chance).
 * Everything else counts, including "12.482913", JSON values, a code on the same line as a timestamp, and repeated codes.
 */
export function leaksCode(text:string,code:string):boolean{
 if(!/^[0-9]{6}$/.test(code))throw Error('A six-digit code is required.');
 return new RegExp('(?<![0-9])'+code+'(?![0-9])').test(text.replace(TIMESTAMP,' '));
}

/**
 * Reads the six-digit code from an email envelope "<challenge-id>.<six digits>" (what the mailer queue receives since migration 0035).
 * Fails explicitly on anything else, including a different challenge id, and keeps leading zeroes (always a string).
 */
export function otpFromEnvelope(envelope:string|undefined,expectedChallengeId:string):string{
 if(typeof envelope!=='string')throw Error('No email envelope was captured.');
 const match=/^([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\.([0-9]{6})$/.exec(envelope);
 if(!match)throw Error('The email envelope is not "<challenge-id>.<six digits>".');
 if(match[1]!==expectedChallengeId.toLowerCase())throw Error('The email envelope belongs to a different challenge.');
 return match[2]!;
}
