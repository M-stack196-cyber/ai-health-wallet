import type {RagDatabase} from './repository.js';
import {createRagRepository} from './repository.js';
import {createRagService} from './service.js';
import {modelOf,ragUnavailable,type RagClient} from './client.js';
import {createIndexStatusRepository,classifyIndexError} from './index-status.js';

// Automatic indexing (Phase 5 / Task 4). Runs from the production worker, never in a patient request.
// It only calls the existing, already-tested index path (createRagService.index): same authorization, same exact-byte chunk checks,
// same replace-in-place storage (no duplicate vectors), same embedding model key and dimensions as the running AI service.
// No new table: "indexed" means a current embedding exists for the document under the configured model (UNINDEXED_SQL).
// Failed documents back off in memory (30 s, doubling, at most 1 hour) so a broken document or a down AI service is not hammered.
// persistStatus (Phase 7, needs migration 0030): backoff, lease and state live in the database, so a restart forgets nothing and two workers never index the same document.
export interface IndexerOptions {maxPatients?:number;maxDocuments?:number;now?:()=>number;persistStatus?:boolean;}
export interface IndexerReport {patients:number;indexed:number;failed:number;backed_off:number;}
const BASE_MS=30_000,CAP_MS=3_600_000;
export function createRagIndexer(db:RagDatabase,client:RagClient,options:IndexerOptions={}){
 const maxPatients=options.maxPatients??10,maxDocuments=options.maxDocuments??3,now=options.now??Date.now;
 const failures=new Map<string,{attempts:number;nextAt:number}>(),ledger=options.persistStatus?createIndexStatusRepository(db):undefined;
 let cursor='00000000-0000-0000-0000-000000000000';
 // Only a current, active owner may have documents indexed.
 const authorizeFor=(patient:string)=>async()=>{
  const r=await db.query("SELECT 1 FROM patients WHERE id=$1 AND account_status='active'",[patient]);if(!r.rows.length)throw ragUnavailable();
 };
 async function candidates():Promise<string[]>{
  const sql="SELECT DISTINCT patient_id FROM extracted_medical_text WHERE processing_status='completed' AND patient_id>$1::uuid ORDER BY patient_id LIMIT $2";
  let rows=(await db.query(sql,[cursor,maxPatients])).rows as {patient_id:string}[];
  if(!rows.length&&cursor!=='00000000-0000-0000-0000-000000000000'){cursor='00000000-0000-0000-0000-000000000000';rows=(await db.query(sql,[cursor,maxPatients])).rows as {patient_id:string}[];}
  if(rows.length)cursor=rows[rows.length-1]!.patient_id;
  return rows.map(r=>r.patient_id);
 }
 return {
  /** One bounded pass. Returns counts only (no patient data). */
  async runOnce(signal?:AbortSignal):Promise<IndexerReport>{
   const report:IndexerReport={patients:0,indexed:0,failed:0,backed_off:0};let budget=maxDocuments;
   for(const patient of await candidates()){
    if(budget<=0||signal?.aborted)break;report.patients++;
    const service=createRagService(db,patient,client,authorizeFor(patient));
    let pending:string[];
    try{pending=await createRagRepository(db,patient,undefined,modelOf(client)).unindexedDocumentIds();}catch{report.failed++;continue;}
    for(const id of pending){
     if(budget<=0||signal?.aborted)break;
     const f=failures.get(id),model=modelOf(client);
     if(ledger){
      // Persisted path: the database decides whether this document may be tried now (backoff and lease).
      let claimed=false;try{claimed=await ledger.claim(id,patient,model);}catch{report.failed++;continue;}
      if(!claimed){report.backed_off++;continue;}
      budget--;
      try{await service.index(id,signal);await ledger.markIndexed(id,model.key);report.indexed++;}
      catch(e){try{await ledger.markFailure(id,model.key,classifyIndexError(e));}catch{/* the lease expires on its own */}report.failed++;}
      continue;
     }
     if(f&&f.nextAt>now()){report.backed_off++;continue;}
     budget--;
     try{await service.index(id,signal);failures.delete(id);report.indexed++;}
     catch{const attempts=(f?.attempts??0)+1;failures.set(id,{attempts,nextAt:now()+Math.min(BASE_MS*2**(attempts-1),CAP_MS)});report.failed++;}
    }
   }
   return report;
  },
  /** For tests and health output only. */
  backoffCount:()=>failures.size
 };
}
