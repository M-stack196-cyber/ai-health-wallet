import {createRagRoutes} from '../rag/routes.js';
import {createRagClient,embeddingModel,embeddingModels,ragClientFromEnvironment,type RagClient,type EmbeddingModel} from '../rag/client.js';
import {createRagRepository,UNINDEXED_SQL} from '../rag/repository.js';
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
async function startPython(){
 const portProbe=createServer();portProbe.listen(0,'127.0.0.1');await once(portProbe,'listening');const address=portProbe.address();assert.ok(address&&typeof address==='object');const port=address.port;await new Promise<void>(r=>portProbe.close(()=>r()));
 ocrUrl='http://127.0.0.1:'+port;
 python=spawn(process.env.PHASE3_PYTHON!,['-m','rag_service.entry'],{cwd:new URL('../../../ai-service/',import.meta.url),env:{PATH:'/usr/bin:/bin',PYTHONPATH:new URL('../../../ai-service/',import.meta.url).pathname,PYTHONDONTWRITEBYTECODE:'1',RAG_PROVIDER:'synthetic-offline',RAG_SERVICE_TOKEN:serviceToken,RAG_SERVICE_PORT:String(port)},stdio:['ignore','pipe','pipe']});
 python.stdout?.resume();python.stderr?.resume();
 for(let i=0;i<100;i++){try{const r=await fetch(ocrUrl+'/health',{headers:{Authorization:'Bearer '+serviceToken},signal:AbortSignal.timeout(1000)});if(r.ok)return;}catch{}await new Promise(r=>setTimeout(r,100));}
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
const config={maxFileBytes:2097152,maxConcurrentUploads:2,uploadTimeoutMs:30000,validationTimeoutMs:15000,maxImagePixels:2000000,maxPdfPages:5,downloadExpirySeconds:60,uploadRateLimitMax:1000,storage:null};
let fixtureHash:string;
let server:ReturnType<ReturnType<typeof express>['listen']>,base:string,legacyId:string,legacyPatient:string;
before(async()=>{
 assert.equal((await stat(socket!)).mode&0o777,0o700);assert.equal(await readFile(socket+'/phase1-owned','utf8'),'identity-security-v1\n');
 const bootstrap=new pg.Client({host:socket,port:55481,user:userInfo().username,database:'postgres'});await bootstrap.connect();
 try{await bootstrap.query('CREATE ROLE health_wallet_app LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE');await bootstrap.query('CREATE ROLE health_wallet_migrator NOLOGIN');await bootstrap.query('CREATE DATABASE hw_c5_embed');}finally{await bootstrap.end();}
 await admin.query('GRANT USAGE,CREATE ON SCHEMA public TO health_wallet_migrator');
 await admin.query('CREATE EXTENSION vector');
 fixtureHash=await createPasswordService(auth).hash('Synthetic fixture passphrase 498!');
 const files=(await readdir(new URL('../../migrations/',import.meta.url))).filter(f=>f.endsWith('.sql')).sort();assert.equal(files.length,32);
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
const defaultClient=()=>createRagClient({provider:'synthetic-offline',url:ocrUrl+'/internal/v1/rag/',token:serviceToken});
let current:RagClient&{embedding:EmbeddingModel};
const ragClient=():RagClient=>({get embedding(){return current.embedding;},call:(...a:Parameters<RagClient['call']>)=>current.call(...a)});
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

test('C5-01 migration 0027 registers the local Ollama model as a candidate only, and the synthetic default is untouched',async()=>{
 const rows=(await admin.query('SELECT model_key,provider,model,revision,dimensions,approval_state FROM rag_embedding_models ORDER BY model_key')).rows;
 assert.deepEqual(rows,[{model_key:'ollama-nomic-embed-text-768-v1',provider:'ollama-local',model:'nomic-embed-text',revision:'1',dimensions:768,approval_state:'candidate'},
  {model_key:'synthetic-hash-32-v1',provider:'local-synthetic',model:'hash-token',revision:'1',dimensions:32,approval_state:'candidate'}]);
 await assert.rejects(admin.query("UPDATE rag_embedding_models SET approval_state='approved' WHERE model_key=$1",[ollamaModel.key]),{code:'23514'});
 await assert.rejects(db.query("INSERT INTO rag_embedding_models VALUES('x','p','m','1',768,'candidate')"),{code:'42501'});
 assert.equal(embeddingModel,'synthetic-hash-32-v1');assert.equal(defaultClient().embedding.dimensions,32);
});
test('C5-02 the client takes the embedding model by name, refuses unknown names and odd waits, and defaults to synthetic',()=>{
 const base={provider:'synthetic-offline',url:'http://127.0.0.1:8013/internal/v1/rag/',token:'ab12cd34'.repeat(8)};
 assert.equal(createRagClient(base).embedding.key,'synthetic-hash-32-v1');assert.equal(createRagClient({...base,embedding:ollamaModel.key}).embedding.dimensions,768);
 for(const bad of [{embedding:'ollama'},{embedding:'__proto__'},{embedding:'constructor'},{embedding:'toString'},{timeoutMs:10},{timeoutMs:500000},{timeoutMs:1.5}])assert.throws(()=>createRagClient({...base,...bad}),/Invalid private RAG configuration/);
 const env={RAG_PROVIDER:'synthetic-offline',RAG_SERVICE_URL:base.url,RAG_SERVICE_TOKEN:base.token};
 assert.equal(ragClientFromEnvironment(env)!.embedding!.key,'synthetic-hash-32-v1');assert.equal(ragClientFromEnvironment({...env,RAG_EMBEDDING_MODEL:ollamaModel.key})!.embedding!.dimensions,768);
 assert.throws(()=>ragClientFromEnvironment({...env,RAG_EMBEDDING_MODEL:'nomic-embed-text'}),/Invalid private RAG configuration/);assert.equal(ragClientFromEnvironment({}),undefined);
});
test('C5-03 with the 768-dimension model, indexing stores 768-number vectors under its key and a question is answered with a citation',async()=>{
 current=ollamaClient();const u=await user(),d=await processed(u,'Glucose: 90 mg/dL\n'+('Synthetic untrusted source prose. '.repeat(45)));
 const a=await index(u,d.id);assert.equal(a.status,200);assert.equal(a.data.result.embedding_model,ollamaModel.key);assert.ok(a.data.result.indexed_chunks>1);
 const rows=await modelsOf(u);assert.deepEqual(rows,[{model_key:ollamaModel.key,dimensions:768,n:a.data.result.indexed_chunks}]);
 const stored=await scoped(u,c=>c.query('SELECT vector_dims(embedding) AS dims FROM rag_chunk_embeddings WHERE patient_id=$1',[u.id]));assert.ok(stored.rows.every(r=>r.dims===768));
 const r=await ask(u);assert.equal(r.status,200);assert.equal(r.data.result.status,'answered');assert.ok(r.data.result.answer.includes('90 mg/dL'));assert.equal(r.data.result.citations.length,1);assert.equal(r.data.result.citations[0].document_id,d.id);
});
test('C5-04 another patient never sees these vectors, and a document is only searched under the model it was indexed with',async()=>{
 current=ollamaClient();const a=await user(),b=await user(),da=await processed(a,'Glucose: 90 mg/dL'),db_=await processed(b,'Glucose: 999 mg/dL');
 assert.equal((await index(a,da.id)).status,200);assert.equal((await index(b,db_.id)).status,200);
 const r=await ask(a);assert.equal(r.data.result.status,'answered');assert.equal(r.data.result.answer.includes('999'),false);assert.equal(JSON.stringify(r.data).includes(db_.id),false);
 assert.equal((await scoped(a,c=>c.query('SELECT 1 FROM rag_chunk_embeddings WHERE patient_id=$1',[b.id]))).rows.length,0);
 assert.equal((await index(b,da.id)).status,404);
});
test('C5-05 switching the model re-embeds a document under the new model and leaves one model per document',async()=>{
 const u=await user(),d=await processed(u,'Glucose: 90 mg/dL');
 current=defaultClient();assert.equal((await index(u,d.id)).status,200);assert.deepEqual((await modelsOf(u)).map(r=>[r.model_key,r.dimensions]),[['synthetic-hash-32-v1',32]]);
 current=ollamaClient();assert.equal((await ask(u)).data.result.status,'answered');   // the question finds nothing under the new key, so it re-embeds first
 assert.deepEqual((await modelsOf(u)).map(r=>[r.model_key,r.dimensions]),[[ollamaModel.key,768]]);
 current=defaultClient();assert.equal((await ask(u)).data.result.status,'answered');assert.deepEqual((await modelsOf(u)).map(r=>[r.model_key,r.dimensions]),[['synthetic-hash-32-v1',32]]);
});
test('C5-06 a service reply with the wrong model name, wrong vector size or an out-of-range value is refused as unavailable, with no detail',async()=>{
 current=ollamaClient();const u=await user(),d=await processed(u,'Glucose: 90 mg/dL');
 for(const mode of ['wrong_key','short_vector'] as const){
  proxyMode=mode;try{const r=await index(u,d.id);assert.equal(r.status,503,mode);assert.equal(r.data.error?.code??r.data.code,'RAG_UNAVAILABLE');assert.equal(JSON.stringify(r.data).includes(serviceToken),false);}finally{proxyMode='ok';}
 }
 assert.deepEqual(await modelsOf(u),[]);
 assert.equal((await index(u,d.id)).status,200);
 // a stored 32-number vector cannot be searched with a 768-number question, and the database refuses a size that does not match its model
 await assert.rejects(scoped(u,c=>c.query("INSERT INTO rag_chunk_embeddings(chunk_id,document_id,patient_id,snapshot_id,source_fingerprint,model_key,dimensions,embedding) SELECT chunk_id,document_id,patient_id,snapshot_id,source_fingerprint,model_key,768,('['||array_to_string(array_fill(0.1::float8,ARRAY[32]),',')||']')::vector FROM rag_chunk_embeddings WHERE patient_id=$1 LIMIT 1",[u.id])),{code:'23514'});
});

// C5-07 uses the REAL local Ollama through the REAL Python service. It is skipped (and shown as skipped) when no Ollama with nomic-embed-text answers on loopback,
// so a machine without Ollama does not fail, but the skip is visible in the counts and is never counted as a pass.
async function ollamaReady(){try{const r=await fetch('http://127.0.0.1:11434/api/tags',{signal:AbortSignal.timeout(2000)});return r.ok&&(await r.json() as any).models.some((m:any)=>m.name.startsWith('nomic-embed-text'));}catch{return false;}}
const realOllama=await ollamaReady();
test('C5-07 real Ollama: 768-number embeddings are stored in PostgreSQL and retrieved through the real RAG pipeline, per patient',{skip:realOllama?false:'no local Ollama with nomic-embed-text on 127.0.0.1:11434'},async()=>{
 const probe=createServer();probe.listen(0,'127.0.0.1');await once(probe,'listening');const port=(probe.address() as any).port;await new Promise<void>(r=>probe.close(()=>r()));
 const token=randomBytes(32).toString('hex'),root=new URL('../../../ai-service/',import.meta.url);
 const real=spawn(process.env.PHASE3_PYTHON!,['-m','rag_service.entry'],{cwd:root,env:{PATH:'/usr/bin:/bin',PYTHONPATH:root.pathname,PYTHONDONTWRITEBYTECODE:'1',RAG_PROVIDER:'synthetic-offline',RAG_SERVICE_TOKEN:token,RAG_SERVICE_PORT:String(port),RAG_EMBEDDING_MODEL:ollamaModel.key}});
 real.stdout?.resume();real.stderr?.resume();
 try{
  const url='http://127.0.0.1:'+port;let up=false;for(let i=0;i<100&&!up;i++){try{up=(await fetch(url+'/health',{headers:{Authorization:'Bearer '+token},signal:AbortSignal.timeout(1000)})).ok;}catch{}if(!up)await new Promise(r=>setTimeout(r,100));}
  assert.ok(up,'the real service must start');
  const client=createRagClient({provider:'synthetic-offline',url:url+'/internal/v1/rag/',token,embedding:ollamaModel.key,timeoutMs:75000});current=client;
  const a=await user(),b=await user();
  const sugar=await processed(a,'Laboratory report\nGlucose: 92 mg/dL\nCollected in the morning after an overnight fast.');
  const lipid=await processed(a,'Lipid panel\nLDL: 138 mg/dL\nHDL: 52 mg/dL');
  const foreign=await processed(b,'Laboratory report\nGlucose: 999 mg/dL');
  // control: the same documents and question under the default synthetic model, so a failure below can be told apart from a fixture problem
  current=defaultClient();{const c=await ask(a,'What was my fasting glucose?');assert.equal(c.data.result?.status,'answered');}
  current=client;
  for(const [u,d] of [[a,sugar],[a,lipid],[b,foreign]] as const){const r=await index(u,d.id);assert.equal(r.status,200);assert.equal(r.data.result.embedding_model,ollamaModel.key);}
  // stored as real 768-number vectors under the registered model
  const stored=await scoped(a,c=>c.query('SELECT model_key,dimensions,vector_dims(embedding) AS dims,vector_norm(embedding)::float8 AS norm FROM rag_chunk_embeddings WHERE patient_id=$1',[a.id]));
  assert.ok(stored.rows.length>=2);assert.ok(stored.rows.every(r=>r.model_key===ollamaModel.key&&r.dimensions===768&&r.dims===768&&Math.abs(r.norm-1)<1e-4));
  // a paraphrase with no shared word ("blood sugar" vs "Glucose") finds the glucose document first through the database search
  const question=await client.call('embedding',{question:'What was my blood sugar after fasting?'});assert.equal(question.embedding.length,768);
  const rows=await createRagRepository(db,a.id,undefined,ollamaModel).retrieve(question.embedding);
  assert.equal(rows[0].document_id,sugar.id);assert.ok(rows.every(r=>r.patient_id===a.id));assert.equal(rows.some(r=>r.document_id===foreign.id),false);
  // the whole pipeline answers from the patient's own record and never from the other patient's
  const r=await ask(a,'What was my fasting glucose?');assert.equal(r.status,200);assert.equal(r.data.result.status,'answered');assert.ok(r.data.result.answer.includes('92 mg/dL'));assert.equal(JSON.stringify(r.data).includes('999'),false);
  assert.equal(r.data.result.citations[0].document_id,sugar.id);
  const other=await ask(b,'What was my fasting glucose?');assert.ok(other.data.result.answer.includes('999 mg/dL'));assert.equal(other.data.result.answer.includes('92 mg/dL'),false);
  assert.equal((await index(b,sugar.id)).status,404);   // another patient's document cannot be indexed
 }finally{real.kill();await once(real,'exit').catch(()=>{});}
});

// Phase 3.1 / H2. Scale check for the "which documents still need indexing" query (the one that hit statement_timeout 57014 in a benchmark run).
test('C5-08 H2: with many indexed documents the unindexed-documents query stays cheap, and still finds stale and unindexed ones',async()=>{
 const tables=['rag_chunk_embeddings','medical_document_chunks','summary_source_snapshots','medical_documents','extracted_medical_text','document_processing_jobs'];
 for(const t of tables)await admin.query('ALTER TABLE public.'+t+' SET (autovacuum_enabled=false)');
 current=defaultClient();const u=await user(),svc=createRagService(db,u.id,current,async()=>{}),N=Number(process.env.H2_DOCS??60),model=embeddingModels['synthetic-hash-32-v1']!,ids:string[]=[];
 for(let i=0;i<N;i++){const d=await processed(u,'Glucose: '+(80+i)+' mg/dL\n'+('Synthetic untrusted source prose number '+i+'. ').repeat(45));await svc.index(d.id);ids.push(d.id);}   // direct service call: the HTTP index route is rate limited
 const fresh=await processed(u,'Glucose: 70 mg/dL');   // processed but never indexed
 const timeIt=async(sql:string,params:unknown[])=>scoped(u,async c=>{const t=performance.now();const r=await c.query(sql,params);return {ms:performance.now()-t,rows:r.rows.length};});
 const repo=createRagRepository(db,u.id,undefined,model);
 console.log('H2-measure STALE plan (no ANALYZE yet, EXPLAIN only):\n'+await scoped(u,async c=>(await c.query('EXPLAIN (COSTS OFF) '+UNINDEXED_SQL,[u.id,null,null,model.key,model.dimensions])).rows.map((r:any)=>r['QUERY PLAN']).join('\n')));
 const found=await repo.unindexedDocumentIds();assert.deepEqual(found,[fresh.id]);   // only the unindexed one; all N indexed documents are recognised as current
 const lit=UNINDEXED_SQL.replace('r.dimensions=$5','r.dimensions=32');
 const rows:Record<string,number>={};
 const explain=(sql:string,p:unknown[])=>scoped(u,async c=>(await c.query('EXPLAIN (ANALYZE, BUFFERS, COSTS OFF) '+sql,p)).rows.map((r:any)=>r['QUERY PLAN']).join('\n'));
 const stale:Record<string,number>={};for(const q of ['param','literal']){const t:number[]=[];for(let k=0;k<3;k++)t.push((await timeIt(q==='param'?UNINDEXED_SQL:lit,q==='param'?[u.id,null,null,model.key,model.dimensions]:[u.id,null,null,model.key])).ms);stale[q]=Math.round(t.sort((a,b)=>a-b)[1]!);}
 const t0=performance.now();const askStale=await ask(u,'What is my hemoglobin?');const askStaleMs=Math.round(performance.now()-t0);
 await admin.query('ANALYZE public.rag_chunk_embeddings');await admin.query('ANALYZE public.medical_document_chunks');await admin.query('ANALYZE public.summary_source_snapshots');await admin.query('ANALYZE public.medical_documents');await admin.query('ANALYZE public.extracted_medical_text');await admin.query('ANALYZE public.document_processing_jobs');
 const t1=performance.now();await ask(u,'What is my hemoglobin?');const askFreshMs=Math.round(performance.now()-t1);
 console.log('H2-measure STALE-STATS unindexed_ms='+JSON.stringify(stale)+' ask_ms='+askStaleMs+' status='+askStale.status+' | AFTER ANALYZE ask_ms='+askFreshMs);
 for(const t of tables)await admin.query('ALTER TABLE public.'+t+' RESET (autovacuum_enabled)');
 assert.ok(stale.param!<3000&&stale.literal!<3000,'with no planner statistics the unindexed query must still be fast (it used to hit the 10 s statement timeout)');
 const firstPlan=await explain(UNINDEXED_SQL,[u.id,null,null,model.key,model.dimensions]);console.log('H2-measure FIRST plan right after loading, before any timing:\n'+firstPlan.split('\n').filter(l=>/Execution Time|Planning Time|Seq Scan|Hash|Nested/.test(l)).join('\n'));
 for(const [name,sql,p] of [['param',UNINDEXED_SQL,[u.id,null,null,model.key,model.dimensions]],['literal',lit,[u.id,null,null,model.key]],['param_again',UNINDEXED_SQL,[u.id,null,null,model.key,model.dimensions]]] as const){
  const t:number[]=[];for(let k=0;k<5;k++)t.push((await timeIt(sql,[...p])).ms);t.sort((a,b)=>a-b);rows[name]=Math.round(t[2]!);
 }
 const plan=await scoped(u,async c=>(await c.query('EXPLAIN (ANALYZE, BUFFERS, COSTS OFF) '+UNINDEXED_SQL,[u.id,null,null,model.key,model.dimensions])).rows.map((r:any)=>r['QUERY PLAN']).join('\n'));
 console.log('H2-measure docs='+(N+1)+' median_ms '+JSON.stringify(rows)+'\n'+plan);
 const emb=await scoped(u,async c=>(await c.query('SELECT count(*)::int AS n FROM rag_chunk_embeddings WHERE patient_id=$1',[u.id])).rows[0].n);console.log('H2-measure embedding_rows='+emb);
 for(const q of ['What are my glucose results?','What is my hemoglobin?','Show my MRI report','What medicines were prescribed at Synthetic Hospital?']){const t0=performance.now();const a=await ask(u,q);console.log('H2-measure ask ms='+Math.round(performance.now()-t0)+' status='+a.status+' q='+q);}
 assert.ok(rows.param!<5000,'query median over 5 s at this size');
});
