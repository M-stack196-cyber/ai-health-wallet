import {randomUUID} from 'node:crypto';
import type {PatientDatabase} from '../patients/repository.js';
import type {SecurityPolicy} from '../auth/security-policy.js';
import {transaction,createSecurityRepository} from '../auth/security-repository.js';
import type {SessionIdentity} from '../auth/security-repository.js';
import {ApiError} from '../http/errors.js';
import {categories,type Category} from '../documents/validation.js';
import {suggestCategory} from './classify.js';
// Phase 7 (PROPOSED FR-064). A suggestion is advice stored beside the document. Only the patient's explicit decision can change the category.
const COLUMNS='id,document_id,suggested_category,category_at_suggestion,evidence_quote,evidence_start,evidence_end,method,uncertainty,state,decided_category,created_at,decided_at';
const notFound=()=>new ApiError(404,'NOT_FOUND','Document not found.');
export type DecisionInput={decision:'accept'|'reject'}|{decision:'correct';category:Category};
export function createCategorizationRepository(db:PatientDatabase,policy:SecurityPolicy){
 async function lock(c:PatientDatabase,who:SessionIdentity){
  await c.query('SELECT id FROM public.patients WHERE id=$1 FOR UPDATE',[who.patientId]);
  if(!await createSecurityRepository(c,policy).authorize(who))throw new ApiError(401,'UNAUTHORIZED','A valid access token is required.');
 }
 return {
  async latest(who:SessionIdentity,documentId:string){
   const doc=(await db.query("SELECT id FROM public.medical_documents WHERE id=$1 AND patient_id=$2 AND access_state='active' AND deleted_at IS NULL",[documentId,who.patientId])).rows[0];if(!doc)throw notFound();
   return (await db.query(`SELECT ${COLUMNS} FROM public.document_category_suggestions WHERE document_id=$1 AND patient_id=$2 ORDER BY created_at DESC,id DESC LIMIT 1`,[documentId,who.patientId])).rows[0]??null;
  },
  /** Creates (or returns the open) suggestion. Never touches medical_documents.category. */
  async suggest(who:SessionIdentity,documentId:string){return transaction(db,async c=>{
   await lock(c,who);
   const doc=(await c.query<any>("SELECT category FROM public.medical_documents WHERE id=$1 AND patient_id=$2 AND access_state='active' AND deleted_at IS NULL FOR SHARE",[documentId,who.patientId])).rows[0];if(!doc)throw notFound();
   const open=(await c.query(`SELECT ${COLUMNS} FROM public.document_category_suggestions WHERE document_id=$1 AND patient_id=$2 AND state='pending'`,[documentId,who.patientId])).rows[0];
   if(open){
    if(open.category_at_suggestion===doc.category)return {suggestion:open,reason:null};
    await c.query("UPDATE public.document_category_suggestions SET state='superseded',decided_at=clock_timestamp() WHERE id=$1",[open.id]);   // the patient changed the category since
   }
   const text=(await c.query<any>("SELECT extracted_text FROM public.extracted_medical_text WHERE document_id=$1 AND patient_id=$2 AND processing_status='completed'",[documentId,who.patientId])).rows[0]?.extracted_text;
   if(typeof text!=='string')throw new ApiError(409,'CATEGORY_SOURCE_NOT_READY','Text extraction must finish before a category can be suggested.');
   const out=suggestCategory(text);
   if(!out.suggestion)return {suggestion:null,reason:out.reason};
   if(out.suggestion.category===doc.category)return {suggestion:null,reason:'matches_current_category'};
   const declined=(await c.query("SELECT 1 FROM public.document_category_suggestions WHERE document_id=$1 AND patient_id=$2 AND state='rejected' AND suggested_category=$3 AND category_at_suggestion=$4 LIMIT 1",[documentId,who.patientId,out.suggestion.category,doc.category])).rows.length>0;
   if(declined)return {suggestion:null,reason:'previously_declined'};
   const s=out.suggestion;
   const row=(await c.query(`INSERT INTO public.document_category_suggestions(id,document_id,patient_id,suggested_category,category_at_suggestion,evidence_quote,evidence_start,evidence_end,method,uncertainty) VALUES($1,$2,$3,$4,$5,$6,$7,$8,'rules-v1',$9) RETURNING ${COLUMNS}`,[randomUUID(),documentId,who.patientId,s.category,doc.category,s.quote,s.start,s.end,s.uncertainty])).rows[0];
   return {suggestion:row,reason:null};
  });},
  async decide(who:SessionIdentity,documentId:string,suggestionId:string,input:DecisionInput){return transaction(db,async c=>{
   await lock(c,who);
   const s=(await c.query<any>(`SELECT ${COLUMNS} FROM public.document_category_suggestions WHERE id=$1 AND document_id=$2 AND patient_id=$3 FOR UPDATE`,[suggestionId,documentId,who.patientId])).rows[0];if(!s)throw notFound();
   if(s.state!=='pending')throw new ApiError(409,'SUGGESTION_ALREADY_DECIDED','This suggestion has already been handled.');
   const doc=(await c.query<any>("SELECT category FROM public.medical_documents WHERE id=$1 AND patient_id=$2 AND access_state='active' AND deleted_at IS NULL FOR UPDATE",[documentId,who.patientId])).rows[0];if(!doc)throw notFound();
   // Never overwrite a category the patient changed after the suggestion was made.
   if(doc.category!==s.category_at_suggestion){await c.query("UPDATE public.document_category_suggestions SET state='superseded',decided_at=clock_timestamp() WHERE id=$1",[s.id]);throw new ApiError(409,'SUGGESTION_STALE','The category was changed after this suggestion. No change was made.');}
   let state:'accepted'|'corrected'|'rejected',decided:Category|null=null;
   if(input.decision==='reject')state='rejected';
   else if(input.decision==='accept'){state='accepted';decided=s.suggested_category;}
   else if(input.decision==='correct'){if(!categories.includes(input.category))throw new ApiError(400,'INVALID_CATEGORY_DECISION','Category is invalid.');state='corrected';decided=input.category;}
   else throw new ApiError(400,'INVALID_CATEGORY_DECISION','Decision is invalid.');
   if(decided)await c.query('UPDATE public.medical_documents SET category=$3 WHERE id=$1 AND patient_id=$2',[documentId,who.patientId,decided]);
   const row=(await c.query(`UPDATE public.document_category_suggestions SET state=$2,decided_category=$3,decided_at=clock_timestamp() WHERE id=$1 RETURNING ${COLUMNS}`,[s.id,state,decided])).rows[0];
   return {suggestion:row,category:decided??doc.category};
  });},
 };
}
