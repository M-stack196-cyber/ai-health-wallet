import {Router,type Request} from 'express';
import type {PatientDatabase} from '../patients/repository.js';
import type {AuthenticationConfig} from '../config/auth.js';
import {getSecurityPolicy} from '../auth/security-policy.js';
import {createTokenService} from '../auth/tokens.js';
import {requirePatient,patientIdentity,requireJson,rejectQueryParameters,rejectRequestBody} from '../auth/middleware.js';
import {documentId,categories} from '../documents/validation.js';
import {ApiError} from '../http/errors.js';
import {createCategorizationRepository,type DecisionInput} from './repository.js';
// Phase 7 (PROPOSED FR-064): patient-only. A failure here never blocks upload or manual categorization (those routes are unchanged).
const bad=()=>new ApiError(400,'INVALID_CATEGORY_DECISION','Decision is invalid.');
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export function createCategorizationRoutes(db:PatientDatabase,auth:AuthenticationConfig){
 const router=Router(),repo=createCategorizationRepository(db,getSecurityPolicy());
 const who=(req:Request)=>({patientId:patientIdentity(req),sessionId:req.auth!.sessionId!});
 const pub=(s:any)=>s&&{id:s.id,suggested_category:s.suggested_category,category_when_suggested:s.category_at_suggestion,uncertainty:s.uncertainty,state:s.state,decided_category:s.decided_category,
  evidence:{quote:s.evidence_quote,start:s.evidence_start,end:s.evidence_end},method:s.method,created_at:s.created_at,decided_at:s.decided_at,note:'Suggestion only. Your category stays as you set it until you accept or correct it.'};
 router.use('/documents/:id/category-suggestion',(_req,res,next)=>{res.set('Cache-Control','no-store');next();},requirePatient(createTokenService(auth),db),rejectQueryParameters);
 router.get('/documents/:id/category-suggestion',rejectRequestBody,async(req,res)=>res.json({success:true,suggestion:pub(await repo.latest(who(req),documentId(req.params.id)))}));
 router.post('/documents/:id/category-suggestion',requireJson,async(req,res)=>{
  if(!req.body||typeof req.body!=='object'||Array.isArray(req.body)||Object.keys(req.body).length)throw bad();
  const r=await repo.suggest(who(req),documentId(req.params.id));res.json({success:true,suggestion:pub(r.suggestion),reason:r.reason});
 });
 router.post('/documents/:id/category-suggestion/decision',requireJson,async(req,res)=>{
  const b=req.body;if(!b||typeof b!=='object'||Array.isArray(b)||Object.keys(b).some(k=>!['suggestion_id','decision','category'].includes(k))||typeof b.suggestion_id!=='string'||!uuid.test(b.suggestion_id))throw bad();
  let input:DecisionInput;
  if(b.decision==='accept'||b.decision==='reject'){if(b.category!==undefined)throw bad();input={decision:b.decision};}
  else if(b.decision==='correct'&&typeof b.category==='string'&&(categories as readonly string[]).includes(b.category))input={decision:'correct',category:b.category as any};
  else throw bad();
  const r=await repo.decide(who(req),documentId(req.params.id),b.suggestion_id.toLowerCase(),input);res.json({success:true,suggestion:pub(r.suggestion),category:r.category});
 });
 return router;
}
