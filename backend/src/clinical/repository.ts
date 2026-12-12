import {randomUUID} from 'node:crypto';
import type {PatientDatabase} from '../patients/repository.js';
import type {SecurityPolicy} from '../auth/security-policy.js';
import {transaction,createSecurityRepository} from '../auth/security-repository.js';
import type {SessionIdentity} from '../auth/security-repository.js';
import {ApiError} from '../http/errors.js';
import {specs,type Kind} from './validation.js';
// Phase 7 (PROPOSED FR-056 to FR-058). Every query is also filtered by patient id, and row-level security (migration 0028) repeats that check in the database.
const TABLE:Record<Kind,string>={allergies:'public.patient_allergies',family_history:'public.patient_family_history'};
const EVENT:Record<Kind,'allergy'|'family_history'>={allergies:'allergy',family_history:'family_history'};
const COLUMNS:Record<Kind,string>={
 allergies:'id,allergen,category,reaction,severity,status,onset_date::text AS onset_date,notes,source,created_at,updated_at',
 family_history:'id,relative,condition,age_at_onset,notes,source,created_at,updated_at'};
const notFound=()=>new ApiError(404,'NOT_FOUND','Record not found.');
function mapError(e:any):never{
 if(e?.code==='23505')throw new ApiError(409,'CLINICAL_DUPLICATE','This entry already exists.');
 if(e?.code==='23514'&&String(e.message).includes('CLINICAL_PROFILE_LIMIT'))throw new ApiError(409,'CLINICAL_LIMIT','The limit of 100 entries has been reached.');
 throw e;
}
export function createClinicalRepository(db:PatientDatabase,policy:SecurityPolicy){
 async function scoped<T>(who:SessionIdentity,write:boolean,work:(c:PatientDatabase)=>Promise<T>){
  return transaction(db,async c=>{
   await c.query("SELECT set_config('app.clinical_patient_id',$1,true)",[who.patientId]);
   if(write){await c.query('SELECT id FROM public.patients WHERE id=$1 FOR UPDATE',[who.patientId]);if(!await createSecurityRepository(c,policy).authorize(who))throw new ApiError(401,'UNAUTHORIZED','A valid access token is required.');}
   return work(c);
  });
 }
 const audit=(c:PatientDatabase,who:SessionIdentity,kind:Kind,id:string,action:'created'|'updated'|'deleted')=>c.query('INSERT INTO public.patient_clinical_events(patient_id,kind,record_id,action) VALUES($1,$2,$3,$4)',[who.patientId,EVENT[kind],id,action]);
 return {
  async list(who:SessionIdentity,kind:Kind){return scoped(who,false,async c=>(await c.query(`SELECT ${COLUMNS[kind]} FROM ${TABLE[kind]} WHERE patient_id=$1 ORDER BY created_at,id`,[who.patientId])).rows);},
  async create(who:SessionIdentity,kind:Kind,input:Record<string,unknown>){
   const keys=Object.keys(input);
   try{return await scoped(who,true,async c=>{const id=randomUUID();
    const row=(await c.query(`INSERT INTO ${TABLE[kind]}(id,patient_id${keys.map(k=>','+k).join('')}) VALUES($1,$2${keys.map((_,i)=>',$'+(i+3)).join('')}) RETURNING ${COLUMNS[kind]}`,[id,who.patientId,...keys.map(k=>input[k])])).rows[0];
    await audit(c,who,kind,id,'created');return row;});}catch(e){return mapError(e);}
  },
  async update(who:SessionIdentity,kind:Kind,id:string,input:Record<string,unknown>){
   // Column names come only from the per-kind allowlist in validation.ts, never from request keys directly.
   const keys=Object.keys(input).filter(k=>specs[kind].allowed.includes(k));
   try{return await scoped(who,true,async c=>{
    const row=(await c.query(`UPDATE ${TABLE[kind]} SET ${keys.map((k,i)=>k+'=$'+(i+3)).join(',')} WHERE id=$1 AND patient_id=$2 RETURNING ${COLUMNS[kind]}`,[id,who.patientId,...keys.map(k=>input[k])])).rows[0];
    if(!row)throw notFound();await audit(c,who,kind,id,'updated');return row;});}catch(e){return mapError(e);}
  },
  async remove(who:SessionIdentity,kind:Kind,id:string){
   return scoped(who,true,async c=>{const r=await c.query(`DELETE FROM ${TABLE[kind]} WHERE id=$1 AND patient_id=$2`,[id,who.patientId]);
    if(!(r as any).rowCount)throw notFound();await audit(c,who,kind,id,'deleted');return true;});
  },
 };
}
