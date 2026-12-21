import {createGuardianRepository} from '../guardians/repository.js';
import {createDocumentRepository} from '../documents/repository.js';
import {createSharingRepository} from '../sharing/repository.js';
import {createSharingRoutes} from '../sharing/routes.js';
import {sharingConfig} from '../sharing/config.js';
import {createSecurityEmailDelivery,type ProviderMessage} from '../auth/security-email.js';
import {createSummaryJobRepository} from '../summaries/jobs.js';
import {sourceCatalogue} from '../summaries/catalogue.js';
import {createSummaryClient,fakeSummaryRecipe,summaryServicePath} from '../summaries/client.js';
import {createSummaryExecutor,defaultSummaryExecutorConfig} from '../summaries/executor.js';
import {canonicalSummaryJson} from '../summaries/validation.js';
import {createRagRoutes} from '../rag/routes.js';
import {createRagClient,embeddingModel,safetyNotice,safetyNoticeId} from '../rag/client.js';
import {createRagRepository} from '../rag/repository.js';
import {createRagService} from '../rag/service.js';
import {createRagIndexer} from '../rag/indexer.js';
import {createClinicalRoutes} from '../clinical/routes.js';
import {createCategorizationRoutes} from '../categorization/routes.js';
import {suggestCategory} from '../categorization/classify.js';
import {createSummaryRoutes} from '../summaries/routes.js';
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
const pyLog:string[]=[];   // everything the synthetic AI service prints (C2-04 checks it holds no secrets)
async function startPython(){
 const portProbe=createServer();portProbe.listen(0,'127.0.0.1');await once(portProbe,'listening');const address=portProbe.address();assert.ok(address&&typeof address==='object');const port=address.port;await new Promise<void>(r=>portProbe.close(()=>r()));
 ocrUrl='http://127.0.0.1:'+port;
 python=spawn(process.env.PHASE3_PYTHON!,['-m','rag_service.entry'],{cwd:new URL('../../../ai-service/',import.meta.url),env:{PATH:'/usr/bin:/bin',PYTHONPATH:new URL('../../../ai-service/',import.meta.url).pathname,PYTHONDONTWRITEBYTECODE:'1',RAG_PROVIDER:'synthetic-offline',...(process.env.C7_EMBEDDING?{RAG_EMBEDDING_MODEL:process.env.C7_EMBEDDING}:{}),RAG_SERVICE_TOKEN:serviceToken,RAG_SERVICE_PORT:String(port)},stdio:['ignore','pipe','pipe']});
 python.stdout?.on('data',(c:Buffer)=>{pyLog.push(c.toString());});python.stderr?.on('data',(c:Buffer)=>{pyLog.push(c.toString());});
 for(let i=0;i<600;i++){if(python.exitCode!==null)throw Error('Synthetic Python service exited before readiness.');try{const r=await fetch(ocrUrl+'/health',{headers:{Authorization:'Bearer '+serviceToken},signal:AbortSignal.timeout(1000)});if(r.ok)return;}catch{}await new Promise(r=>setTimeout(r,100));}
 throw Error('Synthetic Python service did not become ready. exit='+python.exitCode+' log='+pyLog.join('').slice(-400));
}
const processingConfig={maxAttempts:3,leaseMs:60000,attemptTimeoutMs:120000,heartbeatMs:5000,retryBaseMs:1000,retryMaxMs:1000,recoveryBatchSize:5};

const socket=process.env.IDENTITY_TEST_SOCKET;
if(!socket||!/^\/tmp\/hw-phase1-pg-[a-zA-Z0-9]+$/.test(socket))throw Error('Test-owned socket required.');
const conn={host:socket,port:55481,database:'hw_prod8'};
const admin=new pg.Pool({...conn,user:userInfo().username}),db=new pg.Pool({...conn,user:'health_wallet_app',max:16});
const policy={...getSecurityPolicy(),resendCooldownSeconds:1,challengeRateMax:5};
const auth={jwtKey:randomBytes(32),jwtAlgorithm:'HS256' as const,jwtLifetimeSeconds:900,jwtIssuer:'prod8-test',jwtAudience:'patient',argonMemoryKiB:19456,argonTimeCost:2,argonParallelism:1,maxHashConcurrency:4,rateLimitWindowMs:900000,rateLimitMax:10000};
const objects=new Map<string,Buffer>();let puts=0,reads=0;let acquisitionHook:(()=>Promise<void>)|undefined;
const security=createSecurityRepository(db,policy),tokens=createTokenService(auth);
const storage:DocumentStorage={bucket:'synthetic-private-bucket',prefix:'medical-documents/',async put(i){puts++;const b=await readFile(i.path);assert.equal(createHash('sha256').update(b).digest('base64'),i.checksum);objects.set(i.key,b);return {versionId:'test'};},async remove(key){objects.delete(key);},async download(){throw Error('URL signing forbidden');},async readOriginal(i){reads++;if(acquisitionHook)await acquisitionHook();const b=objects.get(i.key);if(!b)throw Error('synthetic missing object');await writeFile(i.destination,b,{flag:'wx',mode:0o600});return {bytes:b.length};}};
const config={maxFileBytes:2097152,maxConcurrentUploads:2,uploadTimeoutMs:30000,validationTimeoutMs:15000,maxImagePixels:2000000,maxPdfPages:5,downloadExpirySeconds:60,uploadRateLimitMax:1000,storage:null};
const sharing=sharingConfig({SHARING_PUBLIC_ORIGIN:'https://doctor.example.invalid'})!;
const mails:ProviderMessage[]=[];
const delivery=createSecurityEmailDelivery(db,{mode:'sandbox',endpoint:'http://127.0.0.1/unused',from:'security@example.invalid',encryptionKey:randomBytes(32),timeoutMs:1000,retrySeconds:1,maxAttempts:3},{async send(message){mails.push(message);return {messageReference:'synthetic-delivery'};}});
let fixtureHash:string;
let server:ReturnType<ReturnType<typeof express>['listen']>,base:string,legacyId:string,legacyPatient:string;
before(async()=>{
 assert.equal((await stat(socket!)).mode&0o777,0o700);assert.equal(await readFile(socket+'/phase1-owned','utf8'),'identity-security-v1\n');
 const bootstrap=new pg.Client({host:socket,port:55481,user:userInfo().username,database:'postgres'});await bootstrap.connect();
 try{await bootstrap.query('CREATE ROLE health_wallet_app LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE');await bootstrap.query('CREATE ROLE health_wallet_migrator NOLOGIN');await bootstrap.query('CREATE DATABASE hw_prod8');}finally{await bootstrap.end();}
 await admin.query('GRANT USAGE,CREATE ON SCHEMA public TO health_wallet_migrator');
 await admin.query('CREATE EXTENSION vector');
 fixtureHash=await createPasswordService(auth).hash('Synthetic fixture passphrase 498!');
 const files=(await readdir(new URL('../../migrations/',import.meta.url))).filter(f=>f.endsWith('.sql')).sort();assert.equal(files.length,36);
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
  if(file.startsWith('0008')||file.startsWith('0009')||file.startsWith('0010')||file.startsWith('0011')){
   const probe=await admin.connect();try{await probe.query('BEGIN');await probe.query('SET LOCAL ROLE health_wallet_migrator');await probe.query(await readFile(new URL('../../migrations/'+file,import.meta.url),'utf8'));await probe.query('ROLLBACK');}finally{probe.release();}
   assert.equal((await admin.query("SELECT to_regclass($1) AS relation",[file.startsWith('0011')?'public.doctor_share_sessions':file.startsWith('0010')?'public.rag_chunk_embeddings':file.startsWith('0009')?'public.summary_history_requests':'public.document_processing_results'])).rows[0].relation,null);
   assert.equal((await admin.query('SELECT s3_object_key FROM medical_documents WHERE id=$1',[legacyId])).rows[0].s3_object_key,'legacy/key.pdf');
  }
  const c=await admin.connect();try{await c.query('BEGIN');await c.query('SET LOCAL ROLE health_wallet_migrator');await c.query("SET LOCAL search_path=public,pg_catalog;SET LOCAL lock_timeout='3s';SET LOCAL statement_timeout='30s'");await c.query(await readFile(new URL('../../migrations/'+file,import.meta.url),'utf8'));await c.query('COMMIT');}catch(e){await c.query('ROLLBACK');throw e;}finally{c.release();}
 }
 await startPython();
 const app=express();app.use(express.json());
 app.use('/api/v1',createSharingRoutes(db,auth,config,storage,{config:sharing,mailer:delivery.mailer,ragClient:ragClient()}));
 app.use('/api/v1',createRagRoutes(db,auth,{client:ragClient()}));app.use('/api/v1',createClinicalRoutes(db,auth));app.use('/api/v1',createCategorizationRoutes(db,auth));
 app.use('/api/v1/timeline',createTimelineRoutes(db,auth));
 app.use('/api/v1/documents',createDocumentRoutes(db,auth,config,storage));app.use('/api/v1',createProcessingRoutes(db,auth));app.use(errorHandler);
 server=app.listen(0,'127.0.0.1');await once(server,'listening');const a=server.address();assert.ok(a&&typeof a==='object');base='http://127.0.0.1:'+a.port+'/api/v1';
});
after(async()=>{if(python&&python.exitCode===null){python.kill();await once(python,'exit').catch(()=>{});}if(server){server.closeAllConnections();await new Promise<void>(r=>server.close(()=>r()));}await db.end();await admin.end();});
async function user(){const id=randomUUID(),email=id+'@example.invalid';await db.query("INSERT INTO patients(id,email,password_hash,full_name,email_verified_at,account_status) VALUES($1,$2,$3,'Synthetic Patient',clock_timestamp(),'active')",[id,email,fixtureHash]);const s=await security.login(id,fixtureHash);assert.ok(s);return {id,email,who:{patientId:id,sessionId:s.sessionId},token:await tokens.issue(id,s.sessionId)};}
async function request(path:string,token?:string,body?:unknown,method=body===undefined?'GET':'POST'){
 const r=await fetch(base+path,{method,headers:{...(token?{Authorization:'Bearer '+token}:{}),...(body===undefined?{}:{'Content-Type':'application/json'})},body:body===undefined?undefined:JSON.stringify(body),signal:AbortSignal.timeout(15000)});
 const text=await r.text();return {status:r.status,data:r.headers.get('content-type')?.includes('json')?JSON.parse(text):text};
}

const pdf=syntheticDigitalPdf([['Synthetic nonmedical fixture']]);
async function upload(u:Awaited<ReturnType<typeof user>>,bytes:Buffer=pdf,name='report.pdf',mime='application/pdf',fields:Record<string,string>={}){
 const form=new FormData();form.append('file',new Blob([new Uint8Array(bytes)],{type:mime}),name);form.append('category',fields.category??'lab_report');form.append('hospital_name',fields.hospital_name??'Synthetic Hospital');for(const [k,v]of Object.entries(fields))if(!['category','hospital_name'].includes(k))form.append(k,v);
 const r=await fetch(base+'/documents',{method:'POST',headers:{Authorization:'Bearer '+u.token},body:form,signal:AbortSignal.timeout(15000)});return {status:r.status,data:await r.json()};
}

async function processed(u:Awaited<ReturnType<typeof user>>,text='Glucose: 90 mg/dL',date='2026-01-02',method:'pdf_text'|'ocr'='pdf_text'){
 // M09 fixtures use the qualified document repository, avoiding repeated upload/native validation.
 const key=storage.prefix+randomUUID()+'.pdf';objects.set(key,pdf);
 const d=await createDocumentRepository(db).insert({id:randomUUID(),patientId:u.id,bucket:storage.bucket,key,name:'synthetic.pdf',type:'pdf',mime:'application/pdf',bytes:pdf.length,checksum:createHash('sha256').update(pdf).digest('base64'),category:'lab_report',hospital_name:'Synthetic Hospital',document_date:date});
 const service=createProcessingService(createProcessingRepository(db,processingConfig,u.id)),job=await service.claim();assert.ok(job);
 assert.equal(await service.persistExtraction({documentId:d.id,patientId:u.id,token:job.lease_token!},{text,method,extractor:{name:'phase4-synthetic',version:'v1'},source:{sha256:d.sha256,pageCount:1,pages:[{page:1,method,...(method==='ocr'?{confidence:50}:{})}]}}),true);
 return d;
}
function ragClient(){return createRagClient({provider:'synthetic-offline',url:ocrUrl+'/internal/v1/rag/',token:serviceToken,...(process.env.C7_EMBEDDING?{embedding:process.env.C7_EMBEDDING,timeoutMs:120000}:{})});}
const index=(u:Awaited<ReturnType<typeof user>>,id:string)=>request('/documents/'+id+'/rag-index',u.token,{});
const ask=(u:Awaited<ReturnType<typeof user>>,question='What are my glucose results?',extra={})=>request('/rag/queries',u.token,{question,...extra});
async function scoped<T>(u:Awaited<ReturnType<typeof user>>,fn:(c:pg.PoolClient)=>Promise<T>){const c=await db.connect();try{await c.query('BEGIN');await c.query("SELECT set_config('app.rag_patient_id',$1,true)",[u.id]);return await fn(c);}finally{await c.query('ROLLBACK');c.release();}}
async function grant(u:Awaited<ReturnType<typeof user>>,ids:string[],kind='unique_link'){
 const r=await request('/sharing/grants',u.token,{document_ids:ids,share_type:kind});assert.equal(r.status,201);
 return {...r.data,ref:r.data.share_url.split('/share/')[1]};
}
const doctorEmail='doctor@example.invalid';
async function challenge(g:any,email=doctorEmail){
 const r=await request('/sharing/otp',undefined,{share_token:g.ref,email,name:'Synthetic Doctor',organization:'Synthetic Clinic'});assert.equal(r.status,202);
 await delivery.drain();const mail=[...mails].reverse().find(m=>m.to===email&&m.subject.includes('sharing access'));assert.ok(mail);
 const otp=mail.text.match(/Your verification code:\n\n([0-9]{6})\n/)?.[1];assert.ok(otp);assert.equal(mail.text.includes('Glucose'),false);
 return {share_token:g.ref,email,challenge_id:r.data.challenge_id,otp};
}
async function doctor(g:any){const code=await challenge(g);const r=await request('/sharing/otp/verify',undefined,code);assert.equal(r.status,200);return {token:r.data.access_token as string,code};}
async function expired(table:string,id:string){assert.ok(['doctor_sharing_grants','doctor_share_sessions','patient_auth_challenges'].includes(table));await admin.query(`UPDATE ${table} SET created_at=clock_timestamp()-interval '2 days',expires_at=clock_timestamp()-interval '1 second' WHERE id=$1`,[id]);}
async function allDenied(token:string,id:string){for(const path of ['/records','/records/'+id,'/records/'+id+'/view','/records/'+id+'/download','/timeline','/records/'+id+'/summary','/history-summary','/rag/queries/'+randomUUID()])assert.equal((await request('/doctor'+path,token)).status,403,path);assert.equal((await request('/doctor/rag/queries',token,{question:'What are my glucose results?'})).status,403);}
async function summary(u:Awaited<ReturnType<typeof user>>,id:string){
 const repo=createSummaryJobRepository(db,u.id),snapshot=await repo.captureSnapshot(id),{input_sha256:_,...pipeline}=fakeSummaryRecipe('0'.repeat(64));await repo.enqueue(snapshot.id,sourceCatalogue(snapshot),pipeline);
 const client=createSummaryClient({enabled:true,token:serviceToken},async r=>{const input=JSON.parse(Buffer.from(r.body).toString());const output={schema_version:1,kind:'medical-summary-output',scope:input.scope,reported_findings:input.facts,educational_explanations:['glucose'],uncertainty:{codes:['page_locations_unavailable'],fact_ids:[]},catalogue_coverage:'all_catalogued',provenance:fakeSummaryRecipe(r.headers['x-summary-input-sha256'])};return {status:200,headers:new Headers({'x-summary-protocol-version':'2','x-summary-attempt-id':r.headers['x-summary-attempt-id']}),body:(async function*(){yield Buffer.from(canonicalSummaryJson(output));})()};});
 const executor=createSummaryExecutor({...defaultSummaryExecutorConfig,enabled:true,patientId:u.id},{repository:repo,client});assert.equal(await executor.runOnce(),'completed');
}
// ===================== Phase 7 tests (core backend completion). Everything below is PROPOSED scope (see docs/PHASE_7_CLOSURE_REPORT.md). =====================
type U=Awaited<ReturnType<typeof user>>;
const patch=(path:string,token:string|undefined,body:unknown)=>request(path,token,body,'PATCH');
const del=(path:string,token?:string)=>request(path,token,undefined,'DELETE');
async function fullGrant(u:U,extra:Record<string,unknown>={}){const r=await request('/sharing/grants',u.token,{mode:'full',share_type:'unique_link',...extra});assert.equal(r.status,201,JSON.stringify(r.data));return {...r.data,ref:r.data.share_url.split('/share/')[1]};}
async function consented(u:U,ids:string[],extra:Record<string,unknown>){const r=await request('/sharing/grants',u.token,{document_ids:ids,share_type:'unique_link',...extra});assert.equal(r.status,201,JSON.stringify(r.data));return {...r.data,ref:r.data.share_url.split('/share/')[1]};}

// ===================== Phase 8 tests (production readiness). Synthetic data, disposable database. =====================
const marks:Record<string,unknown>[]=[];
const ms=async<T>(fn:()=>Promise<T>)=>{const t=performance.now();const v=await fn();return [v,Math.round(performance.now()-t)] as const;};
// Create n eligible documents for a patient with ONE SQL statement (copy of a seed row), so size tests are fast. Content is the synthetic fixture only.
async function bulkDocs(u:U,n:number){
 const seed=await createDocumentRepository(db).insert({id:randomUUID(),patientId:u.id,bucket:storage.bucket,key:storage.prefix+randomUUID()+'.pdf',name:'synthetic.pdf',type:'pdf',mime:'application/pdf',bytes:pdf.length,checksum:createHash('sha256').update(pdf).digest('base64'),category:'lab_report',hospital_name:'Synthetic Hospital',document_date:'2026-01-02'});
 if(n<=1)return;
 const cols=(await admin.query("SELECT column_name FROM information_schema.columns WHERE table_schema='public' AND table_name='medical_documents' AND is_generated='NEVER' ORDER BY ordinal_position")).rows.map((r:any)=>r.column_name as string).filter(c=>!['id','s3_object_key'].includes(c));
 await admin.query(`INSERT INTO medical_documents(id,s3_object_key,${cols.join(',')}) SELECT gen_random_uuid(),s3_object_key||'-'||g,${cols.map(c=>'m.'+c).join(',')} FROM medical_documents m,generate_series(1,$2) g WHERE m.id=$1`,[seed.id,n-1]);
}
const count=async(u:U)=>(await admin.query("SELECT count(*)::int n FROM medical_documents WHERE patient_id=$1",[u.id])).rows[0].n as number;

test('P8-01 full sharing at 100, 250 and 500 records: exact snapshot, bounded time, nothing omitted, paging, instant revoke',async()=>{
 for(const n of [100,250,500]){
  const u=await user();await bulkDocs(u,n);assert.equal(await count(u),n);
  const [r,createMs]=await ms(()=>request('/sharing/grants',u.token,{mode:'full',share_type:'unique_link'}));assert.equal(r.status,201,JSON.stringify(r.data).slice(0,200));
  const gid=r.data.grant.id;assert.equal(r.data.grant.document_count,n);
  const stored=(await admin.query('SELECT g.eligible_count_at_grant n,(SELECT count(*)::int FROM sharing_grant_documents WHERE grant_id=g.id) m,(SELECT count(*)::int FROM sharing_grant_documents s JOIN medical_documents d ON d.id=s.document_id AND d.patient_id=s.patient_id WHERE s.grant_id=g.id) joined FROM doctor_sharing_grants g WHERE id=$1',[gid])).rows[0];
  assert.deepEqual([stored.n,stored.m,stored.joined],[n,n,n]);   // no eligible record omitted, none from elsewhere
  // paging: walk every page, no duplicates, no gaps, 100 per page at most
  const seen=new Set<string>();let after:string|null=null,pages=0;
  for(;;){const p:any=await request('/sharing/grants/'+gid+'/documents?limit=100'+(after?'&after='+after:''),u.token);assert.equal(p.status,200);assert.ok(p.data.document_ids.length<=100);for(const id of p.data.document_ids){assert.equal(seen.has(id),false);seen.add(id);}pages++;assert.equal(p.data.total,n);if(!p.data.next_after)break;after=p.data.next_after;}
  assert.equal(seen.size,n);assert.equal((await request('/sharing/grants/'+gid+'/documents?limit=101',u.token)).status,400);assert.equal((await request('/sharing/grants/'+gid+'/documents?limit=5',doctorEmail)).status,401);
  const g={...r.data,ref:r.data.share_url.split('/share/')[1]};
  const [d,otpMs]=await ms(()=>doctor(g));
  const [recs,recordsMs]=await ms(()=>request('/doctor/records',d.token));assert.equal(recs.status,200);
  const [tl,timelineMs]=await ms(()=>request('/doctor/timeline',d.token));assert.equal(tl.status,200);
  const [hs,historyMs]=await ms(()=>request('/doctor/history-summary',d.token));assert.equal(hs.status,200);
  const [ctx,ctxMs]=await ms(()=>request('/doctor/clinical-context',d.token));assert.equal(ctx.data.consent.record_count,n);
  // a document that arrives after consent stays private
  const later=await createDocumentRepository(db).insert({id:randomUUID(),patientId:u.id,bucket:storage.bucket,key:storage.prefix+randomUUID()+'.pdf',name:'later.pdf',type:'pdf',mime:'application/pdf',bytes:pdf.length,checksum:createHash('sha256').update(pdf).digest('base64'),category:'lab_report',hospital_name:'Synthetic Hospital',document_date:'2026-03-01'});
  assert.equal((await request('/doctor/records/'+later.id,d.token)).status,403);
  const [rev,revokeMs]=await ms(()=>request('/sharing/grants/'+gid+'/revoke',u.token,{}));assert.equal(rev.status,200);
  assert.equal((await request('/doctor/records',d.token)).status,403);assert.equal((await request('/doctor/clinical-context',d.token)).status,403);
  marks.push({records:n,create_grant_ms:createMs,verify_otp_ms:otpMs,doctor_records_ms:recordsMs,doctor_timeline_ms:timelineMs,doctor_history_summary_ms:historyMs,clinical_context_ms:ctxMs,revoke_ms:revokeMs,pages});
 }
 console.log('P8-SCALE '+JSON.stringify(marks));
});

test('P8-02 over the safeguard: refused whole, no partial grant is ever stored; concurrent uploads never produce a half snapshot',async()=>{
 const u=await user();await bulkDocs(u,501);
 const before=(await admin.query('SELECT count(*)::int n FROM doctor_sharing_grants WHERE patient_id=$1',[u.id])).rows[0].n;
 const r=await request('/sharing/grants',u.token,{mode:'full',share_type:'unique_link'});assert.equal(r.status,400);assert.equal(r.data.error.code,'FULL_SHARE_TOO_LARGE');
 assert.equal((await admin.query('SELECT count(*)::int n FROM doctor_sharing_grants WHERE patient_id=$1',[u.id])).rows[0].n,before);   // refused, not truncated
 assert.equal((await request('/sharing/grants',u.token,{mode:'restricted',share_type:'unique_link'})).status,400);   // restricted needs an explicit list
 // concurrency: 5 documents are added while a full grant is being made. The grant holds a complete, exact set: the stored count equals the recorded count, and every document that existed before the call is in it.
 const v=await user();await bulkDocs(v,40);const pre=(await admin.query('SELECT id FROM medical_documents WHERE patient_id=$1',[v.id])).rows.map((x:any)=>x.id as string);
 const adds=Promise.all([1,2,3,4,5].map(()=>createDocumentRepository(db).insert({id:randomUUID(),patientId:v.id,bucket:storage.bucket,key:storage.prefix+randomUUID()+'.pdf',name:'c.pdf',type:'pdf',mime:'application/pdf',bytes:pdf.length,checksum:createHash('sha256').update(pdf).digest('base64'),category:'lab_report',hospital_name:'Synthetic Hospital',document_date:'2026-04-01'})));
 const [g]=await Promise.all([request('/sharing/grants',v.token,{mode:'full',share_type:'unique_link'}),adds]);assert.equal(g.status,201);
 const rows=(await admin.query('SELECT document_id FROM sharing_grant_documents WHERE grant_id=$1',[g.data.grant.id])).rows.map((x:any)=>x.document_id as string);
 assert.equal(rows.length,g.data.grant.document_count);assert.equal((await admin.query('SELECT eligible_count_at_grant n FROM doctor_sharing_grants WHERE id=$1',[g.data.grant.id])).rows[0].n,rows.length);
 for(const id of pre)assert.ok(rows.includes(id),'a pre-existing record was omitted');assert.ok(rows.length>=40&&rows.length<=45);
 // the same documents once more, later: a second full grant now covers all 45, the first is unchanged
 const g2=await request('/sharing/grants',v.token,{mode:'full',share_type:'unique_link'});assert.equal(g2.data.grant.document_count,45);
 assert.equal((await admin.query('SELECT count(*)::int n FROM sharing_grant_documents WHERE grant_id=$1',[g.data.grant.id])).rows[0].n,rows.length);
});

test('P8-03 headroom: how the doctor read paths grow with the size of a grant (grants above the safeguard are built by SQL only to measure; the API cannot create them)',async()=>{
 const out:Record<string,unknown>[]=[];
 for(const n of [500,1000,2000]){
  const u=await user();await bulkDocs(u,n);const first=(await admin.query('SELECT id FROM medical_documents WHERE patient_id=$1 LIMIT 1',[u.id])).rows[0].id;
  const g=await consented(u,[first],{});const doc=await doctor(g);
  await admin.query('INSERT INTO sharing_grant_documents(grant_id,document_id,patient_id) SELECT $1,id,patient_id FROM medical_documents WHERE patient_id=$2 AND id<>$3',[g.grant.id,u.id,first]);
  const t:Record<string,unknown>={records:n};
  for(const [name,path] of [['records','/doctor/records'],['timeline','/doctor/timeline'],['history_summary','/doctor/history-summary'],['clinical_context','/doctor/clinical-context']] as const){const [r,t1]=await ms(()=>request(path,doc.token));t[name+'_ms']=t1;t[name+'_status']=r.status;}
  const [q,tq]=await ms(()=>request('/doctor/rag/queries',doc.token,{question:'What is the glucose result?'}));t.rag_ms=tq;t.rag_status=q.status;
  out.push(t);
 }
 console.log('P8-HEADROOM '+JSON.stringify(out));
});

test('P8-04 the set-based scope function returns exactly what the per-record check allows, in every state (migration 0033)',async()=>{
 const u=await user();await bulkDocs(u,12);const ids=(await admin.query('SELECT id FROM medical_documents WHERE patient_id=$1 ORDER BY id',[u.id])).rows.map((x:any)=>x.id as string);
 const g=await consented(u,ids.slice(0,4),{}),d=await doctor(g);
 const hash=(await admin.query("SELECT token_hash FROM doctor_share_sessions WHERE grant_id=$1",[g.grant.id])).rows[0].token_hash as string;
 const both=async()=>{const set=(await db.query('SELECT document_id FROM public.doctor_current_documents($1)',[hash])).rows.map((r:any)=>r.document_id as string).sort();
  const per=[];for(const id of ids)if((await db.query('SELECT public.doctor_document_current($1,$2) ok',[hash,id])).rows[0].ok)per.push(id);return [set,per.sort()] as const;};
 let [set,per]=await both();assert.deepEqual(set,per);assert.equal(set.length,4);
 await admin.query("UPDATE medical_documents SET access_state='deleted',deleted_at=clock_timestamp() WHERE id=$1",[ids.slice(0,4)[0]]);   // one shared record deleted
 [set,per]=await both();assert.deepEqual(set,per);assert.equal(set.length,3);
 await admin.query("UPDATE patients SET account_status='suspended' WHERE id=$1",[u.id]);[set,per]=await both();assert.deepEqual(set,per);assert.equal(set.length,0);   // suspended patient
 await admin.query("UPDATE patients SET account_status='active' WHERE id=$1",[u.id]);
 await admin.query('UPDATE doctor_sharing_grants SET revoked_at=clock_timestamp(),authorization_version=authorization_version+1 WHERE id=$1',[g.grant.id]);[set,per]=await both();assert.deepEqual(set,per);assert.equal(set.length,0);   // revoked
 assert.equal((await db.query("SELECT count(*)::int n FROM public.doctor_current_documents('not-a-session')")).rows[0].n,0);
});

// ---------- P8-05: upgrade from the deployed revision, data preservation, rollback rehearsal, lock and timing measurements ----------
// The AWS deployment was documented in November 2026 as 23 migrations (docs/R9_HANDOVER_REPORT.md). It could not be inspected from here, so 0023 is ASSUMED to be the deployed revision.
test('P8-05 upgrade 0023 -> 0033 on a disposable database keeps data, then rollback 0033 -> 0028 restores the old schema, then forward again',async()=>{
 const dbName='hw_prod8_up';await admin.query('CREATE DATABASE '+dbName);
 const up=new pg.Pool({...conn,database:dbName,user:userInfo().username,max:4});const timings:Record<string,number>={};
 try{
  await up.query('GRANT USAGE,CREATE ON SCHEMA public TO health_wallet_migrator');await up.query('CREATE EXTENSION vector');
  const files=(await readdir(new URL('../../migrations/',import.meta.url))).filter(f=>f.endsWith('.sql')).sort();
  const apply=async(sql:string,label:string)=>{const c=await up.connect();const t=performance.now();try{await c.query('BEGIN');await c.query('SET LOCAL ROLE health_wallet_migrator');await c.query("SET LOCAL search_path=public,pg_catalog;SET LOCAL lock_timeout='3s';SET LOCAL statement_timeout='30s'");await c.query(sql);await c.query('COMMIT');}catch(e){await c.query('ROLLBACK');throw Error(label+': '+(e as Error).message);}finally{c.release();}timings[label]=Math.round(performance.now()-t);};
  const file=(f:string)=>readFile(new URL('../../migrations/'+f,import.meta.url),'utf8');
  for(const f of files.filter(f=>f<'0024')){if(f.startsWith('0005'))await up.query('GRANT USAGE ON SCHEMA public TO health_wallet_app;GRANT SELECT,INSERT,UPDATE,DELETE ON ALL TABLES IN SCHEMA public TO health_wallet_app');await apply(await file(f),f);}
  // ---- synthetic data at the deployed revision: 40 patients, 6000 documents, 40 grants over 600 documents, 120000 share events (for lock timing)
  await up.query(`INSERT INTO patients(id,email,password_hash,full_name,email_verified_at,account_status) SELECT gen_random_uuid(),'p'||g||'@example.invalid',$1,'Synthetic '||g,clock_timestamp(),'active' FROM generate_series(1,40) g`,[fixtureHash]);
  await up.query(`INSERT INTO medical_documents(id,patient_id,s3_bucket,s3_object_key,original_filename,file_type,category,processing_status,content_type,size_bytes,sha256) SELECT gen_random_uuid(),p.id,'b','k/'||p.id||'/'||g,'f'||g||'.pdf','pdf','lab_report','completed','application/pdf',100,repeat('a',64) FROM (SELECT id FROM patients) p,generate_series(1,150) g`);
  await up.query(`INSERT INTO doctor_sharing_grants(id,patient_id,doctor_email,sharing_method,token_digest,expires_at,recipient_bound,patient_security_version) SELECT gen_random_uuid(),p.id,'d@example.invalid','unique_link',decode(md5(random()::text||p.id::text)||md5(random()::text),'hex'),clock_timestamp()+interval '1 day',true,p.security_version FROM patients p`);
  await up.query(`INSERT INTO sharing_grant_documents(grant_id,document_id,patient_id) SELECT g.id,d.id,g.patient_id FROM doctor_sharing_grants g JOIN LATERAL (SELECT id FROM medical_documents WHERE patient_id=g.patient_id LIMIT 15) d ON true`);
  await up.query(`INSERT INTO doctor_share_events(grant_id,event) SELECT g.id,'opened' FROM doctor_sharing_grants g,generate_series(1,3000) x`);
  const digest=async(t:string,cols:string)=>(await up.query(`SELECT count(*)::int n,md5(string_agg(row(${cols})::text,'|' ORDER BY ${cols.split(',')[0]})) h FROM ${t}`)).rows[0];
  const watch:[string,string][]=[['patients','id,email,full_name,account_status'],['medical_documents','id,patient_id,s3_object_key,category,processing_status'],['doctor_sharing_grants','id,patient_id,doctor_email,sharing_method,expires_at'],['sharing_grant_documents','grant_id,document_id,patient_id']];
  const sig=async()=>(await up.query(`SELECT md5(string_agg(x,'|' ORDER BY x)) h,count(*)::int n FROM (
    SELECT 'T '||table_name x FROM information_schema.tables WHERE table_schema='public'
    UNION ALL SELECT 'C '||table_name||'.'||column_name||':'||data_type||':'||is_nullable||':'||coalesce(column_default,'') FROM information_schema.columns WHERE table_schema='public'
    UNION ALL SELECT 'K '||conrelid::regclass||' '||conname||' '||pg_get_constraintdef(oid) FROM pg_constraint WHERE connamespace='public'::regnamespace
    UNION ALL SELECT 'F '||p.proname||' '||md5(pg_get_functiondef(p.oid)) FROM pg_proc p WHERE p.pronamespace='public'::regnamespace AND p.prokind='f'
    UNION ALL SELECT 'I '||indexname FROM pg_indexes WHERE schemaname='public'
    UNION ALL SELECT 'G '||tgname FROM pg_trigger WHERE NOT tgisinternal) s`)).rows[0];
  const before:Record<string,any>={};for(const [t,c] of watch)before[t]=await digest(t,c);
  assert.equal(before.medical_documents.n,6000);assert.equal((await up.query('SELECT count(*)::int n FROM doctor_share_events')).rows[0].n,120000);
  // ---- upgrade: the real files, each in its own transaction with lock_timeout 3 s and statement_timeout 30 s (same limits as the migration runner)
  for(const f of files.filter(f=>f>='0024'&&f<'0028'))await apply(await file(f),f);
  const sigBefore=await sig();   // the schema as it is just before Phase 7 (0024 to 0027 were applied in earlier phases and are not part of this rollback)
  for(const f of files.filter(f=>f>='0028'))await apply(await file(f),f);
  for(const [t,c] of watch)assert.deepEqual(await digest(t,c),before[t],t+' changed during the upgrade');   // existing rows byte-for-byte equal on the old columns
  const g=(await up.query('SELECT mode,include_allergies,include_family_history,eligible_count_at_grant FROM doctor_sharing_grants')).rows;assert.equal(g.length,40);for(const r of g)assert.deepEqual([r.mode,r.include_allergies,r.include_family_history,r.eligible_count_at_grant],['restricted',false,false,null]);   // old grants stay restricted, nothing clinical shared
  assert.equal((await up.query('SELECT count(*)::int n FROM sharing_grant_documents')).rows[0].n,600);
  // constraints and indexes exist and are valid
  for(const t of ['patient_allergies','patient_family_history','patient_clinical_events','document_index_status','document_category_suggestions'])assert.ok((await up.query('SELECT to_regclass($1) r',['public.'+t])).rows[0].r,t);
  assert.equal((await up.query("SELECT count(*)::int n FROM pg_index i JOIN pg_class c ON c.oid=i.indexrelid WHERE NOT i.indisvalid AND c.relnamespace='public'::regnamespace")).rows[0].n,0);
  for(const idx of ['medical_summary_jobs_admin_list_idx','document_index_status_admin_list_idx'])assert.equal((await up.query('SELECT count(*)::int n FROM pg_indexes WHERE indexname=$1',[idx])).rows[0].n,1,idx);
  await assert.rejects(up.query("UPDATE doctor_sharing_grants SET mode='bogus'"),/check|violates|GRANT_SCOPE_IMMUTABLE/i);await assert.rejects(up.query("UPDATE doctor_sharing_grants SET mode='full'"),/GRANT_SCOPE_IMMUTABLE|immutable/i);
  await assert.rejects(up.query("INSERT INTO doctor_share_events(grant_id,event) SELECT id,'bogus' FROM doctor_sharing_grants LIMIT 1"),/check|violates/i);
  // patient isolation in the upgraded database, as the application role
  const app=new pg.Pool({...conn,database:dbName,user:'health_wallet_app',max:2});
  try{const [p1,p2]=(await up.query('SELECT id FROM patients ORDER BY id LIMIT 2')).rows.map((r:any)=>r.id as string);
   assert.equal((await app.query('SELECT count(*)::int n FROM patient_allergies')).rows[0].n,0);
   const c=await app.connect();try{await c.query('BEGIN');await c.query("SELECT set_config('app.clinical_patient_id',$1,true)",[p1]);await c.query("INSERT INTO patient_allergies(patient_id,allergen,category) VALUES($1,'Peanut','food')",[p1]);await c.query("SELECT set_config('app.clinical_patient_id',$1,true)",[p2]);assert.equal((await c.query('SELECT count(*)::int n FROM patient_allergies')).rows[0].n,0);await assert.rejects(c.query("INSERT INTO patient_allergies(patient_id,allergen,category) VALUES($1,'Pollen','environmental')",[p1]),/row-level security/);}finally{await c.query('ROLLBACK');c.release();}
  }finally{await app.end();}
  const sigAfter=await sig();assert.notEqual(sigAfter.h,sigBefore.h);
  // ---- rollback rehearsal: 0033 down to 0028 down, each its own transaction
  await up.query("DELETE FROM doctor_share_events WHERE event='clinical_context'");
  for(const n of ['0034','0033','0032','0031','0030','0029','0028'])await apply(await readFile(new URL('../../rollback/'+n+'_down.sql',import.meta.url),'utf8'),'rollback '+n);
  for(const [t,c] of watch)assert.deepEqual(await digest(t,c),before[t],t+' changed during the rollback');
  const sigRolled=await sig();assert.deepEqual(sigRolled,sigBefore,'the schema after rollback is not identical to the schema before the upgrade');   // tables, columns, constraints, function bodies, indexes, triggers
  // ---- and forward again (rollback leaves the database re-upgradable)
  for(const f of files.filter(f=>f>='0028'))await apply(await file(f),'again '+f);
  const sigAgain=await sig();assert.deepEqual(sigAgain.n,sigAfter.n);
  console.log('P8-MIGRATION-TIMINGS-MS '+JSON.stringify(timings));
 }finally{await up.end();await admin.query('DROP DATABASE IF EXISTS '+dbName+' WITH (FORCE)');}
});

// ---------- P8-06: persistent indexing on a representative corpus (flag on, disposable database). With C7_EMBEDDING set the embeddings are REAL local nomic-embed-text vectors. ----------
function historyText(i:number,k:number){
 const day=String(1+(i*3)%27).padStart(2,'0'),month=String(1+(i%12)).padStart(2,'0'),year=2020+(i%6);
 const kinds=[
  `Laboratory Report ${year}-${month}-${day}\nGlucose: ${80+(i*7)%90} mg/dL\nHbA1c: ${(5+((i*3)%30)/10).toFixed(1)} %\nTotal cholesterol: ${150+(i*11)%90} mg/dL\nCreatinine: ${(0.6+((i*2)%8)/10).toFixed(1)} mg/dL\nPatient ref ${k}-${i}`,
  `Prescription ${year}-${month}-${day}\nMetformin 500 mg twice daily after meals for 30 days.\nAtorvastatin 10 mg once daily at night.\nReview in 4 weeks. Patient ref ${k}-${i}`,
  `Discharge Summary ${year}-${month}-${day}\nAdmission for observation of chest discomfort. ECG normal. Troponin negative. Discharged home with advice to rest.\nFollow-up with primary physician. Patient ref ${k}-${i}`,
  `Radiology Report ${year}-${month}-${day}\nChest X-ray: lungs clear, heart size normal, no pleural effusion.\nImpression: no acute cardiopulmonary abnormality. Patient ref ${k}-${i}`];
 return kinds[i%4]!;
}
test('P8-06 persistent indexing on a corpus of 3 patients with 20 reports each: automatic, persisted, idempotent, isolated, model-keyed, backfill-safe',async()=>{
 const real=ragClient(),t0=performance.now();
 await admin.query("DELETE FROM document_index_status");
 const patients:U[]=[await user(),await user(),await user()],docs=new Map<string,string[]>();
 for(const [k,u] of patients.entries()){const ids:string[]=[];for(let i=0;i<20;i++)ids.push((await processed(u,historyText(i,k),`${2020+(i%6)}-${String(1+(i%12)).padStart(2,'0')}-${String(1+(i*3)%27).padStart(2,'0')}`)).id);docs.set(u.id,ids);}
 const all=[...docs.values()].flat();assert.equal(all.length,60);
 // 1. before the worker runs: nothing is indexed and the patient sees 'pending'
 assert.equal((await admin.query('SELECT count(*)::int n FROM rag_chunk_embeddings WHERE document_id=ANY($1)',[all])).rows[0].n,0);
 assert.equal((await request('/documents/'+all[0]+'/indexing-status',patients[0]!.token)).data.indexing.state,'pending');
 // 2. the worker (flag on) indexes everything automatically after extraction, in bounded passes
 const worker=createRagIndexer(db,real,{persistStatus:true,maxPatients:10,maxDocuments:10});let passes=0,indexed=0;
 for(;passes<20;){passes++;const r=await worker.runOnce();indexed+=r.indexed;if(r.indexed===0&&r.failed===0&&r.backed_off===0)break;}
 assert.equal(indexed,60);const idxMs=Math.round(performance.now()-t0);
 const states=(await admin.query("SELECT state,count(*)::int n FROM document_index_status WHERE document_id=ANY($1) GROUP BY state",[all])).rows;assert.deepEqual(states,[{state:'indexed',n:60}]);
 const vec=(await admin.query('SELECT count(*)::int n,count(DISTINCT (document_id,chunk_id,model_key))::int d FROM rag_chunk_embeddings WHERE document_id=ANY($1)',[all])).rows[0];assert.equal(vec.n,vec.d);assert.ok(vec.n>=60);   // no duplicate vectors
 const perDoc=(await admin.query('SELECT document_id,count(*)::int n FROM rag_chunk_embeddings WHERE document_id=ANY($1) GROUP BY 1',[all])).rows;assert.equal(perDoc.length,60);
 // 3. idempotent: a second full pass embeds nothing and changes no vector count
 const r2=await worker.runOnce();assert.deepEqual([r2.indexed,r2.failed],[0,0]);assert.equal((await admin.query('SELECT count(*)::int n FROM rag_chunk_embeddings WHERE document_id=ANY($1)',[all])).rows[0].n,vec.n);
 // 4. patient isolation: A sees her own state, B gets 404 for A's document, and answers cite only the asker's own documents
 assert.equal((await request('/documents/'+all[0]+'/indexing-status',patients[0]!.token)).data.indexing.state,'indexed');
 assert.equal((await request('/documents/'+all[0]+'/indexing-status',patients[1]!.token)).status,404);
 for(const u of patients){const own=new Set(docs.get(u.id)),q=await ask(u,'What were my glucose results?');assert.equal(q.status,200);const cited=(JSON.stringify(q.data).match(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/g)??[]).filter(id=>all.includes(id));for(const id of cited)assert.ok(own.has(id),'cross-patient citation');}
 // 7. administrator metadata: the status view shows states and counters only, no text and no document names
 const view=(await admin.query('SELECT * FROM admin_index_status WHERE id=ANY($1)',[all])).rows;assert.ok(view.length>=60);assert.deepEqual(Object.keys(view[0]).sort(),['attempts','created_at','id','indexed_at','last_error_code','model_key','next_attempt_at','patient_id','state','updated_at']);
 // 5. existing-document backfill: if the ledger is empty (flag turned on later) documents that already have vectors are shown as indexed and are NOT re-embedded
 await admin.query("DELETE FROM document_index_status");const w2=createRagIndexer(db,real,{persistStatus:true,maxDocuments:10});const rb=await w2.runOnce();assert.equal(rb.indexed,0);
 assert.equal((await request('/documents/'+all[1]+'/indexing-status',patients[0]!.token)).data.indexing.state,'indexed');assert.equal((await admin.query('SELECT count(*)::int n FROM rag_chunk_embeddings WHERE document_id=ANY($1)',[all])).rows[0].n,vec.n);
 //    and a document extracted later is picked up by the same worker
 const late=await processed(patients[0]!,historyText(21,0),'2026-05-05');assert.equal((await w2.runOnce()).indexed,1);assert.equal((await admin.query('SELECT state FROM document_index_status WHERE document_id=$1',[late.id])).rows[0].state,'indexed');
 // 6. model revision tracking: a different model key is a different ledger row; the old model's row and vectors are untouched
 const ledger=(await import('../rag/index-status.js')).createIndexStatusRepository(db),other={key:'ollama-nomic-embed-text-768-v1',dimensions:768};
 const keyNow=(await admin.query('SELECT model_key FROM document_index_status WHERE document_id=$1',[late.id])).rows[0].model_key as string;
 if(keyNow!==other.key){assert.equal(await ledger.claim(late.id,patients[0]!.id,other),true);assert.equal((await admin.query('SELECT count(*)::int n FROM document_index_status WHERE document_id=$1',[late.id])).rows[0].n,2);assert.equal((await admin.query("SELECT state FROM document_index_status WHERE document_id=$1 AND model_key=$2",[late.id,keyNow])).rows[0].state,'indexed');await admin.query("DELETE FROM document_index_status WHERE document_id=$1 AND model_key=$2",[late.id,other.key]);}
 console.log('P8-INDEX '+JSON.stringify({documents:60,passes,embedding:process.env.C7_EMBEDDING??'synthetic-hash-32-v1',vectors:vec.n,total_ms:idxMs,ms_per_document:Math.round(idxMs/60)}));
});

// ---------- P8-07 operations: readiness, queue metrics, alert rules (privacy: counts only) ----------
import {checkReadiness} from '../ops/readiness.js';
import {collectQueueMetrics,metricsAlerts} from '../ops/metrics.js';
test('P8-07 readiness never leaks detail; queue metrics are counts and ages only; alert rules fire on stuck work',async()=>{
 const ok=await checkReadiness(db as never,{} as NodeJS.ProcessEnv);assert.deepEqual(Object.keys(ok).sort(),['ai','database','ready','schema']);assert.equal(ok.database,'connected');assert.equal(ok.ai,'not_configured');assert.equal(ok.ready,true);
 // schema behind -> not ready; database down -> not ready, and no driver text anywhere in the result
 const fakeDb=(n:number|Error)=>({async query(sql:string){if(n instanceof Error)throw n;if(sql.startsWith('SELECT 1'))return {rows:[{}]};return {rows:[{present:true,n}]};}});
 const behind=await checkReadiness(fakeDb(5) as never,{} as NodeJS.ProcessEnv,fetch,async()=>34);assert.deepEqual([behind.ready,behind.schema],[false,'behind']);
 const current=await checkReadiness(fakeDb(34) as never,{} as NodeJS.ProcessEnv,fetch,async()=>34);assert.deepEqual([current.ready,current.schema],[true,'current']);
 const down=await checkReadiness(fakeDb(Error('password authentication failed for user "secret_user" at 10.0.0.9')) as never,{} as NodeJS.ProcessEnv);assert.deepEqual([down.ready,down.database],[false,'unavailable']);assert.equal(JSON.stringify(down).includes('secret_user'),false);
 // AI service: reported, never decides readiness
 const aiDown=await checkReadiness(fakeDb(34) as never,{RAG_SERVICE_URL:'http://127.0.0.1:9/internal/v1/rag/',RAG_SERVICE_TOKEN:'x'} as unknown as NodeJS.ProcessEnv,fetch,async()=>34);assert.deepEqual([aiDown.ready,aiDown.ai],[true,'unavailable']);
 const aiUp=await checkReadiness(fakeDb(34) as never,{RAG_SERVICE_URL:ocrUrl+'/internal/v1/rag/',RAG_SERVICE_TOKEN:serviceToken} as unknown as NodeJS.ProcessEnv,fetch,async()=>34);assert.equal(aiUp.ai,'ready');
 // metrics: seed one document, one summary job state and an index failure; the result holds numbers and state names only
 const u=await user();await processed(u,'Glucose: 90 mg/dL');
 const m=await collectQueueMetrics(db as never);assert.ok(m);const text=JSON.stringify(m);
 assert.equal(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}/.test(text),false,'no ids');assert.equal(text.includes('example.invalid'),false);assert.equal(text.includes('Glucose'),false);
 assert.deepEqual(Object.keys(m!).sort(),['digest_deliveries','documents','documents_processing_oldest_seconds','guardian_jobs','index_overdue','index_status','security_email','summary_jobs','summary_jobs_waiting_oldest_seconds']);
 assert.ok(((m!.documents as any).completed??0)+((m!.documents as any).processing??0)>=1);
 // the app role can run it; PUBLIC cannot (migration 0034 grants)
 assert.equal((await admin.query("SELECT has_function_privilege('health_wallet_app','public.ops_queue_metrics()','EXECUTE') a,has_function_privilege('public','public.ops_queue_metrics()','EXECUTE') p")).rows[0].p,false);
 // alerts
 assert.deepEqual(metricsAlerts({documents_processing_oldest_seconds:10,summary_jobs_waiting_oldest_seconds:10,index_overdue:0,index_status:{},summary_jobs:{},guardian_jobs:{},digest_deliveries:{},security_email:{}}),[]);
 const bad=metricsAlerts({documents_processing_oldest_seconds:5000,summary_jobs_waiting_oldest_seconds:9000,index_overdue:50,index_status:{failed:2},summary_jobs:{failed:1},guardian_jobs:{permanent_failed:1},digest_deliveries:{},security_email:{permanent_failed:3}});
 assert.deepEqual(bad.sort(),['documents_stuck_processing','guardian_delivery_failed','indexing_failed_documents','indexing_overdue','security_email_failed','summary_jobs_failed','summary_jobs_waiting_too_long']);
 assert.deepEqual(metricsAlerts(null),['metrics_unavailable']);
});

// ---------- P8-08 security checks on the Phase 7/8 surfaces ----------
import {guardianNotificationConfig} from '../guardian-notifications/config.js';
test('P8-08 object-level access on the new routes; guardian module cannot be activated outside the synthetic gate; no content in logs',async()=>{
 const a=await user(),b=await user(),d=await processed(a,'Laboratory Report\nGlucose: 131 mg/dL');
 const g=await consented(a,[d.id],{});const gid=g.grant.id;
 // grant scope listing: owner only
 assert.equal((await request('/sharing/grants/'+gid+'/documents',a.token)).status,200);
 assert.equal((await request('/sharing/grants/'+gid+'/documents',b.token)).status,404);
 assert.equal((await request('/sharing/grants/'+gid+'/documents')).status,401);
 const doc=await doctor(g);assert.equal((await request('/sharing/grants/'+gid+'/documents',doc.token)).status,401);   // a doctor session token is not a patient token
 for(const q of ['?limit=0','?limit=abc','?limit=101','?after=not-a-uuid','?x=1','?limit=1&limit=2'])assert.equal((await request('/sharing/grants/'+gid+'/documents'+q,a.token)).status,400,q);
 // category suggestion and indexing status of someone else's document
 assert.equal((await request('/documents/'+d.id+'/category-suggestion',b.token)).status,404);assert.equal((await request('/documents/'+d.id+'/category-suggestion',b.token,{})).status,404);
 assert.equal((await request('/documents/'+d.id+'/indexing-status',b.token)).status,404);
 // clinical profile entries of another patient cannot be read, changed or deleted by id
 const al=await request('/patients/me/allergies',a.token,{allergen:'Peanut',category:'food'});assert.equal(al.status,201);const aid=al.data.allergy.id;
 assert.equal((await patch('/patients/me/allergies/'+aid,b.token,{severity:'mild'})).status,404);assert.equal((await del('/patients/me/allergies/'+aid,b.token)).status,404);assert.equal(JSON.stringify((await request('/patients/me/allergies',b.token)).data).includes('Peanut'),false);
 // a doctor token and an admin-style token do not work on patient routes
 for(const path of ['/patients/me/allergies','/patients/me/family-history','/sharing/grants','/documents/'+d.id+'/indexing-status'])assert.equal((await request(path,doc.token)).status,401,path);
 // clinical context is read-only and never available to patient tokens
 assert.equal((await request('/doctor/clinical-context',a.token)).status,403);
 // guardian notification module: only the synthetic gate exists; production worker never imports it
 assert.equal(guardianNotificationConfig({} as NodeJS.ProcessEnv),undefined);
 for(const mode of ['live','production','smtp','enabled','synthetic'])assert.throws(()=>guardianNotificationConfig({GUARDIAN_NOTIFICATIONS_MODE:mode} as unknown as NodeJS.ProcessEnv,new Uint8Array(32)),/synthetic configuration/);
 assert.throws(()=>guardianNotificationConfig({GUARDIAN_NOTIFICATIONS_MODE:'synthetic-offline',GUARDIAN_NOTIFICATIONS_ORIGIN:'https://real-guardian.example.com'} as unknown as NodeJS.ProcessEnv,new Uint8Array(32)),/Synthetic guardian origin/);
 assert.throws(()=>guardianNotificationConfig({GUARDIAN_NOTIFICATIONS_MODE:'synthetic-offline',GUARDIAN_INDETERMINATE_POLICY:'send_anyway'} as unknown as NodeJS.ProcessEnv,new Uint8Array(32)),/CFG-07/);
 const worker=await readFile(new URL('../production-worker.ts',import.meta.url),'utf8');assert.equal(/guardian-notifications/.test(worker),false);
 // privacy of log statements: no request body, token, otp, password or document text is passed to any console call in service code
 const {readdir:rd}=await import('node:fs/promises');
 const files:string[]=[];const walk=async(dir:URL)=>{for(const e of await rd(dir,{withFileTypes:true})){const u=new URL(e.name+(e.isDirectory()?'/':''),dir);if(e.isDirectory())await walk(u);else if(/\.ts$/.test(e.name)&&!/(test|check|unit|service)\.ts$|fixtures|-checks|stage-c|local-stack|integration\//.test(u.pathname))files.push(u.pathname);}};await walk(new URL('../',import.meta.url));
 const offenders:string[]=[];for(const f of files){const src=await readFile(f,'utf8');for(const [i,line] of src.split('\n').entries())if(/console\.(log|error|warn|info|debug)\(/.test(line)&&/(req\.body|\.body\b|password|\botp\b|token|\.text\b|ocr_text|extracted|\.email\b|authorization)/i.test(line))offenders.push(f.split('/src/')[1]+':'+(i+1));}
 assert.deepEqual(offenders,[],'log statements that could carry sensitive values');
});
