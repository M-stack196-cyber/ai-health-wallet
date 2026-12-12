import {Router,type RequestHandler} from 'express';
import type {AuthenticationConfig} from '../config/auth.js';
import {requirePatient,assertCurrentPatient,patientIdentity,requireJson,rejectQueryParameters,rejectRequestBody} from '../auth/middleware.js';
import {createTokenService} from '../auth/tokens.js';
import {createSecurityRepository,rateHash} from '../auth/security-repository.js';
import {getSecurityPolicy} from '../auth/security-policy.js';
import {ApiError} from '../http/errors.js';
import {documentId} from '../documents/validation.js';
import {createDocumentRepository} from '../documents/repository.js';
import {notFound} from '../documents/service.js';
import {SummaryJobError} from '../summaries/jobs.js';
import type {RagDatabase} from './repository.js';
import {type RagClient,ragUnavailable,modelOf} from './client.js';
import {createRagRepository} from './repository.js';
import {createIndexStatusRepository} from './index-status.js';
import {createRagService} from './service.js';
export interface RagOptions {client?:RagClient;}
export function createRagRoutes(db:RagDatabase,auth:AuthenticationConfig,options:RagOptions={}){
 const r=Router();r.use((_req,res,next)=>{res.set('Cache-Control','no-store');next();});
 const patient=requirePatient(createTokenService(auth),db),security=createSecurityRepository(db,getSecurityPolicy());
 // Stored by hash in the database, so the limit survives restarts and is shared by every API instance.
 const limit:RequestHandler=async(req,_res,next)=>{
  if(!await security.rate(rateHash(auth.jwtKey,'rag:patient',patientIdentity(req)),30,60))throw new ApiError(429,'RATE_LIMITED','Too many record questions. Try again later.');next();
 };
 const input=()=>new ApiError(400,'INVALID_RAG_INPUT','Invalid record question request.');
 const wrap=(fn:(req:any,signal:AbortSignal)=>Promise<unknown>)=>async(req:any,res:any)=>{
  if(!options.client)throw ragUnavailable();const controller=new AbortController(),end=setTimeout(()=>controller.abort(),30000),closed=()=>{if(!res.writableFinished)controller.abort();};res.once('close',closed);
  try{res.json({success:true,result:await fn(req,controller.signal)});}catch(e){if(e instanceof ApiError)throw e;if(e instanceof SummaryJobError&&e.code==='SOURCE_INELIGIBLE')throw new ApiError(409,'RAG_SOURCE_NOT_READY','A current completed extraction is required.');throw ragUnavailable();}finally{clearTimeout(end);res.off('close',closed);}
 };
 const service=(req:any)=>createRagService(db,patientIdentity(req),options.client!,()=>assertCurrentPatient(req,db));
 r.post('/documents/:id/rag-index',patient,rejectQueryParameters,requireJson,limit,wrap(async(req,signal)=>{
  if(!req.body||Array.isArray(req.body)||typeof req.body!=='object'||Object.keys(req.body).length)throw input();const id=documentId(req.params.id);
  if(!await createDocumentRepository(db).reference(id,patientIdentity(req)))throw notFound();return service(req).index(id,signal);
 }));
 // Phase 7 (FR-066, PROPOSED M08-023): state and time only. No error text, no counts of failures, no content. Owner only (patient token audience).
 r.get('/documents/:id/indexing-status',patient,rejectQueryParameters,rejectRequestBody,async(req,res)=>{
  if(!options.client)throw ragUnavailable();const id=documentId(req.params.id),pid=patientIdentity(req);
  if(!await createDocumentRepository(db).reference(id,pid))throw notFound();
  const model=modelOf(options.client),has=await createRagRepository(db,pid,undefined,model).hasCurrentEmbedding(id);
  const view=await createIndexStatusRepository(db).patientView(id,pid,has,model.key).catch(()=>({state:has?'indexed':'pending',indexed_at:null}));
  res.json({success:true,indexing:{state:view.state,indexed_at:view.indexed_at}});
 });
 r.post('/rag/queries',patient,rejectQueryParameters,requireJson,limit,wrap(async(req,signal)=>{
  const b=req.body;if(!b||typeof b!=='object'||Array.isArray(b)||Object.keys(b).some(k=>!['question','category'].includes(k))||typeof b.question!=='string'||!b.question.trim()||Buffer.byteLength(b.question)>1000||/[\u0000-\u001f\u007f\ud800-\udfff]/u.test(b.question)||b.category!==undefined&&!['lab_report','prescription','other_medical_document'].includes(b.category))throw input();
  return service(req).query(b.question,b.category,signal);
 }));
 r.get('/rag/queries/:id',patient,rejectQueryParameters,rejectRequestBody,limit,wrap(async req=>{const row=await service(req).get(documentId(req.params.id));if(!row)throw notFound();return row;}));
 return r;
}
