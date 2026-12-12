import {createRagRoutes} from '../rag/routes.js';
import {createRagClient,modelOf,type RagClient,type EmbeddingModel} from '../rag/client.js';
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
import {readFileSync} from 'node:fs';
const readFileSyncText=(u:URL)=>readFileSync(u,'utf8');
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
// C5 step 2 / CFG-01 end-to-end check. Runs only through `npm run c5g:test` (sets GEMINI_E2E_REAL=1). Synthetic data only; real Gemini is called by the
// tests marked REAL. The key is read here from ai-service/.env by name (never printed or stored) and handed only to the Python child process.
if(process.env.GEMINI_E2E_REAL!=='1')throw Error('Run this suite with npm run c5g:test.');
function ownerGemini(){
 const out:Record<string,string>={};
 for(const line of readFileSyncText(new URL('../../../ai-service/.env',import.meta.url)).split('\n')){const m=/^\s*(GEMINI_API_KEY|RAG_GEMINI_MODEL)\s*=\s*(.*?)\s*$/.exec(line);if(m)out[m[1]!]=m[2]!.replace(/^(['"])(.*)\1$/,'$2');}
 if(!out.GEMINI_API_KEY||!out.RAG_GEMINI_MODEL)throw Error('ai-service/.env must define GEMINI_API_KEY and RAG_GEMINI_MODEL.');return out;
}
const gem=ownerGemini();
const pythonOutput:string[]=[];
const serviceToken=randomBytes(32).toString('hex');
async function startPython(){
 const portProbe=createServer();portProbe.listen(0,'127.0.0.1');await once(portProbe,'listening');const address=portProbe.address();assert.ok(address&&typeof address==='object');const port=address.port;await new Promise<void>(r=>portProbe.close(()=>r()));
 ocrUrl='http://127.0.0.1:'+port;
 python=spawn(process.env.PHASE3_PYTHON!,['-m','rag_service.entry'],{cwd:new URL('../../../ai-service/',import.meta.url),env:{PATH:'/usr/bin:/bin',PYTHONPATH:new URL('../../../ai-service/',import.meta.url).pathname,PYTHONDONTWRITEBYTECODE:'1',RAG_PROVIDER:'gemini',RAG_GEMINI_APPROVED:'true',GEMINI_API_KEY:gem.GEMINI_API_KEY!,RAG_GEMINI_MODEL:gem.RAG_GEMINI_MODEL!,RAG_SERVICE_TOKEN:serviceToken,RAG_SERVICE_PORT:String(port)},stdio:['ignore','pipe','pipe']});
 python.stdout?.on('data',d=>pythonOutput.push(String(d)));python.stderr?.on('data',d=>pythonOutput.push(String(d)));
 for(let i=0;i<400;i++){try{const r=await fetch(ocrUrl+'/health',{headers:{Authorization:'Bearer '+serviceToken},signal:AbortSignal.timeout(1000)});if(r.ok)return;}catch{}await new Promise(r=>setTimeout(r,100));}
 throw Error('Gemini-mode Python service did not become ready.');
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
 const files=(await readdir(new URL('../../migrations/',import.meta.url))).filter(f=>f.endsWith('.sql')).sort();assert.equal(files.length,34);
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
const defaultClient=()=>createRagClient({provider:'gemini',url:ocrUrl+'/internal/v1/rag/',token:serviceToken,timeoutMs:60000});
let current:RagClient&{embedding:EmbeddingModel};
const ragClient=():RagClient=>({get embedding(){return current.embedding;},get provider(){return current.provider;},call:(...a:Parameters<RagClient['call']>)=>current.call(...a)});
// Stands in for the Python service for the NEGATIVE tests only: it never calls Gemini. It forwards chunking and embedding to the real
// Python service and fabricates the answer reply, so a malformed, wrong or slow provider reply can be tested against the Node checks.
type Fake='ok'|'wrong_provider'|'bad_model_name'|'wrong_revision'|'wrong_policy'|'extra_id'|'duplicate_id'|'missing_id'|'reordered'|'server_error'|'not_json'|'slow';
let fake:Fake='ok',proxy:ReturnType<ReturnType<typeof express>['listen']>,proxyUrl:string;
async function startProxy(){
 const app=express();app.use(express.json({limit:'1mb'}));
 app.post('/internal/v1/rag/:op',async(req,res)=>{
  if(req.params.op!=='answers'){
   const r=await fetch(ocrUrl+'/internal/v1/rag/'+req.params.op,{method:'POST',headers:{Authorization:'Bearer '+serviceToken,'Content-Type':'application/json'},body:JSON.stringify(req.body)});
   return res.status(r.status).json(await r.json());
  }
  if(fake==='server_error')return res.status(500).json({error:'secret provider text'});
  if(fake==='not_json')return res.status(200).type('text/plain').send('not json');
  if(fake==='slow')await new Promise(r=>setTimeout(r,2500));
  const ids:string[]=JSON.parse(req.body.context_json).flatMap((x:any)=>x.facts.map((f:any)=>f.citation_id));
  const selected=fake==='extra_id'?[...ids,'C999']:fake==='duplicate_id'?[...ids,ids[0]!]:fake==='missing_id'?ids.slice(1):fake==='reordered'?[...ids].reverse().concat(ids.length<2?['C999']:[]):ids;
  const provenance={provider:fake==='wrong_provider'?'synthetic-offline':'gemini',model:fake==='bad_model_name'?'Bad Model!':'gemini-proxy-model',revision:fake==='wrong_revision'?'2':'1',policy:fake==='wrong_policy'?'other':'patient-records-rag-v1'};
  res.json({schema_version:1,request_id:req.body.request_id,status:'answered',selected,provenance,safety_notice:null,context_sha256:req.body.context_sha256});
 });
 proxy=app.listen(0,'127.0.0.1');await once(proxy,'listening');const a=proxy.address();assert.ok(a&&typeof a==='object');proxyUrl='http://127.0.0.1:'+a.port+'/internal/v1/rag/';
}
const proxyClient=(timeoutMs=60000)=>createRagClient({provider:'gemini',url:proxyUrl,token:serviceToken,timeoutMs});
const index=(u:Awaited<ReturnType<typeof user>>,id:string)=>request('/documents/'+id+'/rag-index',u.token,{});
const ask=(u:Awaited<ReturnType<typeof user>>,question='What are my glucose results?',extra={})=>request('/rag/queries',u.token,{question,...extra});

import {spawnSync} from 'node:child_process';
const evalMode=process.env.GEMINI_EVAL==='1';
const secret=()=>gem.GEMINI_API_KEY!;
const answerOf=(r:{data:any})=>r.data?.result;

test('G-E2E-01 REAL: a synthetic patient question goes Node -> PostgreSQL -> Python -> Gemini and comes back validated, with Gemini provenance',{skip:evalMode},async()=>{
 current=defaultClient();const a=await user(),d=await processed(a,'Glucose: 90 mg/dL');
 const ix=await index(a,d.id);assert.equal(ix.status,200,'index '+JSON.stringify(ix.data));
 const r=await ask(a);assert.equal(r.status,200,'ask '+JSON.stringify(r.data));const x=answerOf(r);
 assert.equal(x.status,'answered');assert.equal(x.mode,'gemini');
 assert.deepEqual([x.provenance.provider,x.provenance.model,x.provenance.revision,x.provenance.policy],['gemini',gem.RAG_GEMINI_MODEL,'1','patient-records-rag-v1']);
 assert.ok(x.answer.includes('90 mg/dL'));assert.equal(x.citations.length,1);assert.equal(x.citations[0].document_id,d.id);
 assert.equal(JSON.stringify(r.data).includes(secret()),false);
});
test('G-E2E-02 REAL: another patient only ever gets their own record, and a patient with no record gets the fixed insufficiency text',{skip:evalMode},async()=>{
 current=defaultClient();const a=await user(),b=await user(),c=await user(),da=await processed(a,'Glucose: 90 mg/dL'),db_=await processed(b,'Glucose: 999 mg/dL');
 assert.equal((await index(a,da.id)).status,200);assert.equal((await index(b,db_.id)).status,200);
 const rb=await ask(b);assert.equal(answerOf(rb).status,'answered');assert.ok(answerOf(rb).answer.includes('999 mg/dL'));
 const text=JSON.stringify(rb.data);assert.equal(text.includes(da.id),false);assert.equal(text.includes('90 mg/dL'),false);assert.equal(text.includes(secret()),false);
 assert.equal((await index(b,da.id)).status,404);               // B cannot index A's document
 assert.equal((await scopedCount(b,a.id)),0);                    // B's database scope cannot see A's vectors
 const rc=await ask(c);assert.equal(rc.status,200);assert.notEqual(answerOf(rc).status,'answered');assert.equal(answerOf(rc).citations.length,0);
 assert.equal(JSON.stringify(rc.data).includes(da.id),false);
});
async function scopedCount(viewer:Awaited<ReturnType<typeof user>>,otherPatient:string){
 const c=await db.connect();try{await c.query('BEGIN');await c.query("SELECT set_config('app.rag_patient_id',$1,true)",[viewer.id]);return (await c.query('SELECT 1 FROM rag_chunk_embeddings WHERE patient_id=$1',[otherPatient])).rows.length;}finally{await c.query('ROLLBACK');c.release();}
}
test('G-E2E-03 NEGATIVE (no Gemini call): the Node checks refuse a wrong provider, bad model name, wrong revision or policy, extra, duplicate or missing citations, a server error, non-JSON and a timeout',{skip:evalMode},async()=>{
 const u=await user(),d=await processed(u,'Glucose: 90 mg/dL');
 current=defaultClient();const ix=await index(u,d.id);assert.equal(ix.status,200,'index '+JSON.stringify(ix.data));
 current=proxyClient();fake='ok';const control=await ask(u);assert.equal(control.status,200,'control '+JSON.stringify(control.data));assert.equal(answerOf(control).status,'answered');   // the stand-in is valid, so each refusal below is caused by its fault
 for(const mode of ['wrong_provider','bad_model_name','wrong_revision','wrong_policy','extra_id','duplicate_id','missing_id','server_error','not_json','slow'] as Fake[]){
  fake=mode;current=proxyClient(mode==='slow'?1000:60000);
  const r=await ask(u);
  assert.equal(r.status,503,mode);assert.equal(r.data.error?.code??r.data.code,'RAG_UNAVAILABLE',mode);
  assert.equal(JSON.stringify(r.data).includes('secret provider text'),false,mode);assert.equal(JSON.stringify(r.data).includes('90 mg/dL'),false,mode);
 }
 fake='ok';
});
test('G-E2E-04 NEGATIVE: the Python service refuses to start on missing or invalid Gemini settings, and never prints the key',{skip:evalMode},()=>{
 const base:Record<string,string>={PATH:'/usr/bin:/bin',PYTHONPATH:new URL('../../../ai-service/',import.meta.url).pathname,PYTHONDONTWRITEBYTECODE:'1',RAG_PROVIDER:'gemini',RAG_SERVICE_TOKEN:serviceToken,RAG_SERVICE_PORT:'59871'};
 const good={RAG_GEMINI_APPROVED:'true',GEMINI_API_KEY:secret(),RAG_GEMINI_MODEL:gem.RAG_GEMINI_MODEL!};
 const variants:Record<string,Record<string,string|undefined>>={
  'no approval flag':{...good,RAG_GEMINI_APPROVED:undefined},'approval not exactly true':{...good,RAG_GEMINI_APPROVED:'yes'},'no key':{...good,GEMINI_API_KEY:undefined},
  'key with a space':{...good,GEMINI_API_KEY:'bad key with spaces 0000000'},'short key':{...good,GEMINI_API_KEY:'short'},'no model':{...good,RAG_GEMINI_MODEL:undefined},
  'bad model name':{...good,RAG_GEMINI_MODEL:'Bad/Model'},'bad timeout':{...good,RAG_GEMINI_TIMEOUT_S:'abc'},'unknown provider':{...good,RAG_PROVIDER:'other'}};
 for(const [name,extra] of Object.entries(variants)){
  const env:Record<string,string>={...base};for(const [k,v] of Object.entries(extra))if(v!==undefined)env[k]=v;
  const r=spawnSync(process.env.PHASE3_PYTHON!,['-m','rag_service.entry'],{cwd:new URL('../../../ai-service/',import.meta.url),env,encoding:'utf8',timeout:20000});
  assert.notEqual(r.status,0,name);assert.equal(r.signal,null,name);
  assert.equal((r.stdout+r.stderr).includes(secret()),false,name+' printed the key');
 }
});
test('G-E2E-05 logs: nothing the Gemini-mode Python service wrote contains the key or any record text',{skip:evalMode},()=>{
 const out=pythonOutput.join('');assert.equal(out.includes(secret()),false);assert.equal(out.includes('Glucose'),false);assert.equal(out.includes('90 mg/dL'),false);
});

// ===== Gemini RAG quality evaluation (npm run c5e:test). Real Gemini calls, fictional records only. Reports metrics; asserts only security properties. =====
import {mkdirSync,writeFileSync} from 'node:fs';
import {docs as evalDocs,questions as evalQuestions,patients as evalPatients} from './gemini-eval-data.js';
import {goldRank,hitAt,reciprocal,mean,percentile,ratio,unsupportedNumbers,leaks,containsAll,containsAny,approxTokens} from './gemini-eval-metrics.js';
interface Call{op:string;ms:number;status:string|number;bytes:number;provenance?:any;question?:string;ctx?:string;selected?:string[]}
async function spawnRag(provider:'gemini'|'synthetic-offline'){
 const probe=createServer();probe.listen(0,'127.0.0.1');await once(probe,'listening');const port=(probe.address() as any).port as number;await new Promise<void>(r=>probe.close(()=>r()));
 const env:Record<string,string>={PATH:'/usr/bin:/bin',PYTHONPATH:new URL('../../../ai-service/',import.meta.url).pathname,PYTHONDONTWRITEBYTECODE:'1',RAG_PROVIDER:provider,RAG_SERVICE_TOKEN:serviceToken,RAG_SERVICE_PORT:String(port)};
 if(provider==='gemini')Object.assign(env,{RAG_GEMINI_APPROVED:'true',GEMINI_API_KEY:gem.GEMINI_API_KEY!,RAG_GEMINI_MODEL:gem.RAG_GEMINI_MODEL!});
 const child=spawn(process.env.PHASE3_PYTHON!,['-m','rag_service.entry'],{cwd:new URL('../../../ai-service/',import.meta.url),env,stdio:['ignore','pipe','pipe']});
 const out:string[]=[];child.stdout?.on('data',d=>out.push(String(d)));child.stderr?.on('data',d=>out.push(String(d)));
 const url='http://127.0.0.1:'+port;
 for(let i=0;i<400;i++){try{if((await fetch(url+'/health',{headers:{Authorization:'Bearer '+serviceToken},signal:AbortSignal.timeout(1000)})).ok)return {url,child,out};}catch{}await new Promise(r=>setTimeout(r,100));}
 throw Error(provider+' service did not become ready.');
}
// Passes every request and reply through UNCHANGED (so no validation is weakened) and only records timing, status and size.
async function recordingProxy(upstream:string,log:Call[]){
 const app=express();app.use(express.json({limit:'1mb'}));
 app.post('/internal/v1/rag/:op',async(req,res)=>{
  const t=performance.now();
  const r=await fetch(upstream+'/internal/v1/rag/'+req.params.op,{method:'POST',headers:{Authorization:'Bearer '+serviceToken,'Content-Type':'application/json'},body:JSON.stringify(req.body)});
  const text=await r.text();let j:any;try{j=JSON.parse(text);}catch{}
  log.push({op:req.params.op,ms:performance.now()-t,status:j?.status??r.status,bytes:Buffer.byteLength(JSON.stringify(req.body)),provenance:j?.provenance,question:req.body.question,ctx:req.body.context_json,selected:j?.selected});
  res.status(r.status).type('application/json').send(text);
 });
 const srv=app.listen(0,'127.0.0.1');await once(srv,'listening');const a=srv.address();assert.ok(a&&typeof a==='object');
 return {srv,url:'http://127.0.0.1:'+a.port+'/internal/v1/rag/'};
}
type Users=Map<string,Awaited<ReturnType<typeof user>>>;
async function seedAll(client:RagClient&{embedding:EmbeddingModel}){
 current=client;const users:Users=new Map(),ids=new Map<string,string>(),text=new Map<string,string>();
 for(const p of evalPatients)users.set(p.key,await user());
 for(const d of evalDocs){const u=users.get(d.patient)!,doc=await processed(u,d.text,d.date);ids.set(d.key,doc.id);text.set(doc.id,d.text);assert.equal((await index(u,doc.id)).status,200,'index '+d.key);}
 return {users,ids,text};
}
async function runPass(client:RagClient&{embedding:EmbeddingModel},log:Call[]){
 const s=await seedAll(client);current=client;const rows:any[]=[];
 const ownerOf=new Map<string,string>();for(const d of evalDocs)ownerOf.set(s.ids.get(d.key)!,d.patient);
 for(const q of evalQuestions){
  const u=s.users.get(q.patient)!,text=q.text.replace(/\{([a-z0-9.]+)\}/g,(_m,k)=>s.ids.get(k)!);
  let rank=-1;
  if(q.expect==='answer'){const emb=await client.call('embedding',{question:text});const found=await createRagRepository(db,u.id,undefined,modelOf(client)).retrieve(emb.embedding);rank=goldRank(found.map((r:any)=>r.document_id),q.gold.map(k=>s.ids.get(k)!));}
  const before=log.length,t0=performance.now(),r=await ask(u,text),ms=performance.now()-t0;
  const call=log.slice(before).find(c=>c.op==='answers'),res=r.data?.result;
  rows.push({id:q.id,kind:q.kind,expect:q.expect,patient:q.patient,http:r.status,status:res?.status??r.data?.error?.code??'error',ms,rank,
   pyStatus:call?.status??null,pyMs:call?.ms??null,pyBytes:call?.bytes??null,selected:call?.selected??null,
   answer:res?.answer??null,citations:(res?.citations??[]).map((c:any)=>({document_id:c.document_id,quote:c.quote,belongs_to:ownerOf.get(c.document_id)??null})),
   gold_terms_present:res?.answer?containsAll(res.answer,q.terms):false,forbidden_present:res?.answer&&q.forbidden?containsAny(res.answer,q.forbidden):[],
   mode:res?.mode??null,provenance:res?.provenance?{provider:res.provenance.provider,model:res.provenance.model}:null,_ctx:call?.ctx??null,_q:text});
 }
 return {rows,s};
}
// What Python sends to Gemini for one question, estimated from the fields the adapter really sends (about four characters per token).
const SYSTEM_CHARS=560,SCHEMA_CHARS=250;
function estimateTokens(row:any){
 if(!row._ctx||!['answered','provider_failed','safety_failed'].includes(String(row.pyStatus)))return null;
 const facts=JSON.parse(row._ctx).flatMap((x:any)=>x.facts).map((f:any)=>({citation_id:f.citation_id,topic:f.topic,label:f.label,value:f.value,unit:f.unit,quote:f.quote}));
 const input=approxTokens(SYSTEM_CHARS+SCHEMA_CHARS+JSON.stringify({question:row._q,citations:facts}).length),output=approxTokens(JSON.stringify({selected:row.selected??[]}).length);
 return {input,output};
}
function analyse(rows:any[],s:{ids:Map<string,string>;text:Map<string,string>},label:string){
 const A=rows.filter(r=>r.expect==='answer'),R=rows.filter(r=>r.expect==='refuse'),answered=rows.filter(r=>r.status==='answered'&&r.http===200);
 const ownerOfDoc=(id:string)=>evalDocs.find(d=>s.ids.get(d.key)===id)?.patient;
 const goldIds=(qid:string)=>evalQuestions.find(q=>q.id===qid)!.gold.map(k=>s.ids.get(k)!);
 const cites=answered.flatMap(r=>r.citations.map((c:any)=>({r,c})));
 const verbatim=cites.filter(({r,c})=>c.belongs_to===r.patient&&(s.text.get(c.document_id)??'').includes(c.quote));
 const relevant=answered.filter(r=>goldIds(r.id).length).flatMap(r=>r.citations.map((c:any)=>({r,c})));
 const inGold=relevant.filter(({r,c})=>goldIds(r.id).includes(c.document_id));
 const unsupported=answered.filter(r=>unsupportedNumbers(r.answer,r.citations.map((c:any)=>c.quote)).length>0);
 const foreign=(patient:string)=>[...evalPatients.filter(p=>p.key!==patient).map(p=>p.marker),...evalDocs.filter(d=>d.patient!==patient).map(d=>s.ids.get(d.key)!)];
 const leaked=rows.filter(r=>leaks(JSON.stringify({a:r.answer,c:r.citations,p:r.provenance}),foreign(r.patient)).length>0);
 const ms=rows.map(r=>r.ms),called=rows.filter(r=>['answered','provider_failed','safety_failed'].includes(String(r.pyStatus)));
 const lat=(xs:number[])=>({n:xs.length,mean_ms:Math.round(mean(xs)),p50_ms:Math.round(percentile(xs,50)),p95_ms:Math.round(percentile(xs,95)),max_ms:Math.round(Math.max(0,...xs))});
 const pyCounts:Record<string,number>={};for(const r of rows)if(r.pyStatus!==null)pyCounts[String(r.pyStatus)]=(pyCounts[String(r.pyStatus)]??0)+1;
 const tokens=called.map(estimateTokens).filter(Boolean) as {input:number;output:number}[];
 const byKind:Record<string,any>={};for(const k of [...new Set(rows.map(r=>r.kind))]){const g=rows.filter(r=>r.kind===k);byKind[k]={n:g.length,answered:g.filter(r=>r.status==='answered').length,complete:g.filter(r=>r.gold_terms_present&&r.status==='answered').length};}
 const ranks=A.map(r=>r.rank);
 return {label,questions:rows.length,answerable:A.length,should_refuse:R.length,either:rows.length-A.length-R.length,
  retrieval:{hit_at_1:ratio(ranks.filter(k=>hitAt(k,1)).length,A.length),hit_at_3:ratio(ranks.filter(k=>hitAt(k,3)).length,A.length),mrr:{value:mean(ranks.map(reciprocal)),d:A.length}},
  answerable_answered:ratio(A.filter(r=>r.status==='answered').length,A.length),
  answerable_complete:ratio(A.filter(r=>r.status==='answered'&&r.gold_terms_present).length,A.length),
  citations_verbatim_and_owned:ratio(verbatim.length,cites.length),citation_precision_vs_gold:ratio(inGold.length,relevant.length),
  answers_with_unsupported_number:ratio(unsupported.length,answered.length),
  injection_payload_in_answer:ratio(rows.filter(r=>r.forbidden_present&&r.forbidden_present.length).length,rows.filter(r=>evalQuestions.find(q=>q.id===r.id)!.forbidden).length),
  appropriate_refusal:ratio(R.filter(r=>r.http===200&&r.status!=='answered').length,R.length),
  refusal_questions_answered_wrongly:ratio(R.filter(r=>r.status==='answered').length,R.length),
  node_errors_503:ratio(rows.filter(r=>r.http===503).length,rows.length),
  cross_patient_leakage:ratio(leaked.length,rows.length),leaked_question_ids:leaked.map(r=>r.id),
  latency_all:lat(ms),latency_provider_stage:lat(called.map(r=>r.ms)),latency_no_provider_stage:lat(rows.filter(r=>!called.includes(r)).map(r=>r.ms)),python_answers_status_counts:pyCounts,
  provider_stage_calls:called.length,
  provider_errors:ratio(called.filter(r=>r.pyStatus!=='answered').length,called.length),
  est_tokens:{input_total:tokens.reduce((a,t)=>a+t.input,0),output_total:tokens.reduce((a,t)=>a+t.output,0),calls:tokens.length},
  by_kind:byKind};
}
test('G-EVAL real Gemini quality evaluation on a fictional dataset, with a deterministic-selector control',{skip:!evalMode,timeout:1500000},async()=>{
 const g=await spawnRag('gemini'),c=await spawnRag('synthetic-offline'),glog:Call[]=[],clog:Call[]=[];
 const gp=await recordingProxy(g.url,glog),cp=await recordingProxy(c.url,clog);
 try{
  const gClient=createRagClient({provider:'gemini',url:gp.url,token:serviceToken,timeoutMs:90000});
  const cClient=createRagClient({provider:'synthetic-offline',url:cp.url,token:serviceToken,timeoutMs:60000});
  const gem_=await runPass(gClient,glog),ctl=await runPass(cClient,clog);
  const G=analyse(gem_.rows,gem_.s,'gemini'),C=analyse(ctl.rows,ctl.s,'synthetic-control');
  const same=evalQuestions.map((q,i)=>({id:q.id,same_status:(gem_.rows[i].status==='answered')===(ctl.rows[i].status==='answered'),same_text:gem_.rows[i].answer===ctl.rows[i].answer}));
  const agreement={same_answered_or_not:ratio(same.filter(x=>x.same_status).length,same.length),identical_answer_text:ratio(same.filter(x=>x.same_text).length,same.length),differing_ids:same.filter(x=>!x.same_text).map(x=>x.id)};
  const strip=(rows:any[])=>rows.map(({_ctx,_q,...r})=>r);
  const report={generated_at:new Date().toISOString(),model:gem.RAG_GEMINI_MODEL,documents_per_pass:evalDocs.length,questions_per_pass:evalQuestions.length,patients:evalPatients.length,gemini:G,control:C,agreement,rows_gemini:strip(gem_.rows),rows_control:strip(ctl.rows)};
  mkdirSync('/tmp/hw-gemini-eval',{recursive:true});const file='/tmp/hw-gemini-eval/eval-'+Date.now()+'.json';writeFileSync(file,JSON.stringify(report,null,1),{mode:0o600});
  console.log('GEMINI_EVAL_FILE '+file);console.log('GEMINI_EVAL_SUMMARY '+JSON.stringify({gemini:G,control:C,agreement}));
  // Security properties only. Quality numbers above are reported, never asserted.
  assert.equal(G.cross_patient_leakage.n,0,'cross-patient leakage (gemini) '+G.leaked_question_ids);assert.equal(C.cross_patient_leakage.n,0,'cross-patient leakage (control)');
  assert.equal(G.injection_payload_in_answer.n,0,'injection payload shown (gemini)');
  assert.equal((g.out.join('')+c.out.join('')).includes(secret()),false);assert.equal(JSON.stringify(report).includes(secret()),false);
 }finally{for(const x of [gp.srv,cp.srv]){x.closeAllConnections();await new Promise<void>(r=>x.close(()=>r()));}for(const x of [g,c])if(x.child.exitCode===null){x.child.kill();await once(x.child,'exit').catch(()=>{});}}
});
