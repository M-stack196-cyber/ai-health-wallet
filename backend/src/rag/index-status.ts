import type {RagDatabase} from './repository.js';
import {ApiError} from '../http/errors.js';
// Phase 7 persisted indexing ledger (migration 0030). Time comes from the database clock, so a restart or a second worker sees the same schedule.
// Backoff: 30 s doubling, at most 1 hour, for the first 4 failures; the 5th failure marks the document 'failed' and it is tried again every 6 hours.
export type IndexErrorCode='PROVIDER_UNAVAILABLE'|'SOURCE_INVALID'|'TIMEOUT'|'OTHER';
export const LEASE_SECONDS=300,MAX_FAST_ATTEMPTS=5;
export function classifyIndexError(e:unknown):IndexErrorCode{
 if(e instanceof Error&&(e.name==='AbortError'||e.name==='TimeoutError'))return 'TIMEOUT';
 if(e instanceof ApiError)return e.status===503?'PROVIDER_UNAVAILABLE':'SOURCE_INVALID';
 return 'OTHER';
}
export function createIndexStatusRepository(db:RagDatabase){
 return {
  /** Takes the document for this worker, or returns false (someone else holds a live lease, or it is waiting out a backoff). */
  async claim(documentId:string,patientId:string,model:{key:string;dimensions:number}):Promise<boolean>{
   const r=await db.query(`INSERT INTO document_index_status(document_id,patient_id,model_key,dimensions,state,lease_expires_at)
    VALUES($1,$2,$3,$4,'processing',clock_timestamp()+$5*interval '1 second')
    ON CONFLICT (document_id,model_key) DO UPDATE SET state='processing',lease_expires_at=clock_timestamp()+$5*interval '1 second',updated_at=clock_timestamp()
     WHERE (document_index_status.state<>'processing' AND COALESCE(document_index_status.next_attempt_at,'-infinity'::timestamptz)<=clock_timestamp())
        OR (document_index_status.state='processing' AND document_index_status.lease_expires_at<=clock_timestamp())
    RETURNING document_id`,[documentId,patientId,model.key,model.dimensions,LEASE_SECONDS]);
   return r.rows.length===1;
  },
  async markIndexed(documentId:string,modelKey:string){
   await db.query(`UPDATE document_index_status SET state='indexed',attempts=0,last_error_code=NULL,next_attempt_at=NULL,lease_expires_at=NULL,indexed_at=clock_timestamp(),updated_at=clock_timestamp()
    WHERE document_id=$1 AND model_key=$2 AND state='processing'`,[documentId,modelKey]);
  },
  async markFailure(documentId:string,modelKey:string,code:IndexErrorCode){
   await db.query(`UPDATE document_index_status SET attempts=attempts+1,last_error_code=$3,lease_expires_at=NULL,updated_at=clock_timestamp(),
     state=CASE WHEN attempts+1>=$4 THEN 'failed' ELSE 'retry_scheduled' END,
     next_attempt_at=clock_timestamp()+CASE WHEN attempts+1>=$4 THEN interval '6 hours' ELSE least(30*power(2,attempts),3600)*interval '1 second' END
    WHERE document_id=$1 AND model_key=$2 AND state='processing'`,[documentId,modelKey,code,MAX_FAST_ATTEMPTS]);
  },
  /** Patient view: state and time only. 'indexed' is reported only when a current embedding exists; a ledger 'indexed' without one is 'stale'. */
  async patientView(documentId:string,patientId:string,hasCurrentEmbedding:boolean,modelKey:string){
   const row=(await db.query("SELECT state,indexed_at FROM document_index_status WHERE document_id=$1 AND patient_id=$2 AND model_key=$3",[documentId,patientId,modelKey])).rows[0] as {state:string;indexed_at:Date|null}|undefined;
   if(hasCurrentEmbedding)return {state:'indexed',indexed_at:row?.indexed_at??null};
   if(!row||row.state==='pending')return {state:'pending',indexed_at:null};
   if(row.state==='indexed')return {state:'stale',indexed_at:row.indexed_at};
   return {state:row.state==='processing'?'processing':row.state==='failed'?'failed':row.state==='retry_scheduled'?'retry_scheduled':row.state,indexed_at:row.indexed_at};
  }
 };
}
