import type {PatientDatabase} from '../patients/repository.js';
import {transaction} from '../auth/security-repository.js';
import type {DocumentStorage} from '../documents/storage.js';

/**
 * Real erasure under the OWNER-DECIDED DEMO policy (migration 0024). This is not legal, privacy or clinical approval:
 * CFG-12 and CFG-18 stay open. Nothing runs unless the database owner switched deletion_demo_policy.mode on.
 * Order for every item, inside one database transaction: lock and check (including legal hold), remove the file, erase the rows.
 * If the file removal fails the transaction rolls back and nothing is erased. If the commit fails after the file was removed,
 * the next run repeats the removal (a missing file is fine) and finishes the erase.
 */
export interface ErasureReport {enabled:boolean;accounts:number;documents:number;skipped:number;failed:number}
const DISABLED='55000';

export function createErasureService(db:PatientDatabase,storage:Pick<DocumentStorage,'remove'>){
 async function eraseDocument(patientId:string,documentId:string):Promise<boolean>{
  return transaction(db,async c=>{
   await c.query("SET LOCAL statement_timeout='60s'",[]);
   const claim=(await c.query<{s3_object_key:string}>('SELECT s3_object_key FROM public.claim_document_erasure($1,$2)',[documentId,patientId])).rows[0];
   if(!claim)return false;
   await storage.remove(claim.s3_object_key);
   return (await c.query<{ok:boolean}>('SELECT public.erase_claimed_document($1,$2) AS ok',[documentId,patientId])).rows[0].ok;
  });
 }
 async function eraseAccount(patientId:string):Promise<boolean>{
  return transaction(db,async c=>{
   await c.query("SET LOCAL statement_timeout='60s'",[]);
   const claim=(await c.query<{s3_object_key:string}>('SELECT s3_object_key FROM public.claim_account_erasure($1)',[patientId])).rows;
   // An account with no files is still erased; the function re-checks eligibility.
   for(const file of claim)await storage.remove(file.s3_object_key);
   return (await c.query<{ok:boolean}>('SELECT public.erase_claimed_account($1) AS ok',[patientId])).rows[0].ok;
  });
 }
 return {
  /** Erases everything that is due. Reports counts only, never record content. */
  async runOnce(limit=10):Promise<ErasureReport>{
   const report:ErasureReport={enabled:true,accounts:0,documents:0,skipped:0,failed:0};
   let work:{kind:string;patient_id:string;document_id:string|null}[];
   try{work=(await db.query<{kind:string;patient_id:string;document_id:string|null}>('SELECT kind,patient_id,document_id FROM public.list_erasure_candidates($1)',[limit])).rows;}
   catch(error){if(error&&typeof error==='object'&&'code' in error&&error.code===DISABLED)return {...report,enabled:false};throw error;}
   for(const item of work){
    try{
     const done=item.kind==='account'?await eraseAccount(item.patient_id):await eraseDocument(item.patient_id,item.document_id!);
     if(!done)report.skipped++;else if(item.kind==='account')report.accounts++;else report.documents++;
    }catch{report.failed++;}
   }
   return report;
  },
 };
}
