import {ApiError} from '../http/errors.js';

/** Reporting interval chosen by the patient. Developer defaults, not an approved clinical or privacy requirement. */
export const intervalUnits=['seconds','minutes','hours','days'] as const;
export type IntervalUnit=(typeof intervalUnits)[number];
const factor:Record<IntervalUnit,number>={seconds:1,minutes:60,hours:3600,days:86400};
export const defaultInterval={value:24,unit:'hours' as IntervalUnit,seconds:86400};
export interface DigestPolicy {minSeconds:number;maxSeconds:number;testing:boolean;testingMinSeconds:number;}
/** The smallest interval allowed right now: the safe minimum, or the lower testing minimum when the database owner switched it on. */
export const effectiveMinimum=(p:DigestPolicy)=>p.testing?Math.min(p.testingMinSeconds,p.minSeconds):p.minSeconds;
const invalid=()=>new ApiError(400,'INVALID_INPUT','Request fields are missing, invalid or not permitted.');

export function validateInterval(value:unknown,unit:unknown,policy:DigestPolicy):{value:number;unit:IntervalUnit;seconds:number}{
 if(typeof value!=='number'||!Number.isSafeInteger(value)||value<1||typeof unit!=='string'||!(intervalUnits as readonly string[]).includes(unit))throw invalid();
 const u=unit as IntervalUnit,seconds=value*factor[u];
 if(!Number.isSafeInteger(seconds)||seconds>31536000)throw invalid();
 if(seconds<effectiveMinimum(policy)||seconds>policy.maxSeconds)
  throw new ApiError(400,'INTERVAL_OUT_OF_RANGE','The reporting interval is outside the allowed range ('+effectiveMinimum(policy)+' to '+policy.maxSeconds+' seconds).');
 return {value,unit:u,seconds};
}
/** A real IANA zone name, or nothing. The zone only changes how times are shown; schedules always run on UTC timestamps. */
export function validateTimezone(value:unknown):string{
 if(typeof value!=='string'||value.length<1||value.length>64||!/^[A-Za-z0-9_+/-]+$/.test(value))throw invalid();
 try{new Intl.DateTimeFormat('en-US',{timeZone:value});}catch{throw invalid();}
 return value;
}
/**
 * The next scheduled run keeps to the original grid (previous run plus a whole number of intervals), so a slow or restarted worker
 * does not drift, and missed runs are skipped rather than replayed all at once.
 */
export function nextGridRun(previous:Date,now:Date,intervalSeconds:number):Date{
 const step=intervalSeconds*1000,behind=now.getTime()-previous.getTime();
 const steps=behind<0?0:Math.floor(behind/step)+1;
 return new Date(previous.getTime()+steps*step);
}
