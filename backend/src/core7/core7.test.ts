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
const conn={host:socket,port:55481,database:'hw_core7'};
const admin=new pg.Pool({...conn,user:userInfo().username}),db=new pg.Pool({...conn,user:'health_wallet_app',max:16});
const policy={...getSecurityPolicy(),resendCooldownSeconds:1,challengeRateMax:5};
const auth={jwtKey:randomBytes(32),jwtAlgorithm:'HS256' as const,jwtLifetimeSeconds:900,jwtIssuer:'phase2-test',jwtAudience:'patient',argonMemoryKiB:19456,argonTimeCost:2,argonParallelism:1,maxHashConcurrency:4,rateLimitWindowMs:900000,rateLimitMax:10000};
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
 try{await bootstrap.query('CREATE ROLE health_wallet_app LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE');await bootstrap.query('CREATE ROLE health_wallet_migrator NOLOGIN');await bootstrap.query('CREATE DATABASE hw_core7');}finally{await bootstrap.end();}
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

test('C7-01 migrations 0028 to 0031 create content-free audit, row isolation and least-privilege grants',async()=>{
 for(const t of ['patient_allergies','patient_family_history','patient_clinical_events','document_index_status','document_category_suggestions'])assert.ok((await admin.query('SELECT to_regclass($1) r',['public.'+t])).rows[0].r,t);
 const a=await user(),b=await user();
 const rows=await db.query('SELECT count(*)::int n FROM patient_allergies');assert.equal(rows.rows[0].n,0);   // no scope setting: nothing is visible to the app role
 const c=await db.connect();try{await c.query('BEGIN');await c.query("SELECT set_config('app.clinical_patient_id',$1,true)",[a.id]);
  await assert.rejects(c.query("INSERT INTO patient_allergies(patient_id,allergen,category) VALUES($1,'Peanut','food')",[b.id]),/row-level security/);   // cannot write for another patient
 }finally{await c.query('ROLLBACK');c.release();}
 await assert.rejects(db.query("UPDATE patient_clinical_events SET action='created'"),/permission denied|append|row-level/);
 await assert.rejects(db.query('DELETE FROM patient_clinical_events'),/permission denied|append|row-level/);
 assert.equal((await admin.query("SELECT has_table_privilege('health_wallet_app','public.document_index_status','DELETE') d")).rows[0].d,false);
 assert.equal((await admin.query("SELECT has_table_privilege('health_wallet_app','public.patient_clinical_events','UPDATE') d")).rows[0].d,false);
});

test('C7-02 allergies: patient CRUD, validation, provenance label, duplicates, ownership, audit without content',async()=>{
 const u=await user(),o=await user();
 assert.equal((await request('/patients/me/allergies')).status,401);
 const r=await request('/patients/me/allergies',u.token,{allergen:'Penicillin',category:'medication',reaction:'Rash',severity:'moderate',status:'active',onset_date:'2020-05-01',notes:'Told by my mother'});
 assert.equal(r.status,201);assert.equal(r.data.provenance,'patient_reported_not_verified');assert.equal(r.data.allergy.source,'patient_reported');assert.equal(r.data.allergy.onset_date,'2020-05-01');
 const id=r.data.allergy.id;assert.equal((await request('/patients/me/allergies',u.token,{allergen:'penicillin',category:'medication'})).status,409);   // same allergen and category, any letter case
 assert.equal((await request('/patients/me/allergies',u.token,{allergen:'Penicillin',category:'food'})).status,201);                            // different category is a different entry
 for(const bad of [{category:'food'},{allergen:'X',category:'plant'},{allergen:'',category:'food'},{allergen:'a'.repeat(121),category:'food'},{allergen:'Nuts\u0000',category:'food'},{allergen:'Nuts',category:'food',severity:'deadly'},{allergen:'Nuts',category:'food',onset_date:'2999-01-01'},{allergen:'Nuts',category:'food',onset_date:'2020-02-30'},{allergen:'Nuts',category:'food',notes:'n'.repeat(501)},{allergen:'Nuts',category:'food',patient_id:o.id},{allergen:'Nuts',category:'food',source:'verified'},{allergen:'Nuts',category:'food',diagnosis:'x'},{allergen:5,category:'food'},[],'x'])
  assert.equal((await request('/patients/me/allergies',u.token,bad)).status,400,JSON.stringify(bad));
 const listed=await request('/patients/me/allergies',u.token);assert.equal(listed.status,200);assert.equal(listed.data.allergies.length,2);assert.equal(listed.data.allergies.some((x:any)=>'patient_id' in x),false);
 assert.equal((await request('/patients/me/allergies',o.token)).data.allergies.length,0);
 assert.equal((await patch('/patients/me/allergies/'+id,o.token,{status:'inactive'})).status,404);assert.equal((await del('/patients/me/allergies/'+id,o.token)).status,404);   // another patient's record is "not found"
 assert.equal((await patch('/patients/me/allergies/'+id,u.token,{})).status,400);assert.equal((await patch('/patients/me/allergies/'+id,u.token,{allergen:null})).status,400);
 const p=await patch('/patients/me/allergies/'+id,u.token,{status:'inactive',reaction:null,notes:null});assert.equal(p.status,200);assert.equal(p.data.allergy.reaction,null);assert.equal(p.data.allergy.status,'inactive');assert.ok(new Date(p.data.allergy.updated_at)>=new Date(p.data.allergy.created_at));
 assert.equal((await request('/patients/me/allergies/'+id+'?x=1',u.token)).status,400);
 assert.equal((await del('/patients/me/allergies/'+id,u.token)).data.deleted,true);assert.equal((await del('/patients/me/allergies/'+id,u.token)).status,404);
 const ev=(await admin.query("SELECT action,kind,record_id FROM patient_clinical_events WHERE patient_id=$1 AND record_id=$2 ORDER BY occurred_at",[u.id,id])).rows;assert.deepEqual(ev.map((e:any)=>e.action),['created','updated','deleted']);
 assert.deepEqual(Object.keys((await admin.query('SELECT * FROM patient_clinical_events LIMIT 1')).rows[0]).sort(),['action','id','kind','occurred_at','patient_id','record_id']);   // no content column
 const raw=await fetch(base+'/patients/me/allergies',{headers:{Authorization:'Bearer '+u.token}});assert.equal(raw.headers.get('cache-control'),'no-store');
 // A failed write leaves no audit row (same transaction).
 const before=(await admin.query('SELECT count(*)::int n FROM patient_clinical_events WHERE patient_id=$1',[u.id])).rows[0].n;await request('/patients/me/allergies',u.token,{allergen:'Penicillin',category:'food'});
 assert.equal((await admin.query('SELECT count(*)::int n FROM patient_clinical_events WHERE patient_id=$1',[u.id])).rows[0].n,before);
});

test('C7-03 family history: closed relative list, no names, bounded age, ownership and limits',async()=>{
 const u=await user(),o=await user();
 const r=await request('/patients/me/family-history',u.token,{relative:'mother',condition:'Type 2 diabetes',age_at_onset:52,notes:'Diagnosed in middle age'});assert.equal(r.status,201);assert.equal(r.data.family_history_entry.source,'patient_reported');
 for(const bad of [{relative:'Aunt Sarah',condition:'Asthma'},{relative:'mother',condition:'Asthma',name:'Sarah Khan'},{relative:'mother',condition:'Asthma',age_at_onset:121},{relative:'mother',condition:'Asthma',age_at_onset:-1},{relative:'mother',condition:'Asthma',age_at_onset:1.5},{relative:'mother'},{condition:'Asthma'},{relative:'mother',condition:'x\u0007'}])
  assert.equal((await request('/patients/me/family-history',u.token,bad)).status,400,JSON.stringify(bad));
 assert.equal((await request('/patients/me/family-history',u.token,{relative:'mother',condition:'type 2 DIABETES'})).status,409);
 const id=r.data.family_history_entry.id;assert.equal((await patch('/patients/me/family-history/'+id,o.token,{condition:'Gout'})).status,404);
 const p=await patch('/patients/me/family-history/'+id,u.token,{age_at_onset:null,notes:null});assert.equal(p.status,200);assert.equal(p.data.family_history_entry.age_at_onset,null);
 assert.equal((await request('/patients/me/family-history',o.token)).data.family_history.length,0);
 // limit: 100 entries per patient (database trigger), 101st is refused
 await admin.query("INSERT INTO patient_family_history(patient_id,relative,condition) SELECT $1,'other','Synthetic condition '||g FROM generate_series(1,99) g",[u.id]);
 assert.equal((await request('/patients/me/family-history',u.token,{relative:'father',condition:'Over the limit'})).status,409);
 assert.equal((await del('/patients/me/family-history/'+id,u.token)).status,200);assert.equal((await request('/patients/me/family-history',u.token,{relative:'father',condition:'Fits now'})).status,201);
});

test('C7-04 other actors cannot use patient clinical routes; account erasure removes both record types and their audit rows',async()=>{
 const u=await user(),a=await processed(u),g=await grant(u,[a.id]),d=await doctor(g);
 await request('/patients/me/allergies',u.token,{allergen:'Latex',category:'environmental'});await request('/patients/me/family-history',u.token,{relative:'father',condition:'Hypertension'});
 for(const path of ['/patients/me/allergies','/patients/me/family-history']){assert.equal((await request(path,d.token)).status,401);assert.equal((await request(path,'not-a-token')).status,401);assert.equal((await request(path,d.token,{allergen:'X',category:'food'})).status,401);}
 assert.equal((await request('/doctor/clinical-context',u.token)).status,403);   // a patient token is not a doctor session
 await admin.query('SELECT public.erase_patient_rows($1)',[u.id]);
 for(const t of ['patient_allergies','patient_family_history','patient_clinical_events'])assert.equal((await admin.query(`SELECT count(*)::int n FROM ${t} WHERE patient_id=$1`,[u.id])).rows[0].n,0,t);
});

test('C7-05 grants default to restricted with allergies and family history OFF; the doctor sees scope and nothing clinical',async()=>{
 const u=await user(),a=await processed(u);
 await request('/patients/me/allergies',u.token,{allergen:'Shellfish',category:'food',reaction:'Hives'});await request('/patients/me/family-history',u.token,{relative:'mother',condition:'Glaucoma'});
 const g=await grant(u,[a.id]);assert.equal(g.grant.mode,'restricted');assert.equal(g.grant.include_allergies,false);assert.equal(g.grant.include_family_history,false);
 const d=await doctor(g),r=await request('/doctor/clinical-context',d.token);assert.equal(r.status,200);
 assert.equal(r.data.consent.mode,'restricted');assert.equal(r.data.consent.record_count,1);assert.equal(r.data.consent.state,'active');assert.ok(r.data.consent.seconds_remaining>0);
 assert.deepEqual(r.data.allergies,{shared:false});assert.deepEqual(r.data.family_history,{shared:false});
 const text=JSON.stringify(r.data);for(const w of ['Shellfish','Hives','Glaucoma'])assert.equal(text.includes(w),false);
 const list=await request('/sharing/grants',u.token);assert.equal(list.data.grants.find((x:any)=>x.id===g.grant.id).mode,'restricted');
});

test('C7-06 consent flags: allergies and family history shared separately, read-only, live, labelled, never widened later',async()=>{
 const u=await user(),a=await processed(u);
 const al=await request('/patients/me/allergies',u.token,{allergen:'Shellfish',category:'food',reaction:'Hives'}),fh=await request('/patients/me/family-history',u.token,{relative:'mother',condition:'Glaucoma'});
 assert.equal((await request('/sharing/grants',u.token,{document_ids:[a.id],share_type:'qr_code',include_allergies:'yes'})).status,400);
 assert.equal((await request('/sharing/grants',u.token,{document_ids:[a.id],share_type:'qr_code',mode:'everything'})).status,400);
 const g1=await consented(u,[a.id],{include_allergies:true}),d1=await doctor(g1),r1=await request('/doctor/clinical-context',d1.token);
 assert.equal(r1.data.provenance,'patient_reported_not_verified');assert.equal(r1.data.allergies.shared,true);assert.equal(r1.data.allergies.items[0].allergen,'Shellfish');assert.deepEqual(r1.data.family_history,{shared:false});assert.equal(JSON.stringify(r1.data).includes('Glaucoma'),false);
 const g2=await consented(u,[a.id],{include_family_history:true}),d2=await doctor(g2),r2=await request('/doctor/clinical-context',d2.token);
 assert.equal(r2.data.family_history.items[0].condition,'Glaucoma');assert.deepEqual(r2.data.allergies,{shared:false});assert.equal(JSON.stringify(r2.data).includes('Shellfish'),false);
 // Changes by the patient show on the next read (live, no copy).
 await patch('/patients/me/allergies/'+al.data.allergy.id,u.token,{status:'inactive'});assert.equal((await request('/doctor/clinical-context',d1.token)).data.allergies.items[0].status,'inactive');
 await del('/patients/me/family-history/'+fh.data.family_history_entry.id,u.token);assert.deepEqual((await request('/doctor/clinical-context',d2.token)).data.family_history,{shared:true,items:[]});
 // The doctor has no write path and the flags cannot be widened after creation, even by the application role.
 for(const m of ['POST','PATCH','DELETE'])assert.ok([404,403,401].includes((await request('/doctor/clinical-context',d1.token,{allergen:'X'},m)).status));
 await assert.rejects(db.query('UPDATE doctor_sharing_grants SET include_family_history=true WHERE id=$1',[g1.grant.id]),/GRANT_SCOPE_IMMUTABLE/);
 await assert.rejects(db.query("UPDATE doctor_sharing_grants SET mode='full' WHERE id=$1",[g1.grant.id]),/GRANT_SCOPE_IMMUTABLE/);
 // Clinical entries are not evidence for summaries or questions: a doctor question cannot surface them.
 await index(u,a.id);const q=await request('/doctor/rag/queries',d1.token,{question:'What allergies does the patient have?'});assert.equal(JSON.stringify(q.data).includes('Shellfish'),false);
 assert.ok((await admin.query("SELECT count(*)::int n FROM doctor_share_events WHERE grant_id=$1 AND event='clinical_context'",[g1.grant.id])).rows[0].n>=2);   // each read leaves an access event
});

test('C7-07 full mode covers exactly the records that exist at consent time; later uploads stay private on every path',async()=>{
 const u=await user(),a=await processed(u,'Glucose: 111 mg/dL','2026-01-02'),b=await processed(u,'Hemoglobin: 13 g/dL','2026-01-03');
 await index(u,a.id);await index(u,b.id);await summary(u,a.id);
 assert.equal((await request('/sharing/grants',u.token,{mode:'full',share_type:'qr_code',document_ids:[a.id]})).status,400);   // full takes no list
 const g=await fullGrant(u);assert.equal(g.grant.mode,'full');assert.equal(g.grant.document_count,2);assert.equal(g.selected_document_ids,undefined);
 const stored=(await admin.query('SELECT eligible_count_at_grant n,(SELECT count(*)::int FROM sharing_grant_documents WHERE grant_id=g.id) m FROM doctor_sharing_grants g WHERE id=$1',[g.grant.id])).rows[0];assert.deepEqual([stored.n,stored.m],[2,2]);
 const later=await processed(u,'Glucose: 777 mg/dL','2026-02-01');await index(u,later.id);await summary(u,later.id);   // uploaded and processed AFTER consent
 const d=await doctor(g),docs=await request('/doctor/records',d.token);assert.deepEqual(docs.data.documents.map((x:any)=>x.id).sort(),[a.id,b.id].sort());
 for(const path of ['/records/'+later.id,'/records/'+later.id+'/view','/records/'+later.id+'/download','/records/'+later.id+'/summary'])assert.equal((await request('/doctor'+path,d.token)).status,403,path);
 assert.equal((await request('/doctor/records/'+a.id+'/summary',d.token)).status,200);
 assert.equal(JSON.stringify((await request('/doctor/timeline',d.token)).data).includes(later.id),false);
 assert.equal(JSON.stringify((await request('/doctor/history-summary',d.token)).data).includes(later.id),false);
 const q=await request('/doctor/rag/queries',d.token,{question:'What is the glucose result?'});assert.equal(JSON.stringify(q.data).includes('777 mg'),false);   /* not just '777': random UUIDs in the response can contain those characters */assert.equal(JSON.stringify(q.data).includes(later.id),false);   // AI retrieval is no wider than file access
 assert.equal(q.status,200);assert.ok(JSON.stringify(q.data).includes('111'));
 assert.equal((await request('/doctor/clinical-context',d.token)).data.consent.record_count,2);
 // A new full grant made now covers three; the old one is unchanged.
 const g2=await fullGrant(u);assert.equal(g2.grant.document_count,3);assert.equal((await request('/doctor/records',d.token)).data.documents.length,2);
});

test('C7-08 full mode: only eligible originals, nothing to share, size cap and restricted-mode behaviour unchanged',async()=>{
 const empty=await user();assert.equal((await request('/sharing/grants',empty.token,{mode:'full',share_type:'qr_code'})).status,400);
 const u=await user(),a=await processed(u),gone=await processed(u);assert.equal((await del('/documents/'+gone.id,u.token)).status,200);
 await admin.query("UPDATE medical_documents SET access_state='restricted' WHERE id=$1",[a.id]);assert.equal((await request('/sharing/grants',u.token,{mode:'full',share_type:'qr_code'})).status,400);await admin.query("UPDATE medical_documents SET access_state='active' WHERE id=$1",[a.id]);
 const g=await fullGrant(u);assert.equal(g.grant.document_count,1);   // the deleted document is not included
 const big=await user();await admin.query(`INSERT INTO medical_documents(patient_id,s3_bucket,s3_object_key,original_filename,file_type,category,processing_status,content_type,size_bytes,sha256)
  SELECT $1,'synthetic-private-bucket','bulk/'||gen_random_uuid()||'.pdf','bulk'||g||'.pdf','pdf','lab_report','completed','application/pdf',10,repeat('a',64) FROM generate_series(1,501) g`,[big.id]);
 const r=await request('/sharing/grants',big.token,{mode:'full',share_type:'qr_code'});assert.equal(r.status,400);assert.equal(r.data.error?.code??r.data.code,'FULL_SHARE_TOO_LARGE');
 assert.equal((await request('/sharing/grants',u.token,{document_ids:[a.id],share_type:'qr_code',mode:'restricted'})).status,201);
});

test('C7-09 revoked, expired, deleted and security-version changes deny the clinical context at once',async()=>{
 const u=await user(),a=await processed(u);await request('/patients/me/allergies',u.token,{allergen:'Dust',category:'environmental'});
 const g=await consented(u,[a.id],{include_allergies:true}),d=await doctor(g);assert.equal((await request('/doctor/clinical-context',d.token)).status,200);
 assert.equal((await request('/sharing/grants/'+g.grant.id+'/revoke',u.token,{})).status,200);assert.equal((await request('/doctor/clinical-context',d.token)).status,403);
 const g2=await consented(u,[a.id],{include_allergies:true}),d2=await doctor(g2);await expired('doctor_sharing_grants',g2.grant.id);assert.equal((await request('/doctor/clinical-context',d2.token)).status,403);
 const v=await user(),b=await processed(v);const g3=await consented(v,[b.id],{include_allergies:true}),d3=await doctor(g3);assert.equal((await del('/documents/'+b.id,v.token)).status,200);assert.equal((await request('/doctor/clinical-context',d3.token)).status,403);
 assert.equal((await request('/doctor/clinical-context',undefined)).status,403);assert.equal((await request('/doctor/clinical-context','ds1.'+randomUUID()+'.'+'0'.repeat(64))).status,403);
 const g4=await consented(u,[a.id],{}),d4=await doctor(g4);assert.equal((await request('/doctor/clinical-context?x=1',d4.token)).status,400);
});

test('C7-10 persisted indexing: state, restart-safe backoff, leases, concurrency, no duplicate vectors, deleted and updated documents',async()=>{
 const real=ragClient();for(let i=0;i<5;i++)if(!(await createRagIndexer(db,real,{maxPatients:1000,maxDocuments:1000}).runOnce()).indexed)break;   // clear the backlog of earlier tests so counts below are about this test only
 const u=await user(),a=await processed(u,'Glucose: 90 mg/dL'),b=await processed(u,'Hemoglobin: 13 g/dL');
 const status=async(id:string)=>(await admin.query('SELECT state,attempts,last_error_code,next_attempt_at,lease_expires_at FROM document_index_status WHERE document_id=$1',[id])).rows[0];
 assert.equal((await request('/documents/'+a.id+'/indexing-status',u.token)).data.indexing.state,'pending');
 let calls=0,failing=true;const flaky={...real,call:async(op:any,body:any,signal?:AbortSignal)=>{calls++;if(failing)throw new Error('provider down');return real.call(op,body,signal);}} as typeof real;
 const worker=()=>createRagIndexer(db,flaky,{persistStatus:true,maxDocuments:10});
 let r=await worker().runOnce();assert.equal(r.failed>=2,true);let s=await status(a.id);assert.equal(s.state,'retry_scheduled');assert.equal(s.attempts,1);assert.equal(s.last_error_code,'OTHER');assert.ok(new Date(s.next_attempt_at)>new Date());assert.equal(s.lease_expires_at,null);
 const seen=calls;r=await worker().runOnce();assert.equal(calls,seen);assert.ok(r.backed_off>=2);   // a brand-new worker object (a restart) still waits: the schedule is in the database
 assert.equal((await request('/documents/'+a.id+'/indexing-status',u.token)).data.indexing.state,'retry_scheduled');
 // time passes: failures climb to 'failed' after five tries, then retry only every 6 hours
 for(let i=2;i<=5;i++){await admin.query("UPDATE document_index_status SET next_attempt_at=clock_timestamp()-interval '1 second' WHERE document_id=$1",[a.id]);await worker().runOnce();}
 s=await status(a.id);assert.equal(s.state,'failed');assert.equal(s.attempts,5);assert.ok(new Date(s.next_attempt_at).getTime()>Date.now()+5*3600_000);
 assert.equal((await request('/documents/'+a.id+'/indexing-status',u.token)).data.indexing.state,'failed');
 // recovery: provider back, backoff elapsed
 failing=false;await admin.query("UPDATE document_index_status SET next_attempt_at=clock_timestamp()-interval '1 second'");
 const slow={...flaky,call:async(op:any,body:any,signal?:AbortSignal)=>{calls++;await new Promise(x=>setTimeout(x,150));return real.call(op,body,signal);}} as typeof real;
 calls=0;const [r1,r2]=await Promise.all([createRagIndexer(db,slow,{persistStatus:true,maxDocuments:10}).runOnce(),createRagIndexer(db,slow,{persistStatus:true,maxDocuments:10}).runOnce()]);
 // No document is indexed twice. The AI service answers one request at a time, so with a slow real embedding model the second worker can be refused (busy);
 // that document is then 'retry_scheduled' and the next pass finishes it. Both outcomes are accepted; a double index or a lost document is not.
 assert.ok(r1.indexed+r2.indexed>=1&&r1.indexed+r2.indexed<=2,'diagnostic (Phase 8): '+JSON.stringify([r1,r2,(await admin.query('SELECT document_id,state,attempts,last_error_code FROM document_index_status')).rows]));assert.equal((await admin.query("SELECT count(*)::int n FROM document_index_status WHERE state='indexed'")).rows[0].n,r1.indexed+r2.indexed);
 for(const id of [a.id,b.id])assert.ok(['indexed','retry_scheduled','failed'].includes((await status(id)).state));   // 'failed' = document a already used five attempts above
 await admin.query("UPDATE document_index_status SET next_attempt_at=clock_timestamp()-interval '1 second' WHERE state IN ('retry_scheduled','failed')");await createRagIndexer(db,real,{persistStatus:true,maxDocuments:10}).runOnce();
 for(const id of [a.id,b.id]){assert.equal((await status(id)).state,'indexed');assert.equal((await status(id)).attempts,0);}
 assert.equal((await request('/documents/'+a.id+'/indexing-status',u.token)).data.indexing.state,'indexed');
 // idempotent: running again does nothing and vector counts do not grow
 const count=async()=>(await admin.query('SELECT count(*)::int n FROM rag_chunk_embeddings WHERE patient_id=$1',[u.id])).rows[0].n,before=await count();
 r=await createRagIndexer(db,real,{persistStatus:true,maxDocuments:10}).runOnce();assert.equal(r.indexed,0);assert.equal(await count(),before);
 await index(u,a.id);assert.equal(await count(),before);   // the manual path replaces in place too
 // expired lease (a worker that died) is recoverable; a live lease blocks others
 await admin.query("UPDATE document_index_status SET state='processing',lease_expires_at=clock_timestamp()+interval '5 minutes' WHERE document_id=$1",[b.id]);
 await admin.query("DELETE FROM rag_chunk_embeddings WHERE document_id=$1",[b.id]);
 assert.equal((await createRagIndexer(db,real,{persistStatus:true}).runOnce()).indexed,0);
 await admin.query("UPDATE document_index_status SET lease_expires_at=clock_timestamp()-interval '1 second' WHERE document_id=$1",[b.id]);
 assert.equal((await createRagIndexer(db,real,{persistStatus:true}).runOnce()).indexed,1);assert.equal((await status(b.id)).state,'indexed');
 // updated document: new text makes the old vectors stale; the ledger says 'stale' until re-indexed, then vectors are replaced, not duplicated
 // The real re-extraction path needs a processing lease; this disposable test changes the stored text directly (the write fence is switched off only for this statement) to model "the document's extracted text changed".
 await admin.query('ALTER TABLE extracted_medical_text DISABLE TRIGGER extraction_write_fence');await admin.query("UPDATE extracted_medical_text SET extracted_text='Glucose: 95 mg/dL' WHERE document_id=$1",[a.id]);await admin.query('ALTER TABLE extracted_medical_text ENABLE TRIGGER extraction_write_fence');
 const stale=(await request('/documents/'+a.id+'/indexing-status',u.token)).data.indexing.state;assert.ok(['stale','pending'].includes(stale),stale);
 r=await createRagIndexer(db,real,{persistStatus:true,maxDocuments:10}).runOnce();assert.equal(r.indexed,1);assert.equal(await count(),before);
 // deleted document: no longer queued and no ledger churn
 assert.equal((await del('/documents/'+b.id,u.token)).status,200);r=await createRagIndexer(db,real,{persistStatus:true}).runOnce();assert.equal(r.indexed+r.failed,0);
 // isolation and actors
 const o=await user();assert.equal((await request('/documents/'+a.id+'/indexing-status',o.token)).status,404);assert.equal((await request('/documents/'+a.id+'/indexing-status')).status,401);
 const body=JSON.stringify((await request('/documents/'+a.id+'/indexing-status',u.token)).data);assert.equal(body.includes('attempt'),false);assert.equal(body.includes('PROVIDER'),false);
 // erasing the account removes the ledger rows with the documents
 await admin.query('SELECT public.erase_patient_rows($1)',[u.id]);assert.equal((await admin.query('SELECT count(*)::int n FROM document_index_status WHERE patient_id=$1',[u.id])).rows[0].n,0);
});

test('C7-11 category suggestions: evidence, uncertainty, patient decision, no automatic overwrite, manual fallback',async()=>{
 const lab=suggestCategory('Laboratory Report\nGlucose: 131 mg/dL\nHemoglobin: 13.1 g/dL');assert.ok(lab.suggestion);assert.equal(lab.suggestion!.category,'lab_report');assert.equal(lab.suggestion!.uncertainty,'strong');
 const t='Laboratory Report\nGlucose: 131 mg/dL';assert.equal(t.slice(lab.suggestion!.start,lab.suggestion!.end).replace(/\s+/g,' ').trim(),lab.suggestion!.quote);
 assert.equal(suggestCategory('Prescription\nAmoxicillin 500 mg capsule\nTake 1 capsule twice daily').suggestion?.category,'prescription');
 assert.equal(suggestCategory('Meeting notes about lunch').suggestion,null);
 assert.deepEqual(suggestCategory('Laboratory Report\nGlucose 5 mg/dL\nRx\nTake 1 tablet twice daily, dosage refills'),{suggestion:null,reason:'conflicting_evidence'});
 const u=await user(),o=await user(),a=await processed(u,'Laboratory Report\nGlucose: 131 mg/dL\nHemoglobin: 13.1 g/dL'),thin=await processed(u,'Hello'),m=await processed(u,'Prescription\nAmoxicillin 500 mg capsule\nTake 1 capsule twice daily');
 await admin.query("UPDATE medical_documents SET category='other_medical_document' WHERE id=ANY($1::uuid[])",[[a.id,thin.id,m.id]]);
 assert.equal((await request('/documents/'+a.id+'/category-suggestion',u.token)).data.suggestion,null);
 const s=await request('/documents/'+a.id+'/category-suggestion',u.token,{});assert.equal(s.status,200);assert.equal(s.data.suggestion.suggested_category,'lab_report');assert.equal(s.data.suggestion.state,'pending');assert.ok(s.data.suggestion.evidence.quote.length>0);
 assert.equal((await admin.query('SELECT category FROM medical_documents WHERE id=$1',[a.id])).rows[0].category,'other_medical_document');   // a suggestion alone changes nothing
 assert.equal((await request('/documents/'+a.id+'/category-suggestion',u.token,{})).data.suggestion.id,s.data.suggestion.id);   // idempotent
 assert.equal((await request('/documents/'+a.id+'/category-suggestion',o.token,{})).status,404);assert.equal((await request('/documents/'+a.id+'/category-suggestion')).status,401);
 const dec=(id:string,body:unknown,doc=a.id,tok=u.token)=>request('/documents/'+doc+'/category-suggestion/decision',tok,{suggestion_id:id,...(body as object)});
 assert.equal((await dec(s.data.suggestion.id,{decision:'accept'},a.id,o.token)).status,404);assert.equal((await dec(s.data.suggestion.id,{decision:'maybe'})).status,400);assert.equal((await dec(s.data.suggestion.id,{decision:'correct',category:'xray'})).status,400);
 const ok=await dec(s.data.suggestion.id,{decision:'accept'});assert.equal(ok.status,200);assert.equal(ok.data.category,'lab_report');assert.equal(ok.data.suggestion.state,'accepted');
 assert.equal((await dec(s.data.suggestion.id,{decision:'accept'})).status,409);
 // no suggestion when it matches; thin evidence says so; extraction missing blocks safely
 assert.equal((await request('/documents/'+a.id+'/category-suggestion',u.token,{})).data.reason,'matches_current_category');
 assert.equal((await request('/documents/'+thin.id+'/category-suggestion',u.token,{})).data.reason,'not_enough_evidence');
 // the patient corrects a different way, and rejecting is remembered
 const ms=await request('/documents/'+m.id+'/category-suggestion',u.token,{});assert.equal(ms.data.suggestion.suggested_category,'prescription');
 assert.equal((await dec(ms.data.suggestion.id,{decision:'reject'},m.id)).data.suggestion.state,'rejected');assert.equal((await request('/documents/'+m.id+'/category-suggestion',u.token,{})).data.reason,'previously_declined');
 assert.equal((await admin.query('SELECT category FROM medical_documents WHERE id=$1',[m.id])).rows[0].category,'other_medical_document');
 // a category the patient set after the suggestion is never overwritten
 const c=await processed(u,'Prescription\nAmoxicillin 500 mg capsule\nTake 1 capsule twice daily');await admin.query("UPDATE medical_documents SET category='other_medical_document' WHERE id=$1",[c.id]);
 const cs=await request('/documents/'+c.id+'/category-suggestion',u.token,{});assert.equal((await request('/documents/'+c.id,u.token,{category:'lab_report'},'PATCH')).status,200);   // manual correction still works
 const stale=await dec(cs.data.suggestion.id,{decision:'accept'},c.id);assert.equal(stale.status,409);assert.equal((await admin.query('SELECT category FROM medical_documents WHERE id=$1',[c.id])).rows[0].category,'lab_report');
 // not ready
 const raw=await createDocumentRepository(db).insert({id:randomUUID(),patientId:u.id,bucket:storage.bucket,key:storage.prefix+randomUUID()+'.pdf',name:'x.pdf',type:'pdf',mime:'application/pdf',bytes:pdf.length,checksum:createHash('sha256').update(pdf).digest('base64'),category:'other_medical_document',hospital_name:'Synthetic Hospital',document_date:'2026-01-02'});
 assert.equal((await request('/documents/'+raw.id+'/category-suggestion',u.token,{})).status,409);
});
