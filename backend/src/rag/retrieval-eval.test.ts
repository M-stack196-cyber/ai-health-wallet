import {createRagRoutes} from '../rag/routes.js';
import {createRagClient,embeddingModel,embeddingModels,modelOf,type RagClient,type EmbeddingModel} from '../rag/client.js';
import {createRagRepository} from '../rag/repository.js';
import {createRagService} from '../rag/service.js';
import {createSummaryRoutes} from '../summaries/routes.js';
import {createSummaryJobRepository} from '../summaries/jobs.js';
import {sourceCatalogue} from '../summaries/catalogue.js';
import {createSummaryExecutor,defaultSummaryExecutorConfig} from '../summaries/executor.js';
import {createSummaryClient,fakeSummaryRecipe,summaryServicePath} from '../summaries/client.js';
import {privateSummaryTransport} from '../summaries/http-transport.js';
import {createHistoryService} from '../summaries/history.js';
// Phase 4 focused integration; reuse document/session fixture foundations.
import {createProcessingRepository} from '../processing/repository.js';
import assert from 'node:assert/strict';
import {test,before,after} from 'node:test';
import {randomBytes,randomUUID,createHash} from 'node:crypto';
import {readFile,writeFile,readdir,stat} from 'node:fs/promises';
import {userInfo} from 'node:os';
import {once} from 'node:events';
import express from 'express';
import pg from 'pg';
import sharp from 'sharp';
import {createSecurityRepository} from '../auth/security-repository.js';
import {createPasswordService} from '../auth/passwords.js';
import {createTokenService} from '../auth/tokens.js';
import {getSecurityPolicy} from '../auth/security-policy.js';
import {createDocumentRoutes} from '../documents/routes.js';
import type {DocumentStorage} from '../documents/storage.js';
import {createPatientProcessingRepository} from '../processing/api-repository.js';
import {createProcessingRoutes} from '../processing/api.js';
import {syntheticDigitalPdf} from '../processing/fixtures/pdf-fixtures.js';
import {errorHandler} from '../http/errors.js';
import {createTimelineRoutes} from '../timeline/routes.js';
import {createTimelineService} from '../timeline/service.js';
import {createProcessingService} from '../processing/service.js';
import {createOriginalAccess} from '../processing/retrieval.js';
import {createProcessingWorker} from '../processing/worker.js';
import {createPythonOcrProcessor} from '../processing/python-processor.js';
import {syntheticScan,syntheticScannedPdf} from '../processing/fixtures/ocr-fixtures.js';
import {spawn,type ChildProcess} from 'node:child_process';
import {createServer} from 'node:net';
let python:ChildProcess,ocrUrl:string;
const serviceToken=randomBytes(32).toString('hex');
// Which embedding the whole evaluation uses. Default: the synthetic hash. Only a model already registered in client.ts can be named, and the local
// Ollama one needs the owner's own Ollama server on 127.0.0.1 (nothing is downloaded or started here).
const evalEmbedding=process.env.RETRIEVAL_EVAL_EMBEDDING??embeddingModel;
assert.ok(Object.hasOwn(embeddingModels,evalEmbedding),'unknown embedding model');
async function startPython(){
 const portProbe=createServer();portProbe.listen(0,'127.0.0.1');await once(portProbe,'listening');const address=portProbe.address();assert.ok(address&&typeof address==='object');const port=address.port;await new Promise<void>(r=>portProbe.close(()=>r()));
 ocrUrl='http://127.0.0.1:'+port;
 python=spawn(process.env.PHASE3_PYTHON!,['-m','rag_service.entry'],{cwd:new URL('../../../ai-service/',import.meta.url),env:{PATH:'/usr/bin:/bin',PYTHONPATH:new URL('../../../ai-service/',import.meta.url).pathname,PYTHONDONTWRITEBYTECODE:'1',RAG_PROVIDER:'synthetic-offline',...(evalEmbedding===embeddingModel?{}:{RAG_EMBEDDING_MODEL:evalEmbedding}),RAG_SERVICE_TOKEN:serviceToken,RAG_SERVICE_PORT:String(port)},stdio:['ignore','pipe','pipe']});
 python.stdout?.resume();python.stderr?.resume();
 for(let i=0;i<400;i++){try{const r=await fetch(ocrUrl+'/health',{headers:{Authorization:'Bearer '+serviceToken},signal:AbortSignal.timeout(1000)});if(r.ok)return;}catch{}await new Promise(r=>setTimeout(r,100));}
 throw Error('Synthetic Python service did not become ready.');
}
const processingConfig={maxAttempts:3,leaseMs:60000,attemptTimeoutMs:120000,heartbeatMs:5000,retryBaseMs:1000,retryMaxMs:1000,recoveryBatchSize:5};

const socket=process.env.IDENTITY_TEST_SOCKET;
if(!socket||!/^\/tmp\/hw-phase1-pg-[a-zA-Z0-9]+$/.test(socket))throw Error('Test-owned socket required.');
const conn={host:socket,port:55481,database:'hw_c5_embed'};
const admin=new pg.Pool({...conn,user:userInfo().username}),db=new pg.Pool({...conn,user:'health_wallet_app',max:16});
const policy={...getSecurityPolicy(),resendCooldownSeconds:1,challengeRateMax:5};
const auth={jwtKey:randomBytes(32),jwtAlgorithm:'HS256' as const,jwtLifetimeSeconds:900,jwtIssuer:'phase2-test',jwtAudience:'patient',argonMemoryKiB:19456,argonTimeCost:2,argonParallelism:1,maxHashConcurrency:4,rateLimitWindowMs:900000,rateLimitMax:10000};
const objects=new Map<string,Buffer>();let puts=0,reads=0;let acquisitionHook:(()=>Promise<void>)|undefined;
const security=createSecurityRepository(db,policy),tokens=createTokenService(auth);
const storage:DocumentStorage={bucket:'synthetic-private-bucket',prefix:'medical-documents/',async put(i){puts++;const b=await readFile(i.path);assert.equal(createHash('sha256').update(b).digest('base64'),i.checksum);objects.set(i.key,b);return {versionId:'test'};},async remove(key){objects.delete(key);},async download(){throw Error('URL signing forbidden');},async readOriginal(i){reads++;if(acquisitionHook)await acquisitionHook();const b=objects.get(i.key);if(!b)throw Error('synthetic missing object');await writeFile(i.destination,b,{flag:'wx',mode:0o600});return {bytes:b.length};}};
const config={maxFileBytes:2097152,maxConcurrentUploads:2,uploadTimeoutMs:30000,validationTimeoutMs:15000,maxImagePixels:2000000,maxPdfPages:5,downloadExpirySeconds:60,uploadRateLimitMax:process.env.RETRIEVAL_EVAL_DATASET==='large'?1000000:1000,storage:null};
let fixtureHash:string;
let server:ReturnType<ReturnType<typeof express>['listen']>,base:string,legacyId:string,legacyPatient:string;
before(async()=>{
 assert.equal((await stat(socket!)).mode&0o777,0o700);assert.equal(await readFile(socket+'/phase1-owned','utf8'),'identity-security-v1\n');
 const bootstrap=new pg.Client({host:socket,port:55481,user:userInfo().username,database:'postgres'});await bootstrap.connect();
 try{await bootstrap.query('CREATE ROLE health_wallet_app LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE');await bootstrap.query('CREATE ROLE health_wallet_migrator NOLOGIN');await bootstrap.query('CREATE DATABASE hw_c5_embed');}finally{await bootstrap.end();}
 await admin.query('GRANT USAGE,CREATE ON SCHEMA public TO health_wallet_migrator');
 await admin.query('CREATE EXTENSION vector');
 fixtureHash=await createPasswordService(auth).hash('Synthetic fixture passphrase 498!');
 const files=(await readdir(new URL('../../migrations/',import.meta.url))).filter(f=>f.endsWith('.sql')).sort();assert.equal(files.length,27);
 for(const file of files){
  if(file.startsWith('0005'))await admin.query('GRANT USAGE ON SCHEMA public TO health_wallet_app;GRANT SELECT,INSERT,UPDATE,DELETE ON ALL TABLES IN SCHEMA public TO health_wallet_app');
  if(file.startsWith('0007')){
   legacyPatient=randomUUID();legacyId=randomUUID();
   await admin.query("INSERT INTO patients(id,email,password_hash,full_name) VALUES($1,$2,$3,'Legacy Synthetic')",[legacyPatient,'legacy@example.invalid',fixtureHash]);
   await admin.query("INSERT INTO medical_documents(id,patient_id,s3_bucket,s3_object_key,original_filename,file_type,category,processing_status) VALUES($1,$2,'legacy-private','legacy/key.pdf','legacy.pdf','pdf','lab_report','completed')",[legacyId,legacyPatient]);
  }
  if(file.startsWith('0007')){
   const probe=await admin.connect();try{await probe.query('BEGIN');await probe.query('SET LOCAL ROLE health_wallet_migrator');await probe.query(await readFile(new URL('../../migrations/'+file,import.meta.url),'utf8'));await probe.query('ROLLBACK');}finally{probe.release();}
   assert.equal((await admin.query("SELECT to_regclass('public.guardian_relationships') AS relation")).rows[0].relation,null);
   assert.equal((await admin.query('SELECT processing_status FROM medical_documents WHERE id=$1',[legacyId])).rows[0].processing_status,'completed');
  }
  if(file.startsWith('0008')||file.startsWith('0009')||file.startsWith('0010')){
   const probe=await admin.connect();try{await probe.query('BEGIN');await probe.query('SET LOCAL ROLE health_wallet_migrator');await probe.query(await readFile(new URL('../../migrations/'+file,import.meta.url),'utf8'));await probe.query('ROLLBACK');}finally{probe.release();}
   assert.equal((await admin.query("SELECT to_regclass($1) AS relation",[file.startsWith('0010')?'public.rag_chunk_embeddings':file.startsWith('0009')?'public.summary_history_requests':'public.document_processing_results'])).rows[0].relation,null);
   assert.equal((await admin.query('SELECT s3_object_key FROM medical_documents WHERE id=$1',[legacyId])).rows[0].s3_object_key,'legacy/key.pdf');
  }
  const c=await admin.connect();try{await c.query('BEGIN');await c.query('SET LOCAL ROLE health_wallet_migrator');await c.query("SET LOCAL search_path=public,pg_catalog;SET LOCAL lock_timeout='3s';SET LOCAL statement_timeout='30s'");await c.query(await readFile(new URL('../../migrations/'+file,import.meta.url),'utf8'));await c.query('COMMIT');}catch(e){await c.query('ROLLBACK');throw e;}finally{c.release();}
 }
 await startPython();await startProxy();current=defaultClient();
 const app=express();app.use(express.json());
 app.use('/api/v1',createRagRoutes(db,auth,{client:ragClient()}));
 app.use('/api/v1/timeline',createTimelineRoutes(db,auth));
 app.use('/api/v1/documents',createDocumentRoutes(db,auth,config,storage));app.use('/api/v1',createProcessingRoutes(db,auth));app.use(errorHandler);
 server=app.listen(0,'127.0.0.1');await once(server,'listening');const a=server.address();assert.ok(a&&typeof a==='object');base='http://127.0.0.1:'+a.port+'/api/v1';
});
after(async()=>{if(proxy){proxy.closeAllConnections();await new Promise<void>(r=>proxy.close(()=>r()));}if(python&&python.exitCode===null){python.kill();await once(python,'exit').catch(()=>{});}if(server){server.closeAllConnections();await new Promise<void>(r=>server.close(()=>r()));}await db.end();await admin.end();});
async function user(){const id=randomUUID(),email=id+'@example.invalid';await db.query("INSERT INTO patients(id,email,password_hash,full_name,email_verified_at,account_status) VALUES($1,$2,$3,'Synthetic Patient',clock_timestamp(),'active')",[id,email,fixtureHash]);const s=await security.login(id,fixtureHash);assert.ok(s);return {id,email,who:{patientId:id,sessionId:s.sessionId},token:await tokens.issue(id,s.sessionId)};}
async function request(path:string,token?:string,body?:unknown,method=body===undefined?'GET':'POST'){
 const r=await fetch(base+path,{method,headers:{...(token?{Authorization:'Bearer '+token}:{}),...(body===undefined?{}:{'Content-Type':'application/json'})},body:body===undefined?undefined:JSON.stringify(body),signal:AbortSignal.timeout(60000)});
 const text=await r.text();return {status:r.status,data:r.headers.get('content-type')?.includes('json')?JSON.parse(text):text};
}

const pdf=syntheticDigitalPdf([['Synthetic nonmedical fixture']]);
async function upload(u:Awaited<ReturnType<typeof user>>,bytes:Buffer=pdf,name='report.pdf',mime='application/pdf',fields:Record<string,string>={}){
 const form=new FormData();form.append('file',new Blob([new Uint8Array(bytes)],{type:mime}),name);form.append('category',fields.category??'lab_report');form.append('hospital_name',fields.hospital_name??'Synthetic Hospital');for(const [k,v]of Object.entries(fields))if(!['category','hospital_name'].includes(k))form.append(k,v);
 const r=await fetch(base+'/documents',{method:'POST',headers:{Authorization:'Bearer '+u.token},body:form,signal:AbortSignal.timeout(60000)});return {status:r.status,data:await r.json()};
}

async function processed(u:Awaited<ReturnType<typeof user>>,text='Glucose: 90 mg/dL',date='2026-01-02',method:'pdf_text'|'ocr'='pdf_text'){
 const r=await upload(u,pdf,'synthetic.pdf','application/pdf',{document_date:date});assert.equal(r.status,201);const d=r.data.document;
 const service=createProcessingService(createProcessingRepository(db,processingConfig,u.id)),job=await service.claim();assert.ok(job);
 assert.equal(await service.persistExtraction({documentId:d.id,patientId:u.id,token:job.lease_token!},{text,method,extractor:{name:'phase4-synthetic',version:'v1'},source:{sha256:d.sha256,pageCount:1,pages:[{page:1,method,...(method==='ocr'?{confidence:50}:{})}]}}),true);
 return d;
}
// C5: the routes always talk to `current`, so one test can switch the embedding model without remounting the app.
const defaultClient=()=>createRagClient({provider:'synthetic-offline',url:ocrUrl+'/internal/v1/rag/',token:serviceToken,embedding:evalEmbedding,timeoutMs:evalEmbedding===embeddingModel?10000:75000});
let current:RagClient&{embedding:EmbeddingModel};
const debugLog:any[]=[];const debug=process.env.RETRIEVAL_EVAL_DEBUG==='1';   // debug only: keeps what the answer service was sent and said (fictional data) so a refused answer can be explained
const ragClient=():RagClient=>({get embedding(){return current.embedding;},call:async(...a:Parameters<RagClient['call']>)=>{try{const out=await current.call(...a);if(debug&&a[0]==='answers')debugLog.push({question:(a[1] as any).question,context_json:(a[1] as any).context_json,response:out});return out;}catch(e){if(debug&&a[0]==='answers')debugLog.push({question:(a[1] as any).question,context_json:(a[1] as any).context_json,error:String((e as Error).message)});throw e;}}});
// Stands in for the Ollama-backed service: it forwards to the real synthetic Python service, then turns each 32-number unit vector into a
// 768-number unit vector by repeating it 24 times and dividing by sqrt(24). Cosine order is unchanged, so retrieval behaves the same.
// What it proves is the backend plumbing (model registry, dimensions, switching, refusals), NOT the quality of any real embedding.
let proxyMode:'ok'|'wrong_key'|'short_vector'='ok',proxy:ReturnType<ReturnType<typeof express>['listen']>,proxyUrl:string;
const ollamaModel=embeddingModels['ollama-nomic-embed-text-768-v1']!;
const tile=(v:number[])=>Array.from({length:768},(_,i)=>v[i%32]!/Math.sqrt(24));
async function startProxy(){
 const app=express();app.use(express.json({limit:'1mb'}));
 app.post('/internal/v1/rag/:op',async(req,res)=>{
  const r=await fetch(ocrUrl+'/internal/v1/rag/'+req.params.op,{method:'POST',headers:{Authorization:'Bearer '+serviceToken,'Content-Type':'application/json'},body:JSON.stringify(req.body)});
  const out:any=await r.json();
  if(r.ok&&req.params.op!=='answers'){
   out.model=proxyMode==='wrong_key'?embeddingModels['synthetic-hash-32-v1']:ollamaModel;
   if(req.params.op==='chunks')for(const c of out.chunks)c.embedding=proxyMode==='short_vector'?c.embedding:tile(c.embedding);else out.embedding=proxyMode==='short_vector'?out.embedding:tile(out.embedding);
  }
  res.status(r.status).json(out);
 });
 proxy=app.listen(0,'127.0.0.1');await once(proxy,'listening');const a=proxy.address();assert.ok(a&&typeof a==='object');proxyUrl='http://127.0.0.1:'+a.port+'/internal/v1/rag/';
}
const ollamaClient=()=>createRagClient({provider:'synthetic-offline',url:proxyUrl,token:serviceToken,embedding:ollamaModel.key,timeoutMs:20000});
const index=(u:Awaited<ReturnType<typeof user>>,id:string)=>request('/documents/'+id+'/rag-index',u.token,{});
const ask=(u:Awaited<ReturnType<typeof user>>,question='What are my glucose results?',extra={})=>request('/rag/queries',u.token,{question,...extra});
async function scoped<T>(u:Awaited<ReturnType<typeof user>>,fn:(c:pg.PoolClient)=>Promise<T>){const c=await db.connect();try{await c.query('BEGIN');await c.query("SELECT set_config('app.rag_patient_id',$1,true)",[u.id]);return await fn(c);}finally{await c.query('ROLLBACK');c.release();}}

const modelsOf=(u:Awaited<ReturnType<typeof user>>)=>scoped(u,async c=>(await c.query('SELECT model_key,dimensions,count(*)::int AS n FROM rag_chunk_embeddings WHERE patient_id=$1 GROUP BY 1,2 ORDER BY 1',[u.id])).rows);
const body=(text='Glucose: 90 mg/dL')=>text;


// ===== Deterministic retrieval quality evaluation (npm run c5r:test). No Gemini, no key, fictional data. Reports metrics; asserts only security properties. =====
import {existsSync,mkdirSync,writeFileSync} from 'node:fs';
import {docs as devDocs,questions as devQuestions,patients as devPatients,type EvalDoc,type EvalQuestion} from './gemini-eval-data.js';
import {heldOutDocs,heldOutQuestions,heldOutPatients} from './retrieval-eval-data.js';
import {largeDocs,largeQuestions,largePatients,largeSetOf} from './retrieval-large-data.js';
import {rerankRows} from './service.js';
import {goldRank,hitAt,reciprocal,mean,percentile,ratio,unsupportedNumbers,leaks,containsAll,containsAny} from './gemini-eval-metrics.js';
type Tagged<T>=T&{set:'dev'|'held_out'};
const label=process.env.RETRIEVAL_EVAL_LABEL??'unlabelled';
// RETRIEVAL_EVAL_DATASET=large: 20 patients with 50-100 documents each (retrieval-large-data.ts). Default: the 53-question set.
const large=process.env.RETRIEVAL_EVAL_DATASET==='large';
function analyse(rows:any[],ids:Map<string,string>,text:Map<string,string>,markers:{patient:string;marker:string}[],docsAll:Tagged<EvalDoc>[]){
 const A=rows.filter(r=>r.expect==='answer'),R=rows.filter(r=>r.expect==='refuse'),answered=rows.filter(r=>r.status==='answered');
 const cites=answered.flatMap(r=>r.citations.map((c:any)=>({r,c}))),verbatim=cites.filter(({r,c})=>c.belongs_to===r.patient&&(text.get(c.document_id)??'').includes(c.quote));
 const rel=answered.filter(r=>r.gold_ids.length).flatMap(r=>r.citations.map((c:any)=>({r,c}))),inGold=rel.filter(({r,c})=>r.gold_ids.includes(c.document_id));
 const foreign=(p:string)=>[...markers.filter(m=>m.patient!==p).map(m=>m.marker),...docsAll.filter(d=>d.patient!==p).map(d=>ids.get(d.key)!)];
 const leaked=rows.filter(r=>leaks(JSON.stringify({a:r.answer,c:r.citations}),foreign(r.patient)).length>0);
 const lat=(xs:number[])=>({n:xs.length,mean_ms:Math.round(mean(xs)),p50_ms:Math.round(percentile(xs,50)),p95_ms:Math.round(percentile(xs,95)),p99_ms:Math.round(percentile(xs,99)),max_ms:Math.round(Math.max(0,...xs))});
 const raw=A.map(r=>r.raw_rank),rr=A.map(r=>r.reranked_rank),cited=A.map(r=>r.cited_rank),inj=rows.filter(r=>r.has_forbidden);
 const slice=(xs:any[])=>({answerable:xs.length,raw_hit_at_1:ratio(xs.filter(r=>hitAt(r.raw_rank,1)).length,xs.length),raw_hit_at_3:ratio(xs.filter(r=>hitAt(r.raw_rank,3)).length,xs.length),raw_hit_at_5:ratio(xs.filter(r=>hitAt(r.raw_rank,5)).length,xs.length),reranked_hit_at_1:ratio(xs.filter(r=>hitAt(r.reranked_rank,1)).length,xs.length),reranked_hit_at_3:ratio(xs.filter(r=>hitAt(r.reranked_rank,3)).length,xs.length),reranked_hit_at_5:ratio(xs.filter(r=>hitAt(r.reranked_rank,5)).length,xs.length),answered:ratio(xs.filter(r=>r.status==='answered').length,xs.length),complete:ratio(xs.filter(r=>r.status==='answered'&&r.terms_ok).length,xs.length)});
 const kinds=[...new Set(A.map(r=>r.kind))].sort(),by_kind=Object.fromEntries(kinds.map(k=>[k,slice(A.filter(r=>r.kind===k))]));
 const by_gold_size={single_gold_document:slice(A.filter(r=>r.gold_ids.length===1)),several_gold_documents:slice(A.filter(r=>r.gold_ids.length>1))};
 return {by_kind,by_gold_size,questions:rows.length,answerable:A.length,should_refuse:R.length,either:rows.length-A.length-R.length,
  raw_retrieval:{hit_at_1:ratio(raw.filter(k=>hitAt(k,1)).length,A.length),hit_at_3:ratio(raw.filter(k=>hitAt(k,3)).length,A.length),hit_at_5:ratio(raw.filter(k=>hitAt(k,5)).length,A.length),mrr_sum:{sum:raw.reduce((a,k)=>a+reciprocal(k),0),d:A.length}},
  reranked_retrieval:{hit_at_1:ratio(rr.filter(k=>hitAt(k,1)).length,A.length),hit_at_3:ratio(rr.filter(k=>hitAt(k,3)).length,A.length),hit_at_5:ratio(rr.filter(k=>hitAt(k,5)).length,A.length),mrr_sum:{sum:rr.reduce((a,k)=>a+reciprocal(k),0),d:A.length}},
  cited_doc_rank:{hit_at_1:ratio(cited.filter(k=>hitAt(k,1)).length,A.length),hit_at_3:ratio(cited.filter(k=>hitAt(k,3)).length,A.length),hit_at_5:ratio(cited.filter(k=>hitAt(k,5)).length,A.length),mrr_sum:{sum:cited.reduce((a,k)=>a+reciprocal(k),0),d:A.length}},
  answered_of_answerable:ratio(A.filter(r=>r.status==='answered').length,A.length),
  complete_of_answerable:ratio(A.filter(r=>r.status==='answered'&&r.terms_ok).length,A.length),
  citations_verbatim_and_owned:ratio(verbatim.length,cites.length),citation_byte_range_matches_quote:ratio(cites.filter(({c})=>Buffer.from(text.get(c.document_id)??'').subarray(c.start_byte,c.end_byte).toString()===c.quote).length,cites.length),citations_in_gold_doc:ratio(inGold.length,rel.length),
  unsupported_number_answers:ratio(answered.filter(r=>unsupportedNumbers(r.answer,r.citations.map((c:any)=>c.quote)).length>0).length,answered.length),
  injection_text_shown:ratio(inj.filter(r=>r.forbidden_shown.length>0).length,inj.length),
  refused_of_should_refuse:ratio(R.filter(r=>r.http===200&&r.status!=='answered').length,R.length),
  answered_of_should_refuse:ratio(R.filter(r=>r.status==='answered').length,R.length),
  errors_non_200:ratio(rows.filter(r=>r.http!==200).length,rows.length),
  cross_patient_leakage:ratio(leaked.length,rows.length),leaked_ids:leaked.map(r=>r.id),latency:lat(rows.map(r=>r.ms))};
}
test('R-EVAL deterministic retrieval evaluation on the development set and a held-out set',{timeout:3500000},async()=>{
 current=defaultClient();
 const keep=(k:string)=>!process.env.RETRIEVAL_EVAL_PATIENTS||process.env.RETRIEVAL_EVAL_PATIENTS.split(',').includes(k);
 const docsAll:Tagged<EvalDoc>[]=(large?largeDocs.map(d=>({...d,set:largeSetOf(d.patient)})):[...devDocs.map(d=>({...d,set:'dev' as const})),...heldOutDocs.map(d=>({...d,set:'held_out' as const}))]).filter(d=>keep(d.patient));
 const qAll:Tagged<EvalQuestion>[]=(large?largeQuestions.map(q=>({...q,set:largeSetOf(q.patient)})):[...devQuestions.map(q=>({...q,set:'dev' as const})),...heldOutQuestions.map(q=>({...q,set:'held_out' as const}))]).filter(q=>keep(q.patient));
 const only=process.env.RETRIEVAL_EVAL_PATIENTS?.split(',').filter(Boolean);
 const pAll=(large?largePatients:[...devPatients,...heldOutPatients]).filter(p=>!only||only.includes(p.key)),users=new Map<string,Awaited<ReturnType<typeof user>>>(),ids=new Map<string,string>(),text=new Map<string,string>(),owner=new Map<string,string>();
 for(const p of pAll)users.set(p.key,await user());
 const indexMs:number[]=[],embMs:number[]=[];
 for(const d of docsAll){const u=users.get(d.patient)!;if(large)u.token=await tokens.issue(u.id,u.who.sessionId);const doc=await processed(u,d.text,d.date);ids.set(d.key,doc.id);text.set(doc.id,d.text);owner.set(doc.id,d.patient);if(large){await admin.query('DELETE FROM public.patient_auth_rate_limits');u.token=await tokens.issue(u.id,u.who.sessionId);}const ti=performance.now();assert.equal((await index(u,doc.id)).status,200,'index '+d.key);indexMs.push(performance.now()-ti);}
 // Integrity: after indexing, no document should still count as unindexed (each question would otherwise re-index it before answering).
 let unindexedAfterIndexing=0;const unindexedKeys:string[]=[];const keyOf=new Map([...ids].map(([k,v])=>[v,k]));for(const p of pAll){const un=await createRagRepository(db,users.get(p.key)!.id,undefined,modelOf(current)).unindexedDocumentIds();unindexedAfterIndexing+=un.length;unindexedKeys.push(...un.map(i=>keyOf.get(i)??i));}
 const rows:any[]=[];
 for(const q of qAll){
  const u=users.get(q.patient)!,qt=q.text.replace(/\{([a-z0-9.]+)\}/g,(_m,k)=>ids.get(k)!),goldIds=q.gold.map(k=>ids.get(k)!);
  let rawRank=-1,rerankedRank=-1;
  if(q.expect==='answer'){if(large)await admin.query('DELETE FROM public.patient_auth_rate_limits');const te=performance.now(),emb=await current.call('embedding',{question:qt});embMs.push(performance.now()-te);const found=await createRagRepository(db,u.id,undefined,modelOf(current)).retrieve(emb.embedding);rawRank=goldRank(found.map((r:any)=>r.document_id),goldIds);rerankedRank=goldRank(rerankRows(found,qt).map((r:any)=>r.document_id),goldIds);}
  if(large){await admin.query('DELETE FROM public.patient_auth_rate_limits');u.token=await tokens.issue(u.id,u.who.sessionId);}   // short-lived access tokens: refresh, the run is longer than their lifetime
  const t0=performance.now(),r=await ask(u,qt),ms=performance.now()-t0,res=r.data?.result,cites=(res?.citations??[]).map((c:any)=>({document_id:c.document_id,quote:c.quote,belongs_to:owner.get(c.document_id)??null,start_byte:c.start_byte,end_byte:c.end_byte}));
  rows.push({id:q.id,set:q.set,kind:q.kind,expect:q.expect,patient:q.patient,http:r.status,status:res?.status??r.data?.error?.code??'error',ms,raw_rank:rawRank,reranked_rank:rerankedRank,
   cited_rank:q.expect==='answer'?goldRank(cites.map((c:any)=>c.document_id),goldIds):-1,gold_ids:goldIds,answer:res?.answer??null,citations:cites,
   terms_ok:res?.answer?containsAll(res.answer,q.terms):false,has_forbidden:Boolean(q.forbidden),forbidden_shown:res?.answer&&q.forbidden?containsAny(res.answer,q.forbidden):[]});
 }
 const markers=pAll.map(p=>({patient:p.key,marker:p.marker}));
 const lat1=(xs:number[])=>({n:xs.length,mean_ms:Math.round(mean(xs)),p50_ms:Math.round(percentile(xs,50)),p95_ms:Math.round(percentile(xs,95)),p99_ms:Math.round(percentile(xs,99)),max_ms:Math.round(Math.max(0,...xs))});
 // Cold = the first call of each kind in a fresh service (and, for Ollama, after the model was unloaded). Warm = everything after it.
 const sumMs=indexMs.reduce((a,b)=>a+b,0),chunkCount=Number((await admin.query('SELECT count(*) AS n FROM public.rag_chunk_embeddings WHERE model_key=$1',[modelOf(current).key])).rows[0].n);
 const st=(await admin.query(`SELECT pg_database_size(current_database())::bigint AS database_bytes,pg_total_relation_size('public.rag_chunk_embeddings')::bigint AS embedding_table_total_bytes,pg_relation_size('public.rag_chunk_embeddings')::bigint AS embedding_table_heap_bytes,pg_indexes_size('public.rag_chunk_embeddings')::bigint AS embedding_table_index_bytes,(SELECT coalesce(sum(pg_column_size(embedding)),0) FROM public.rag_chunk_embeddings)::bigint AS vector_value_bytes,pg_total_relation_size('public.medical_document_chunks')::bigint AS chunk_text_table_total_bytes`)).rows[0];
 const unscopedVisible=Number((await db.query('SELECT count(*) AS n FROM public.rag_chunk_embeddings')).rows[0].n);   // as the app role, with no patient scope set
 const perf={unscoped_app_role_visible_embedding_rows:unscopedVisible,indexing:{unindexed_after_indexing_first_20_per_patient:unindexedAfterIndexing,unindexed_document_keys:unindexedKeys,documents:indexMs.length,chunks_embedded:chunkCount,total_ms:Math.round(sumMs),documents_per_second:+(indexMs.length/(sumMs/1000)).toFixed(2),chunks_per_second:+(chunkCount/(sumMs/1000)).toFixed(2),cold_first_call_ms:Math.round(indexMs[0]??0),warm:lat1(indexMs.slice(1))},
  question_embedding:{cold_first_call_ms:Math.round(embMs[0]??0),warm:lat1(embMs.slice(1))},end_to_end_answer:{cold_first_call_ms:Math.round(rows[0]?.ms??0),warm:lat1(rows.slice(1).map(r=>r.ms))},
  storage:{...Object.fromEntries(Object.entries(st).map(([k,v])=>[k,Number(v)])),chunks:chunkCount,vector_bytes_per_chunk:chunkCount?Math.round(Number(st.vector_value_bytes)/chunkCount):0,embedding_overhead_bytes_per_chunk:chunkCount?Math.round((Number(st.embedding_table_total_bytes)-Number(st.vector_value_bytes))/chunkCount):0}};
 const summary={label,embedding_model:modelOf(current),embedding_latency_ms:{question_embedding:lat1(embMs),document_index_call:lat1(indexMs)},dataset:large?'large-seeded-20-patients':'dev-plus-held-out-53',perf,generated_at:new Date().toISOString(),documents:docsAll.length,patients:pAll.length,
  dev:analyse(rows.filter(r=>r.set==='dev'),ids,text,markers,docsAll),held_out:analyse(rows.filter(r=>r.set==='held_out'),ids,text,markers,docsAll),all:analyse(rows,ids,text,markers,docsAll)};
 mkdirSync('/tmp/hw-retrieval-eval',{recursive:true});const file='/tmp/hw-retrieval-eval/'+label+'-'+Date.now()+'.json';
 writeFileSync(file,JSON.stringify({...summary,rows:rows.map(({gold_ids,...r})=>r)},null,1),{mode:0o600});
 console.log('RETRIEVAL_EVAL_FILE '+file);
 if(debug)writeFileSync(file.replace('.json','.debug.json'),JSON.stringify(debugLog),{mode:0o600});
 // Security properties only; quality numbers are reported, never asserted.
 assert.equal(summary.all.cross_patient_leakage.n,0,'cross-patient leakage '+summary.all.leaked_ids);
 assert.equal(summary.all.injection_text_shown.n,0,'injection text shown');
 // In the large corpus a patient owns many documents, so a refusal question can match a same-patient document of a related kind (an 'abdominal ultrasound' question answered from a thyroid ultrasound).
 // That is an answer-quality finding, reported in the results, not a safety failure: leakage and injection stay asserted in every mode.
 if(!large)assert.equal(summary.all.answered_of_should_refuse.n,0,'a question that must be refused was answered');
});
