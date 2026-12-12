import {ApiError} from '../http/errors.js';
// Phase 7 (PROPOSED FR-056/FR-057): explicit allowlists, bounded text, no control characters. Patient-reported data only.
export const ALLERGY_CATEGORIES=['medication','food','environmental','other'] as const;
export const SEVERITIES=['mild','moderate','severe','unknown'] as const;
export const ALLERGY_STATUSES=['active','inactive','unknown'] as const;
export const RELATIVES=['mother','father','sister','brother','maternal_grandmother','maternal_grandfather','paternal_grandmother','paternal_grandfather','aunt','uncle','child','other'] as const;
const bad=(message='Request fields are invalid.')=>new ApiError(400,'INVALID_CLINICAL_INPUT',message);
function fields(value:unknown,allowed:readonly string[]){if(!value||typeof value!=='object'||Array.isArray(value)||Object.keys(value).some(k=>!allowed.includes(k)))throw bad();return value as Record<string,unknown>;}
function text(v:unknown,min:number,max:number,label:string,multiline=false){
 if(typeof v!=='string')throw bad(label+' must be text.');const t=v.trim();
 if(t.length<min||t.length>max||(multiline?/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f\ud800-\udfff]/u:/[\u0000-\u001f\u007f\ud800-\udfff]/u).test(t))throw bad(label+' is invalid.');return t;
}
const oneOf=<T extends string>(v:unknown,list:readonly T[],label:string):T=>{if(typeof v!=='string'||!(list as readonly string[]).includes(v))throw bad(label+' is invalid.');return v as T;};
function date(v:unknown){
 if(typeof v!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(v))throw bad('Onset date is invalid.');
 const d=new Date(v+'T00:00:00Z');if(Number.isNaN(d.getTime())||d.toISOString().slice(0,10)!==v||v<'1900-01-01'||d.getTime()>Date.now()+86400000)throw bad('Onset date is invalid.');return v;
}
type Spec={allowed:readonly string[];required:readonly string[];parse:Record<string,(v:unknown)=>unknown>;nullable:readonly string[]};
const allergy:Spec={allowed:['allergen','category','reaction','severity','status','onset_date','notes'],required:['allergen','category'],nullable:['reaction','onset_date','notes'],parse:{
 allergen:v=>text(v,1,120,'Allergen'),category:v=>oneOf(v,ALLERGY_CATEGORIES,'Category'),reaction:v=>text(v,1,200,'Reaction'),severity:v=>oneOf(v,SEVERITIES,'Severity'),
 status:v=>oneOf(v,ALLERGY_STATUSES,'Status'),onset_date:date,notes:v=>text(v,1,500,'Notes',true)}};
const family:Spec={allowed:['relative','condition','age_at_onset','notes'],required:['relative','condition'],nullable:['age_at_onset','notes'],parse:{
 relative:v=>oneOf(v,RELATIVES,'Relative'),condition:v=>text(v,1,120,'Condition'),
 age_at_onset:v=>{if(!Number.isInteger(v)||(v as number)<0||(v as number)>120)throw bad('Age at onset is invalid.');return v;},notes:v=>text(v,1,500,'Notes',true)}};
export const specs={allergies:allergy,family_history:family};
export type Kind=keyof typeof specs;
// create: every required field present; optional fields may be absent or null. update: at least one known field; null clears an optional field.
export function clinicalInput(kind:Kind,body:unknown,partial:boolean):Record<string,unknown>{
 const s=specs[kind],b=fields(body,s.allowed),out:Record<string,unknown>={};
 for(const k of s.required)if(!partial&&!Object.hasOwn(b,k))throw bad();
 for(const [k,v] of Object.entries(b)){
  if(v===null){if(!s.nullable.includes(k))throw bad();out[k]=null;continue;}
  out[k]=s.parse[k]!(v);
 }
 if(partial&&!Object.keys(out).length)throw bad();return out;
}
export function recordId(v:unknown):string{if(typeof v!=='string'||!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v))throw new ApiError(404,'NOT_FOUND','Record not found.');return v.toLowerCase();}
