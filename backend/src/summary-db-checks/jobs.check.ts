import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {readFile} from 'node:fs/promises';
import {setTimeout as delay} from 'node:timers/promises';
import pg from 'pg';
import {syntheticOriginalMetadata} from '../database/test-fixtures.js';
const {assertIsolated}=await import(new URL('../../../infrastructure/stage-b/isolation.ts',import.meta.url).href);
import {getDatabaseConfig} from '../config/env.js';
import {getProcessingConfig} from '../processing/config.js';
import {createProcessingRepository} from '../processing/repository.js';
import {createProcessingService} from '../processing/service.js';
import {createSummaryJobRepository,SummaryJobError,defaultSummaryJobConfig,type SummaryJob,type SummarySnapshot,type SummaryJobConfig} from '../summaries/jobs.js';
import {fakeSummaryRecipe} from '../summaries/client.js';
import {canonicalSummaryJson,summaryInputDigest} from '../summaries/validation.js';
await assertIsolated();await assertIsolated(true);
const ownedPatients:string[]=[];
const pool=new pg.Pool({...getDatabaseConfig(),max:12,connectionTimeoutMillis:3000,statement_timeout:7000});
const all=JSON.parse(await readFile(new URL('../../../shared/medical-summary/fixtures.json',import.meta.url),'utf8')).cases;
const golden=all.find((x:any)=>x.expected==='OK');
const {input_sha256:_,...pipeline}=fakeSummaryRecipe('0'.repeat(64));
const claim=(j:SummaryJob)=>({jobId:j.id,token:j.lease_token!});
function facts(s:SummarySnapshot){const f=structuredClone(golden.input.facts);function bind(v:any){if(v&&typeof v==='object'){if('source_ref'in v)v.source_ref=s.id;Object.values(v).forEach(bind);}}bind(f);return f;}
async function candidate(r:ReturnType<typeof createSummaryJobRepository>,j:SummaryJob){const {input,recipe}=await r.generationInput(claim(j));return {...structuredClone(golden.output),scope:input.scope,reported_findings:input.facts,provenance:recipe};}
async function failure(fn:()=>Promise<unknown>,code:string){let found='';try{await fn();}catch(e){found=e instanceof SummaryJobError?e.code:'UNSAFE_ERROR';}assert.equal(found,code);}
async function rejectedSQL(sql:string,values:unknown[],code='23514'){let found='';try{await pool.query(sql,values);}catch(e){found=(e as any).code;}assert.equal(found,code);}
async function fixture(options:Partial<SummaryJobConfig>={}){
 const patientId=randomUUID(),doc=randomUUID();ownedPatients.push(patientId);
 await pool.query("INSERT INTO public.patients(id,email,password_hash,full_name,account_status,email_verified_at) VALUES($1,$2,$3,'Synthetic summary','active',clock_timestamp())",[patientId,patientId+'@example.invalid','$argon2id$v=19$m=65536,t=3,p=1$syntheticSalt$syntheticHashNotAnActualPassword']);
 const original=syntheticOriginalMetadata('pdf');
 await pool.query(`INSERT INTO public.medical_documents(id,patient_id,s3_bucket,s3_object_key,original_filename,file_type,category,content_type,size_bytes,sha256)
  VALUES($1::uuid,$2::uuid,'synthetic-summary',$1::uuid::text,'synthetic.pdf','pdf','lab_report',$3,$4,$5)`,
 [doc,patientId,original.contentType,original.sizeBytes,original.sha256]);
 const ocr=createProcessingService(createProcessingRepository(pool,getProcessingConfig(),patientId));const oc=(await ocr.claim())!;
 await ocr.persistExtraction({documentId:doc,patientId,token:oc.lease_token!},{text:golden.input.source.text,method:'pdf_text',extractor:{name:'synthetic-summary',version:'fixture-v1'},source:{sha256:'a'.repeat(64),pageCount:1,pages:[{page:1,method:'pdf_text'}]}});
 const r=createSummaryJobRepository(pool,patientId,{...defaultSummaryJobConfig,...options});
 const s=await r.captureSnapshot(doc);return {patientId,doc,r,s};
}
async function queued(options:Partial<SummaryJobConfig>={}){const f=await fixture(options);return {...f,j:await f.r.enqueue(f.s.id,facts(f.s),pipeline)};}
async function state(id:string){return (await pool.query('SELECT * FROM public.medical_summary_jobs WHERE id=$1',[id])).rows[0];}
async function expire(id:string){await pool.query("UPDATE public.medical_summary_jobs SET lease_expires_at=clock_timestamp()-interval '1 millisecond' WHERE id=$1",[id]);}
async function replaceExtraction(f:Awaited<ReturnType<typeof fixture>>,body=golden.input.source.text+'\nSynthetic revised finding.'){
 const token=randomUUID();await pool.query("UPDATE public.document_processing_jobs SET state='running',attempt_count=attempt_count+1,started_at=clock_timestamp(),finished_at=NULL,lease_token=$2,lease_expires_at=clock_timestamp()+interval '1 minute',attempt_deadline_at=clock_timestamp()+interval '5 minutes' WHERE document_id=$1",[f.doc,token]);
 await pool.query("UPDATE public.medical_documents SET processing_status='processing' WHERE id=$1",[f.doc]);
 await createProcessingService(createProcessingRepository(pool,getProcessingConfig(),f.patientId)).persistExtraction({documentId:f.doc,patientId:f.patientId,token},{text:body,method:'pdf_text',extractor:{name:'synthetic-summary',version:'fixture-v1'},source:{sha256:'b'.repeat(64),pageCount:1,pages:[{page:1,method:'pdf_text'}]}});
}

test('Summary database lifecycle on isolated PostgreSQL 16',{timeout:180000},async t=>{
 t.afterEach(async()=>{
  const rows=(await pool.query("SELECT id,patient_id FROM public.medical_summary_jobs WHERE patient_id=ANY($1::uuid[]) AND state IN ('pending','retry_wait','running')",[ownedPatients])).rows;
  for(const row of rows)await createSummaryJobRepository(pool,row.patient_id).cancel(row.id);
 });
 try{
 await t.test('isolation marker, PostgreSQL 16 and restricted identity verified',async()=>{const r=(await pool.query("SELECT current_user AS name,current_setting('server_version_num')::int AS v,rolsuper,rolcreatedb FROM pg_roles WHERE rolname=current_user")).rows[0];assert.equal(r.name,'health_wallet_app');assert.ok(r.v>=160000&&r.v<170000);assert.equal(r.rolsuper,false);assert.equal(r.rolcreatedb,false);});
 await t.test('legacy summary and unassociated extraction survived migration unchanged',async()=>{const row=(await pool.query("SELECT summary_text,summary_contract_version FROM public.ai_report_summaries WHERE id='33333333-3333-4333-8333-333333333333'")).rows[0];assert.equal(row.summary_text==='Synthetic legacy summary',true);assert.equal(row.summary_contract_version,null);const r=createSummaryJobRepository(pool,'11111111-1111-4111-8111-111111111111');await failure(()=>r.captureSnapshot('22222222-2222-4222-8222-222222222222'),'SOURCE_INELIGIBLE');await pool.query("INSERT INTO public.document_processing_jobs(document_id,patient_id,state,attempt_count,started_at,finished_at) VALUES('22222222-2222-4222-8222-222222222222','11111111-1111-4111-8111-111111111111','completed',1,clock_timestamp(),clock_timestamp())");await failure(()=>r.captureSnapshot('22222222-2222-4222-8222-222222222222'),'SOURCE_INELIGIBLE');});
 await t.test('repository refuses unscoped and unsafe configuration',async()=>{for(const id of ['',undefined,'patient']){assert.throws(()=>createSummaryJobRepository(pool,id as string),SummaryJobError);}assert.throws(()=>createSummaryJobRepository(pool,randomUUID(),{...defaultSummaryJobConfig,maxAttempts:4}),SummaryJobError);});
 await t.test('snapshots are deduplicated, exact and attempt-bound',async()=>{const f=await fixture();const b=await f.r.captureSnapshot(f.doc);assert.equal(b.id,f.s.id);assert.equal(b.extracted_text===golden.input.source.text,true);assert.equal(b.processing_attempt,1);assert.match(b.source_fingerprint,/^[a-f0-9]{64}$/);});
 await t.test('snapshot cross-patient lookup and capture denied',async()=>{const f=await fixture();const other=createSummaryJobRepository(pool,randomUUID());assert.equal(await other.getSnapshot(f.s.id),undefined);await failure(()=>other.captureSnapshot(f.doc),'SOURCE_INELIGIBLE');});
 await t.test('unfinished extraction cannot become a source',async()=>{const f=await fixture();await pool.query("UPDATE public.document_processing_jobs SET state='running',lease_token=$2,lease_expires_at=clock_timestamp()+interval '1 minute',attempt_deadline_at=clock_timestamp()+interval '5 minutes',finished_at=NULL WHERE document_id=$1",[f.doc,randomUUID()]);await failure(()=>f.r.captureSnapshot(f.doc),'SOURCE_INELIGIBLE');});
 await t.test('snapshot updates and deletes refused by least privileges',async()=>{const f=await fixture();await rejectedSQL('UPDATE public.summary_source_snapshots SET extracted_text=$2 WHERE id=$1',[f.s.id,'synthetic replacement'],'42501');await rejectedSQL('DELETE FROM public.summary_source_snapshots WHERE id=$1',[f.s.id],'42501');});
 await t.test('enqueue validates catalogue grounding before any job commit',async()=>{const f=await fixture();const a=facts(f.s);a[0].evidence.quote='unsupported';await failure(()=>f.r.enqueue(f.s.id,a,pipeline),'INVALID_INPUT');assert.equal((await f.r.discover()).length,0);});
 await t.test('foreign snapshot enqueue denied',async()=>{const f=await fixture();await failure(()=>createSummaryJobRepository(pool,randomUUID()).enqueue(f.s.id,facts(f.s),pipeline),'SOURCE_INELIGIBLE');});
 await t.test('job deduplication preserves original input and scope',async()=>{const f=await queued();const same=await f.r.enqueue(f.s.id,facts(f.s),pipeline);assert.equal(same.id,f.j.id);assert.equal(same.input_sha256,f.j.input_sha256);assert.equal(same.attempt_count,0);});
 await t.test('simultaneous enqueues produce exactly one job',async()=>{const f=await fixture();const jobs=await Promise.all(Array.from({length:6},()=>f.r.enqueue(f.s.id,facts(f.s),pipeline)));assert.equal(new Set(jobs.map(j=>j.id)).size,1);});
 await t.test('same pipeline with changed catalogue refuses silent replacement',async()=>{const f=await queued();const a=facts(f.s);a[0].required=!a[0].required;await failure(()=>f.r.enqueue(f.s.id,a,pipeline),'CONFIG_CONFLICT');});
 await t.test('new pipeline version creates an independent job',async()=>{const f=await queued();const next=await f.r.enqueue(f.s.id,facts(f.s),{...pipeline,model_revision:'2'});assert.notEqual(next.id,f.j.id);});
 await t.test('discovery excludes other patients and cancelled jobs',async()=>{const f=await queued(),g=await queued();assert.equal((await f.r.discover()).every(x=>x.patient_id===f.patientId),true);await f.r.cancel(f.j.id);assert.equal((await f.r.discover()).length,0);await g.r.cancel(g.j.id);});
 await t.test('simultaneous claims have one winner with a random token',async()=>{const f=await queued();const jobs=await Promise.all(Array.from({length:8},()=>f.r.claim()));assert.equal(jobs.filter(Boolean).length,1);const j=jobs.find(Boolean)!;assert.equal(j.attempt_count,1);assert.match(j.lease_token!,/^[a-f0-9-]{36}$/);await f.r.cancel(j.id);});
 await t.test('global concurrency one holds across distinct patients',async()=>{const a=await queued(),b=await queued();const results=await Promise.all([a.r.claim(),b.r.claim()]);assert.equal(results.filter(Boolean).length,1);for(const f of [a,b])await f.r.cancel(f.j.id);});
 await t.test('SKIP LOCKED skips an actually locked candidate',async()=>{const f=await queued();const second=await f.r.enqueue(f.s.id,facts(f.s),{...pipeline,model_revision:'next'});const c=await pool.connect();try{await c.query('BEGIN');await c.query('SELECT id FROM public.medical_summary_jobs WHERE id=$1 FOR UPDATE',[f.j.id]);const job=(await f.r.claim())!;assert.equal(job.id,second.id);await f.r.cancel(job.id);}finally{await c.query('ROLLBACK');c.release();}await f.r.cancel(f.j.id);});
 await t.test('cross-patient job lookup, cancellation and evidence refused',async()=>{const f=await queued();const j=(await f.r.claim())!;const other=createSummaryJobRepository(pool,randomUUID());assert.equal(await other.getJob(j.id),undefined);assert.equal(await other.cancel(j.id),false);assert.equal(await other.heartbeat(claim(j)),false);await failure(()=>other.generationInput(claim(j)),'LEASE_LOST');assert.equal(await other.publish(claim(j),{}),false);await f.r.cancel(j.id);});
 await t.test('generation snapshot has no open transaction during model work',async()=>{const f=await queued();const j=(await f.r.claim())!;const a=await f.r.generationInput(claim(j));assert.equal(summaryInputDigest(a.input),a.context.input_sha256);const rows=await pool.query("SELECT count(*)::int AS n FROM pg_stat_activity WHERE usename=current_user AND state='idle in transaction'");assert.equal(rows.rows[0].n,0);await f.r.cancel(j.id);});
 await t.test('heartbeat cannot extend attempt deadline',async()=>{const f=await queued({leaseMs:1000,attemptMs:1200});const j=(await f.r.claim())!;await delay(20);assert.equal(await f.r.heartbeat(claim(j)),true);const r=(await pool.query('SELECT lease_expires_at<=attempt_deadline_at AS bounded FROM public.medical_summary_jobs WHERE id=$1',[j.id])).rows[0];assert.equal(r.bounded,true);await f.r.cancel(j.id);});
 await t.test('real database clock expiry fences heartbeat and publication',async()=>{const f=await queued({leaseMs:30,attemptMs:80});const j=(await f.r.claim())!;await delay(55);assert.equal(await f.r.heartbeat(claim(j)),false);assert.equal(await f.r.publish(claim(j),golden.output),false);await f.r.cancel(j.id);});
 await t.test('recovery rotates lease and fences old attempt',async()=>{const f=await queued({retryBaseMs:5,retryMaxMs:10});const a=(await f.r.claim())!;await expire(a.id);assert.equal(await f.r.recover(),1);await delay(20);const b=(await f.r.claim())!;assert.equal(b.attempt_count,2);assert.notEqual(a.lease_token,b.lease_token);assert.equal(await f.r.heartbeat(claim(a)),false);assert.equal(await f.r.publish(claim(a),{}),false);assert.equal(await f.r.fail(claim(a),'MODEL_FAILED',true),false);await f.r.cancel(b.id);});
 await t.test('retry scheduling prevents early claims and respects bounds',async()=>{const f=await queued({retryBaseMs:1000,retryMaxMs:1000});const j=(await f.r.claim())!;assert.equal(await f.r.fail(claim(j),'MODEL_TIMEOUT',true),true);assert.equal(await f.r.claim(),undefined);const row=(await pool.query('SELECT next_attempt_at-finished_at<=interval \'1001 milliseconds\' AS bounded FROM public.medical_summary_jobs WHERE id=$1',[j.id])).rows[0];assert.equal(row.bounded,true);await f.r.cancel(j.id);});
 await t.test('retry exhaustion becomes terminal without publishing',async()=>{const f=await queued({maxAttempts:1});const j=(await f.r.claim())!;await expire(j.id);await f.r.recover();assert.equal((await state(j.id)).state,'failed');assert.equal(await f.r.claim(),undefined);assert.equal((await f.r.summaries(f.doc)).length,0);});
 await t.test('cancellation fences active and pending jobs',async()=>{const f=await queued();const j=(await f.r.claim())!;await f.r.cancel(j.id);assert.equal(await f.r.publish(claim(j),{}),false);assert.equal(await f.r.heartbeat(claim(j)),false);assert.equal((await state(j.id)).state,'cancelled');assert.equal(await f.r.cancel(j.id),false);});
 await t.test('current source replacement rejects publication and marks pending source superseded',async()=>{const f=await queued();const j=(await f.r.claim())!;const out=await candidate(f.r,j);await replaceExtraction(f);assert.equal(await f.r.publish(claim(j),out),false);assert.equal(await f.r.heartbeat(claim(j)),false);assert.equal(await f.r.recover(),1);assert.equal((await state(j.id)).state,'superseded');assert.equal((await f.r.discover()).length,0);});
 await t.test('new extraction attempt produces a new immutable snapshot',async()=>{const f=await fixture();await replaceExtraction(f);const s=await f.r.captureSnapshot(f.doc);assert.notEqual(s.id,f.s.id);assert.notEqual(s.source_fingerprint,f.s.source_fingerprint);assert.equal(s.processing_attempt,2);assert.equal((await f.r.getSnapshot(f.s.id))!.source_fingerprint,f.s.source_fingerprint);});
 await t.test('invalid numerical candidate rolls back publication and leaves claim running',async()=>{const f=await queued();const j=(await f.r.claim())!;const out=await candidate(f.r,j);out.reported_findings[0].measurement.value.decimal='999.99';await failure(()=>f.r.publish(claim(j),out),'INVALID_SUMMARY');assert.equal((await state(j.id)).state,'running');assert.equal((await f.r.summaries(f.doc)).length,0);await f.r.cancel(j.id);});
 await t.test('atomic completed publication preserves provenance and OCR state',async()=>{const f=await queued();const before=(await pool.query('SELECT to_jsonb(j) AS j,to_jsonb(d) AS d,to_jsonb(e) AS e FROM public.document_processing_jobs j JOIN public.medical_documents d ON d.id=j.document_id JOIN public.extracted_medical_text e ON e.document_id=j.document_id WHERE j.document_id=$1',[f.doc])).rows[0];const j=(await f.r.claim())!,out=await candidate(f.r,j);assert.equal(await f.r.publish(claim(j),out),true);const saved=(await f.r.summaries(f.doc))[0];assert.equal(saved.processing_status,'completed');assert.equal(saved.accepted_attempt,1);assert.equal(saved.is_current,true);assert.equal(canonicalSummaryJson(saved.structured_output)===canonicalSummaryJson(out),true);assert.equal(saved.input_sha256,j.input_sha256);assert.equal(saved.source_fingerprint,f.s.source_fingerprint);assert.equal((await state(j.id)).state,'completed');const after=(await pool.query('SELECT to_jsonb(j) AS j,to_jsonb(d) AS d,to_jsonb(e) AS e FROM public.document_processing_jobs j JOIN public.medical_documents d ON d.id=j.document_id JOIN public.extracted_medical_text e ON e.document_id=j.document_id WHERE j.document_id=$1',[f.doc])).rows[0];assert.equal(JSON.stringify(before)===JSON.stringify(after),true);});
 await t.test('duplicate publication has one winner and one accepted row',async()=>{const f=await queued();const j=(await f.r.claim())!,out=await candidate(f.r,j);const done=await Promise.all([f.r.publish(claim(j),out),f.r.publish(claim(j),out)]);assert.equal(done.filter(Boolean).length,1);assert.equal((await f.r.summaries(f.doc)).length,1);assert.equal(await f.r.claim(),undefined);});
 await t.test('successful summary survives later pipeline failure',async()=>{const f=await queued();let j=(await f.r.claim())!;await f.r.publish(claim(j),await candidate(f.r,j));const before=(await f.r.summaries(f.doc))[0];await f.r.enqueue(f.s.id,facts(f.s),{...pipeline,model_revision:'failure'});j=(await f.r.claim())!;await f.r.fail(claim(j),'MODEL_FAILED',false);const after=(await f.r.summaries(f.doc))[0];assert.equal(JSON.stringify(before)===JSON.stringify(after),true);});
 await t.test('successful summary retained but reported superseded after reprocessing',async()=>{const f=await queued();const j=(await f.r.claim())!;await f.r.publish(claim(j),await candidate(f.r,j));await replaceExtraction(f);const rows=await f.r.summaries(f.doc);assert.equal(rows.length,1);assert.equal(rows[0].is_current,false);assert.equal(rows[0].processing_status,'completed');});
 await t.test('accepted summary mutation and deletion refused',async()=>{const f=await queued();const j=(await f.r.claim())!;await f.r.publish(claim(j),await candidate(f.r,j));const id=(await f.r.summaries(f.doc))[0].id;await rejectedSQL('UPDATE public.ai_report_summaries SET summary_text=$2 WHERE id=$1',[id,'Synthetic changed']);await rejectedSQL('DELETE FROM public.ai_report_summaries WHERE id=$1',[id]);});
 await t.test('lease expiry while waiting on source lock rolls publication back',async()=>{
  const f=await queued({leaseMs:1000,attemptMs:3000}),j=(await f.r.claim())!,out=await candidate(f.r,j);const lock=await pool.connect();
  try{await lock.query('BEGIN');await lock.query('SELECT document_id FROM public.document_processing_jobs WHERE document_id=$1 FOR UPDATE',[f.doc]);
   const pending=f.r.publish(claim(j),out);const rejection=failure(()=>pending,'LEASE_LOST');await delay(1500);await lock.query('COMMIT');await rejection;
  }finally{await lock.query('ROLLBACK');lock.release();}
  assert.equal((await f.r.summaries(f.doc)).length,0);assert.equal((await state(j.id)).state,'running');await f.r.cancel(j.id);
 });
 await t.test('deferred constraint rejects orphan publication and rolls back',async()=>{
  const f=await queued(),j=(await f.r.claim())!,out=await candidate(f.r,j);const c=await pool.connect();let code='';
  try{await c.query('BEGIN');await c.query(`INSERT INTO public.ai_report_summaries(document_id,patient_id,summary_text,processing_status,generated_at,
    summary_contract_version,source_snapshot_id,summary_job_id,source_fingerprint,pipeline_fingerprint,input_sha256,structured_output,provenance,accepted_attempt,publication_token)
    SELECT j.document_id,j.patient_id,'Synthetic direct publication','completed',clock_timestamp(),1,s.id,j.id,s.source_fingerprint,j.pipeline_fingerprint,j.input_sha256,$3::jsonb,$4::jsonb,j.attempt_count,j.lease_token
    FROM public.medical_summary_jobs j JOIN public.summary_source_snapshots s ON s.id=j.snapshot_id WHERE j.id=$1 AND j.patient_id=$2`,[j.id,f.patientId,canonicalSummaryJson(out),canonicalSummaryJson(out.provenance)]);
    try{await c.query('COMMIT');}catch(e){code=(e as any).code;}
  }finally{await c.query('ROLLBACK');c.release();}
  assert.equal(code,'23514');assert.equal((await f.r.summaries(f.doc)).length,0);assert.equal((await state(j.id)).state,'running');await f.r.cancel(j.id);
 });
 await t.test('database enforces lease token on direct publication',async()=>{
  const f=await queued(),j=(await f.r.claim())!,out=await candidate(f.r,j);
  await rejectedSQL(`INSERT INTO public.ai_report_summaries(document_id,patient_id,summary_text,processing_status,generated_at,summary_contract_version,source_snapshot_id,summary_job_id,source_fingerprint,pipeline_fingerprint,input_sha256,structured_output,provenance,accepted_attempt,publication_token)
    SELECT j.document_id,j.patient_id,'Synthetic stale publication','completed',clock_timestamp(),1,s.id,j.id,s.source_fingerprint,j.pipeline_fingerprint,j.input_sha256,$3::jsonb,$4::jsonb,j.attempt_count,$5
    FROM public.medical_summary_jobs j JOIN public.summary_source_snapshots s ON s.id=j.snapshot_id WHERE j.id=$1 AND j.patient_id=$2`,[j.id,f.patientId,canonicalSummaryJson(out),canonicalSummaryJson(out.provenance),randomUUID()]);
  assert.equal((await f.r.summaries(f.doc)).length,0);await f.r.cancel(j.id);
 });
 await t.test('direct insertion cannot fabricate an already completed job',async()=>{
  const f=await queued();const newId=randomUUID();
  await rejectedSQL(`WITH source AS(SELECT j.*,j.pipeline_config||'{"model_revision":"invalid-direct-insert"}'::jsonb AS config,
    jsonb_set(j.canonical_input::jsonb,'{scope,request_id}',to_jsonb($2::text))::text AS body FROM public.medical_summary_jobs j WHERE j.id=$1)
    INSERT INTO public.medical_summary_jobs(id,snapshot_id,document_id,patient_id,pipeline_config,pipeline_fingerprint,catalogue_sha256,canonical_input,input_sha256,state,attempt_count,started_at,finished_at,completion_token)
    SELECT $2::uuid,snapshot_id,document_id,patient_id,config,public.summary_digest(config::text),catalogue_sha256,body,public.summary_digest(body),'completed',1,clock_timestamp(),clock_timestamp(),$3 FROM source`,[f.j.id,newId,randomUUID()]);
  assert.equal(await f.r.getJob(newId),undefined);
 });
 await t.test('ownership and immutable job identity constrained in SQL',async()=>{const f=await queued();await rejectedSQL('UPDATE public.medical_summary_jobs SET patient_id=$2 WHERE id=$1',[f.j.id,randomUUID()]);await rejectedSQL('UPDATE public.medical_summary_jobs SET canonical_input=$2 WHERE id=$1',[f.j.id,'{}']);await rejectedSQL('UPDATE public.medical_summary_jobs SET state=\'completed\',finished_at=clock_timestamp(),completion_token=$2 WHERE id=$1',[f.j.id,randomUUID()]);});
 await t.test('recovery never touches a foreign patient or OCR jobs',async()=>{const f=await queued();const j=(await f.r.claim())!;await expire(j.id);assert.equal(await createSummaryJobRepository(pool,randomUUID()).recover(),0);assert.equal((await state(j.id)).state,'running');await f.r.cancel(j.id);});
 await t.test('safe repository failures omit driver payloads and have no cause',async()=>{const r=createSummaryJobRepository({async connect(){throw Error('SYNTHETIC_SECRET_SENTINEL');}},randomUUID());let error:any;try{await r.discover();}catch(e){error=e;}assert.equal(error.code,'DATABASE_UNAVAILABLE');assert.equal(String(error).includes('SYNTHETIC_SECRET_SENTINEL'),false);assert.equal(error.cause,undefined);});
 }finally{await pool.end();}
});
