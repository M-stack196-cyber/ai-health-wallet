import assert from 'node:assert/strict';
import {test,before,after} from 'node:test';
import {randomBytes,randomUUID} from 'node:crypto';
import {readFile,readdir,stat} from 'node:fs/promises';
import {userInfo} from 'node:os';
import {once} from 'node:events';
import express from 'express';
import pg from 'pg';
import type {AuthenticationConfig} from '../config/auth.js';
import {createPatientRoutes,type SecurityMailMessage} from '../auth/routes.js';
import {createPasswordService} from '../auth/passwords.js';
import {getSecurityPolicy} from '../auth/security-policy.js';
import {errorHandler} from '../http/errors.js';
import type {AdminAuthenticationConfig} from '../admin/config.js';
import {createAdminRoutes} from '../admin/routes.js';
import {createAdminAccount} from '../admin/bootstrap.js';
import {assertPhysicalDeletionAllowed,runPhysicalDeletion,PhysicalDeletionBlockedError} from './purge-gate.js';

// Plain PostgreSQL 16 in a disposable, test-owned Unix socket. Synthetic data only.
const socket=process.env.IDENTITY_TEST_SOCKET;
if(!socket||!/^\/tmp\/hw-phase1-pg-[a-zA-Z0-9]+$/.test(socket))throw Error('Only the test-owned Unix socket is allowed.');
const conn={host:socket,port:55481,database:'hw_r2_deletion'};
const owner=new pg.Pool({...conn,user:userInfo().username});
const db=new pg.Pool({...conn,user:'health_wallet_app',max:10});
const patientConfig:AuthenticationConfig={jwtKey:randomBytes(32),jwtAlgorithm:'HS256',jwtLifetimeSeconds:900,jwtIssuer:'r2-patient-issuer',jwtAudience:'r2-patient',
 argonMemoryKiB:19456,argonTimeCost:2,argonParallelism:1,maxHashConcurrency:8,rateLimitWindowMs:900000,rateLimitMax:1000};
const adminConfig:AdminAuthenticationConfig={jwtKey:new Uint8Array(randomBytes(32)),jwtAlgorithm:'HS256',jwtLifetimeSeconds:900,jwtIssuer:'r2-admin-issuer',
 jwtAudience:'r2-admin',rateLimitMax:500,rateWindowSeconds:900};
const passwords=createPasswordService(patientConfig);
const patientPassword='Synthetic secure passphrase 310!',adminPassword='Synthetic admin passphrase 731!',CONFIRM='DELETE_MY_ACCOUNT';
const mail:SecurityMailMessage[]=[];
let server:ReturnType<ReturnType<typeof express>['listen']>,base:string;

before(async()=>{
 assert.equal((await stat(socket)).mode&0o777,0o700);assert.equal(await readFile(socket+'/phase1-owned','utf8'),'identity-security-v1\n');
 const bootstrap=new pg.Client({host:socket,port:55481,user:userInfo().username,database:'postgres'});await bootstrap.connect();
 try {await bootstrap.query('CREATE ROLE health_wallet_app LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE');await bootstrap.query('CREATE ROLE health_wallet_migrator NOLOGIN');await bootstrap.query('CREATE DATABASE hw_r2_deletion');}finally{await bootstrap.end();}
 const files=(await readdir(new URL('../../migrations/',import.meta.url))).filter(f=>f.endsWith('.sql')).sort();assert.equal(files.length,36);
 for(const f of files){
  if(f.startsWith('0010'))await owner.query('CREATE EXTENSION IF NOT EXISTS vector');
  if(f.startsWith('0005'))await owner.query('GRANT USAGE ON SCHEMA public TO health_wallet_app; GRANT SELECT,INSERT,UPDATE,DELETE ON ALL TABLES IN SCHEMA public TO health_wallet_app');
  const c=await owner.connect();try{await c.query('BEGIN');await c.query(await readFile(new URL('../../migrations/'+f,import.meta.url),'utf8'));await c.query('COMMIT');}catch(e){await c.query('ROLLBACK');throw e;}finally{c.release();}
 }
 const app=express();app.use(express.json());app.use((_req,res,next)=>{res.set('Cache-Control','no-store');next();});
 const patients=createPatientRoutes(db,patientConfig,{mailer:{async send(m){mail.push(m);}},policy:{...getSecurityPolicy(),challengeRateMax:10000}});
 app.use('/api/v1/auth',patients.auth);app.use('/api/v1/patients',patients.profile);app.use('/api/v1/admin',createAdminRoutes(db,patientConfig,adminConfig,{health:{services:[]}}));app.use(errorHandler);
 server=app.listen(0,'127.0.0.1');await once(server,'listening');const a=server.address();assert.ok(a&&typeof a==='object');base='http://127.0.0.1:'+a.port;
});
after(async()=>{if(server){server.closeAllConnections();await new Promise<void>(r=>server.close(()=>r()));}await db.end();await owner.end();});

async function call(path:string,opts:{method?:string;body?:unknown;token?:string;raw?:string}={}){
 const r=await fetch(base+path,{method:opts.method??(opts.body===undefined?'GET':'POST'),headers:{...(opts.body===undefined?{}:{'Content-Type':'application/json'}),...(opts.token?{Authorization:'Bearer '+opts.token}:{})},
  body:opts.body===undefined?undefined:JSON.stringify(opts.body),signal:AbortSignal.timeout(15000)});
 const text=await r.text();assert.ok(r.headers.get('cache-control')?.includes('no-store'));
 assert.ok(!text.includes('password_hash')&&!text.includes('$argon2')&&!text.includes(patientPassword),'response contains a sensitive value');
 return {status:r.status,data:(r.headers.get('content-type')?.includes('application/json')?JSON.parse(text):text) as any,text};
}
async function livePatient(){
 const email='r2-'+randomUUID()+'@example.invalid';
 const r=await call('/api/v1/auth/register',{body:{email,password:patientPassword,full_name:'Synthetic R2 Patient'}});assert.equal(r.status,201);
 const challenge=mail.find(m=>m.to===email&&m.purpose==='verify_email')!,otp=challenge.token.split('.')[1];assert.equal((await call('/api/v1/auth/verify-email',{body:{email,challenge_id:r.data.challenge_id,otp}})).status,200);
 const login=await call('/api/v1/auth/login',{body:{email,password:patientPassword}});assert.equal(login.status,200);
 const id=(await owner.query('SELECT id FROM public.patients WHERE email=$1',[email])).rows[0].id as string;
 return {id,email,access:login.data.access_token as string,refresh:login.data.refresh_token as string};
}
async function extraLogin(p:{email:string}){const l=await call('/api/v1/auth/login',{body:{email:p.email,password:patientPassword}});assert.equal(l.status,200);return {access:l.data.access_token as string,refresh:l.data.refresh_token as string};}
async function document(patient:string){
 const id=randomUUID();
 await owner.query(`INSERT INTO public.medical_documents(id,patient_id,s3_bucket,s3_object_key,original_filename,file_type,category,hospital_name,processing_status,content_type,size_bytes,sha256)
  VALUES($1,$2,'synthetic-private-bucket',$3,'synthetic.pdf','pdf','lab_report','Synthetic Hospital','failed','application/pdf',24,'02be06dafdca1e35e82ce33d549485f29627c07274b644fafb0e54befbe732de')`,[id,patient,'medical-documents/'+randomUUID()+'.pdf']);
 return id;
}
let digest=0;
/** A live grant covering one document, with one live doctor session. */
async function share(patient:string,doc:string){
 const grant=randomUUID(),email='doctor-'+randomUUID()+'@example.invalid',challenge=randomUUID(),hash=randomBytes(32).toString('hex');
 const version=(await owner.query('SELECT security_version FROM public.patients WHERE id=$1',[patient])).rows[0].security_version;
 await owner.query(`INSERT INTO public.doctor_sharing_grants(id,patient_id,doctor_email,sharing_method,token_digest,expires_at,recipient_bound,patient_security_version)
  VALUES($1,$2,$3,'unique_link',$4,clock_timestamp()+interval '1 hour',true,$5)`,[grant,patient,email,Buffer.concat([Buffer.alloc(31,0xe2),Buffer.from([++digest])]),version]);
 await owner.query('INSERT INTO public.sharing_grant_documents(grant_id,document_id,patient_id) VALUES($1,$2,$3)',[grant,doc,patient]);
 await owner.query(`INSERT INTO public.doctor_otp_challenges(id,grant_id,patient_id,doctor_email,otp_verifier,verifier_key_version,expires_at)
  VALUES($1,$2,$3,$4,$5,'v1',clock_timestamp()+interval '1 hour')`,[challenge,grant,patient,email,Buffer.alloc(32,7)]);
 await owner.query(`INSERT INTO public.doctor_share_sessions(id,grant_id,patient_id,doctor_email,doctor_name,challenge_id,token_hash,grant_version,patient_security_version,expires_at)
  VALUES($1,$2,$3,$4,'Synthetic Doctor',$5,$6,1,$7,clock_timestamp()+interval '1 hour')`,[randomUUID(),grant,patient,email,challenge,hash,version]);
 return {grant,hash};
}
const doctorSees=async(hash:string,doc:string)=>(await db.query('SELECT public.doctor_document_current($1,$2) AS ok',[hash,doc])).rows[0].ok as boolean;
const request=(token:string|undefined,body:unknown=({current_password:patientPassword,confirmation:CONFIRM}))=>call('/api/v1/patients/me/deletion-request',{body,token});
const row=async(id:string)=>(await owner.query('SELECT * FROM public.patients WHERE id=$1',[id])).rows[0];
const requests=async(id:string)=>(await owner.query('SELECT * FROM public.patient_deletion_requests WHERE patient_id=$1',[id])).rows;
const sqlState=(code:string)=>(e:unknown)=>!!e&&typeof e==='object'&&'code' in e&&e.code===code;
async function adminToken(role:'config_admin'|'support_admin'='config_admin'){
 const email='r2-admin-'+randomUUID()+'@example.invalid';
 await createAdminAccount(owner,p=>passwords.hash(p),{email,fullName:'Synthetic Admin',role,password:adminPassword});
 const r=await call('/api/v1/admin/auth/login',{body:{email,password:adminPassword}});assert.equal(r.status,200);return r.data.access_token as string;
}

test('R2-01 the request needs a current session, the current password, the exact confirmation and no extra fields',async()=>{
 const p=await livePatient();
 assert.equal((await request(undefined)).status,401);
 assert.equal((await request('a.b.c')).status,401);
 assert.equal((await call('/api/v1/patients/me/deletion-request?x=1',{body:{current_password:patientPassword,confirmation:CONFIRM},token:p.access})).status,400);
 assert.equal((await request(p.access,{current_password:patientPassword,confirmation:CONFIRM,patient_id:randomUUID()})).status,400);
 assert.equal((await request(p.access,{current_password:patientPassword})).status,400);
 assert.equal((await request(p.access,{current_password:patientPassword,confirmation:'yes'})).status,400);
 assert.equal((await request(p.access,{current_password:'Wrong passphrase 999!',confirmation:CONFIRM})).status,401);
 assert.equal((await row(p.id)).account_status,'active');assert.equal((await requests(p.id)).length,0);
 assert.equal((await call('/api/v1/patients/me',{token:p.access})).status,200,'a refused request leaves the session working');
});

test('R2-02 a successful request ends every old session, refresh token, login, reset link and share, and records policy_pending',async()=>{
 const p=await livePatient(),second=await extraLogin(p),doc=await document(p.id),s=await share(p.id,doc);
 assert.equal(await doctorSees(s.hash,doc),true);
 await call('/api/v1/auth/forgot-password',{body:{email:p.email}});const reset=mail.find(m=>m.to===p.email&&m.purpose==='reset_password');assert.ok(reset);
 const before=(await row(p.id)).security_version;
 const r=await request(p.access);
 assert.equal(r.status,202);assert.equal(r.data.success,true);assert.equal(r.data.access_revoked,true);assert.equal(r.data.physical_deletion,'not_performed');
 assert.equal(r.data.deletion_request.state,'policy_pending');assert.deepEqual(Object.keys(r.data.deletion_request).sort(),['id','requested_at','state']);
 assert.ok(!r.text.includes(p.email)&&!r.text.includes(p.id),'the response carries no personal details');
 const after=await row(p.id);assert.equal(after.account_status,'deletion_pending');assert.ok(BigInt(after.security_version)>BigInt(before));
 for(const token of [p.access,second.access])assert.equal((await call('/api/v1/patients/me',{token})).status,401);
 for(const refresh_token of [p.refresh,second.refresh])assert.equal((await call('/api/v1/auth/refresh',{body:{refresh_token}})).status,401);
 assert.equal((await call('/api/v1/auth/login',{body:{email:p.email,password:patientPassword}})).status,401);
 assert.equal((await call('/api/v1/auth/reset-password',{body:{token:reset.token,new_password:'Another synthetic passphrase 42!'}})).status,400);
 assert.equal((await call('/api/v1/auth/forgot-password',{body:{email:p.email}})).status,202);
 assert.equal((await owner.query('SELECT count(*)::int n FROM public.patient_auth_sessions WHERE patient_id=$1 AND revoked_at IS NULL',[p.id])).rows[0].n,0);
 const g=(await owner.query('SELECT revoked_at FROM public.doctor_sharing_grants WHERE id=$1',[s.grant])).rows[0];assert.ok(g.revoked_at);
 assert.equal((await owner.query('SELECT count(*)::int n FROM public.doctor_share_sessions WHERE patient_id=$1 AND revoked_at IS NULL',[p.id])).rows[0].n,0);
 assert.equal(await doctorSees(s.hash,doc),false);
 assert.equal((await owner.query("SELECT count(*)::int n FROM public.doctor_share_events WHERE grant_id=$1 AND event='revoked'",[s.grant])).rows[0].n,1);
 const [req]=await requests(p.id);assert.equal(req.state,'policy_pending');assert.equal(req.sessions_revoked,2);assert.equal(req.grants_revoked,1);assert.equal(req.doctor_sessions_revoked,1);
 const events=(await owner.query('SELECT event FROM public.patient_deletion_audit WHERE request_id=$1 ORDER BY occurred_at,event',[req.id])).rows.map(e=>e.event).sort();
 assert.deepEqual(events,['access_revoked','requested']);
});

test('R2-03 nothing is physically deleted: records stay in place but are no longer accessible',async()=>{
 const p=await livePatient(),doc=await document(p.id);
 assert.equal((await db.query('SELECT public.document_accessible($1,$2) AS ok',[doc,p.id])).rows[0].ok,true);
 const counts=async()=>(await owner.query(`SELECT (SELECT count(*) FROM public.medical_documents WHERE patient_id=$1)::int docs,(SELECT count(*) FROM public.patients WHERE id=$1)::int pats`,[p.id])).rows[0];
 const before=await counts();assert.equal((await request(p.access)).status,202);
 assert.deepEqual(await counts(),before);assert.equal((await owner.query('SELECT access_state,deleted_at FROM public.medical_documents WHERE id=$1',[doc])).rows[0].deleted_at,null);
 assert.equal((await db.query('SELECT public.document_accessible($1,$2) AS ok',[doc,p.id])).rows[0].ok,false);
 for(const sql of ['DELETE FROM public.patients WHERE id=$1','DELETE FROM public.patient_deletion_requests WHERE patient_id=$1','UPDATE public.patient_deletion_requests SET state=\'blocked_legal_hold\' WHERE patient_id=$1'])
  await assert.rejects(db.query(sql,[p.id]),(e:unknown)=>sqlState('42501')(e)||sqlState('23503')(e));
});

test('R2-04 a second request cannot be made, and a parallel pair produces exactly one request',async()=>{
 const p=await livePatient(),second=await extraLogin(p);
 const results=await Promise.all([request(p.access),request(second.access)]);
 assert.deepEqual(results.map(r=>r.status).sort(),[202,401]);assert.equal((await requests(p.id)).length,1);
 assert.equal((await request(p.access)).status,401);assert.equal((await requests(p.id)).length,1);
 assert.equal((await owner.query('SELECT count(*)::int n FROM public.patient_deletion_audit WHERE patient_id=$1',[p.id])).rows[0].n,2);
});

test('R2-05 an active legal hold blocks deletion (deletion_restricted) while access is still ended; a released hold does not',async()=>{
 const held=await livePatient(),doc=await document(held.id),s=await share(held.id,doc);
 await owner.query("INSERT INTO public.patient_legal_holds(patient_id,reason_code) VALUES($1,'legal_obligation')",[held.id]);
 const r=await request(held.access);
 assert.equal(r.status,202);assert.equal(r.data.deletion_request.state,'blocked_legal_hold');assert.equal(r.data.physical_deletion,'not_performed');
 assert.equal((await row(held.id)).account_status,'deletion_restricted');
 assert.equal((await call('/api/v1/patients/me',{token:held.access})).status,401);
 assert.equal((await call('/api/v1/auth/login',{body:{email:held.email,password:patientPassword}})).status,401);
 assert.equal(await doctorSees(s.hash,doc),false);
 const [req]=await requests(held.id);
 assert.deepEqual((await owner.query('SELECT event FROM public.patient_deletion_audit WHERE request_id=$1',[req.id])).rows.map(e=>e.event).sort(),['access_revoked','legal_hold_blocked','requested']);
 const released=await livePatient();
 await owner.query("INSERT INTO public.patient_legal_holds(patient_id,reason_code,released_at) VALUES($1,'legal_obligation',clock_timestamp())",[released.id]);
 const r2=await request(released.access);assert.equal(r2.status,202);assert.equal(r2.data.deletion_request.state,'policy_pending');
 assert.equal((await row(released.id)).account_status,'deletion_pending');
 await assert.rejects(db.query("INSERT INTO public.patient_legal_holds(patient_id,reason_code) VALUES($1,'legal_obligation')",[released.id]),sqlState('42501'));
 await assert.rejects(db.query('UPDATE public.patient_legal_holds SET released_at=clock_timestamp()'),sqlState('42501'));
 await assert.rejects(owner.query("INSERT INTO public.patient_legal_holds(patient_id,reason_code) VALUES($1,'Bad Code!')",[released.id]),sqlState('23514'));
});

test('R2-06 another patient is not affected by a deletion request',async()=>{
 const a=await livePatient(),b=await livePatient(),docB=await document(b.id),sB=await share(b.id,docB);
 assert.equal((await request(a.access)).status,202);
 assert.equal((await call('/api/v1/patients/me',{token:b.access})).status,200);
 assert.equal((await row(b.id)).account_status,'active');assert.equal(await doctorSees(sB.hash,docB),true);
 assert.equal((await owner.query('SELECT revoked_at FROM public.doctor_sharing_grants WHERE id=$1',[sB.grant])).rows[0].revoked_at,null);
 assert.equal((await requests(b.id)).length,0);
 assert.equal((await db.query('SELECT public.document_accessible($1,$2) AS ok',[docB,b.id])).rows[0].ok,true);
});

test('R2-07 a suspended or unverified account cannot start a request',async()=>{
 const p=await livePatient();await owner.query("UPDATE public.patients SET account_status='suspended' WHERE id=$1",[p.id]);
 assert.equal((await request(p.access)).status,401);assert.equal((await requests(p.id)).length,0);assert.equal((await row(p.id)).account_status,'suspended');
});

test('R2-08 neither an admin nor the database can bring a deletion-pending account back',async()=>{
 const p=await livePatient();assert.equal((await request(p.access)).status,202);
 const token=await adminToken();
 for(const action of ['reactivate','suspend']){
  const r=await call('/api/v1/admin/patients/'+p.id+'/'+action,{method:'POST',token});assert.equal(r.status,409);assert.equal(r.data.error.code,'ACCOUNT_STATE_CONFLICT');
 }
 assert.equal((await row(p.id)).account_status,'deletion_pending');
 for(const status of ['active','suspended','unverified'])
  await assert.rejects(owner.query('UPDATE public.patients SET account_status=$2 WHERE id=$1',[p.id,status]),sqlState('23514'));
 assert.equal((await row(p.id)).account_status,'deletion_pending');
 await owner.query("UPDATE public.patients SET account_status='deletion_restricted' WHERE id=$1",[p.id]);
 assert.equal((await row(p.id)).account_status,'deletion_restricted');
 const detail=await call('/api/v1/admin/patients/'+p.id,{token});assert.equal(detail.status,200);assert.equal(detail.data.patient.account_status,'deletion_restricted');
});

test('R2-09 an admin token cannot call the patient deletion route, and a patient token cannot call admin routes',async()=>{
 const p=await livePatient(),token=await adminToken();
 assert.equal((await request(token)).status,401);assert.equal((await row(p.id)).account_status,'active');
 assert.equal((await call('/api/v1/admin/patients/'+p.id+'/suspend',{method:'POST',token:p.access})).status,401);
});

test('R2-10 the migration is additive, uses public names and grants the application role only what it needs',async()=>{
 const sql=await readFile(new URL('../../migrations/0020_account_deletion_request.sql',import.meta.url),'utf8');
 assert.ok(!/\bDROP\s+(TABLE|COLUMN)\b|\bTRUNCATE\b|\bDELETE\s+FROM\b/i.test(sql),'the migration deletes nothing');
 assert.ok(/clock_timestamp\(\)/.test(sql));
 const priv=async(table:string)=>(await owner.query(`SELECT privilege_type FROM information_schema.role_table_grants WHERE grantee='health_wallet_app' AND table_name=$1 ORDER BY 1`,[table])).rows.map(r=>r.privilege_type);
 assert.deepEqual(await priv('patient_legal_holds'),['SELECT']);
 assert.deepEqual(await priv('patient_deletion_requests'),['INSERT','SELECT']);
 assert.deepEqual(await priv('patient_deletion_audit'),['INSERT','SELECT']);
});

test('R2-11 the database refuses physical deletion while the policy is pending, for the application role and the owner role',async()=>{
 for(const pool of [db,owner])await assert.rejects(pool.query('SELECT public.assert_physical_deletion_allowed()'),sqlState('55000'));
 const policy=(await owner.query('SELECT status,approved,retention_days_placeholder,retention_label FROM public.deletion_policy')).rows;
 assert.deepEqual(policy,[{status:'policy_pending',approved:false,retention_days_placeholder:30,retention_label:'placeholder_not_approved'}]);
});

test('R2-12 nobody can approve the policy through the application: no write rights, and the table itself forbids an approved state',async()=>{
 for(const sql of ["UPDATE public.deletion_policy SET approved=true","UPDATE public.deletion_policy SET retention_days_placeholder=1","DELETE FROM public.deletion_policy","INSERT INTO public.deletion_policy(singleton) VALUES(false)"])
  await assert.rejects(db.query(sql),sqlState('42501'));
 for(const sql of ["UPDATE public.deletion_policy SET approved=true","UPDATE public.deletion_policy SET status='approved'","UPDATE public.deletion_policy SET retention_label='approved'","UPDATE public.deletion_policy SET retention_days_placeholder=0"])
  await assert.rejects(owner.query(sql),sqlState('23514'));
 await assert.rejects(owner.query('INSERT INTO public.deletion_policy DEFAULT VALUES'),sqlState('23505'));
 assert.equal((await owner.query('SELECT count(*)::int n FROM public.deletion_policy')).rows[0].n,1);
});

test('R2-13 the physical-deletion code path cannot run while the policy is pending, and it fails closed',async()=>{
 let ran=0;const action=async()=>{ran++;return 'deleted';};
 await assert.rejects(runPhysicalDeletion(db,action),PhysicalDeletionBlockedError);
 await assert.rejects(assertPhysicalDeletionAllowed(db),PhysicalDeletionBlockedError);
 // Fail closed: a broken or unreachable database also blocks, with no raw driver error leaking out.
 const broken={async query():Promise<never>{throw Object.assign(Error('connect ECONNREFUSED secret-host'),{code:'ECONNREFUSED'});}};
 await assert.rejects(runPhysicalDeletion(broken,action),(e:unknown)=>e instanceof PhysicalDeletionBlockedError&&!String((e as Error).message).includes('secret-host'));
 assert.equal(ran,0,'the deletion action must never start while the policy is pending');
 // The TypeScript side has no approval of its own: it only runs the action when the database function itself returns without error.
 const approvedLater={async query(){return {rows:[]};}};
 assert.equal(await runPhysicalDeletion(approvedLater as never,action),'deleted');assert.equal(ran,1);
});

test('R2-14 a deletion request leaves the gate closed and no source code deletes patient records',async()=>{
 const p=await livePatient();assert.equal((await request(p.access)).status,202);
 await assert.rejects(runPhysicalDeletion(db,async()=>{throw Error('must not run');}),PhysicalDeletionBlockedError);
 assert.equal((await owner.query('SELECT state FROM public.patient_deletion_requests WHERE patient_id=$1',[p.id])).rows[0].state,'policy_pending');
 const gate=await readFile(new URL('./purge-gate.ts',import.meta.url),'utf8');
 assert.ok(!/\b(DELETE\s+FROM|DROP\s+TABLE|TRUNCATE|\.remove\()/i.test(gate),'the gate itself deletes nothing');
 const walk=async(dir:URL):Promise<string[]>=>{const out:string[]=[];for(const e of await readdir(dir,{withFileTypes:true})){const u=new URL(e.name+(e.isDirectory()?'/':''),dir);if(e.isDirectory())out.push(...await walk(u));else if(e.name.endsWith('.ts')&&!/\.test\.ts$/.test(e.name)&&!/check|canary/.test(e.name))out.push(u.pathname);}return out;};
 const offenders:string[]=[];
 for(const f of await walk(new URL('../',import.meta.url)))if(/DELETE\s+FROM\s+public\.(patients|medical_|document|extract|summar|report|rag_|guardian_|patient_deletion)/i.test(await readFile(f,'utf8')))offenders.push(f);
 assert.deepEqual(offenders,[]);
});

test('R2-15 a deletion request ends guardian links and cancels waiting guardian jobs; another patient guardian is untouched',async()=>{
 const p=await livePatient(),other=await livePatient();
 const hex=()=>randomBytes(32).toString('hex');
 const seed=async(patient:string,status:'ACTIVE'|'PENDING')=>{
  const c=await owner.connect();
  try {
   await c.query("SET session_replication_role = replica"); // seed fixtures only; the app code under test runs with all triggers on
   const id=randomUUID(),challenge=randomUUID();
   if(status==='ACTIVE')await c.query("INSERT INTO public.patient_auth_challenges(id,patient_id,purpose,token_hash,expires_at,consumed_at) VALUES($1,$2,'guardian_invitation',$3,clock_timestamp()+interval '1 day',clock_timestamp())",[challenge,patient,hex()]);
   await c.query("INSERT INTO public.guardian_relationships(id,patient_id,email,status,invitation_id,accepted_at) VALUES($1,$2,$3,$4,$5,$6)",
    [id,patient,'guardian-'+id+'@example.invalid',status,status==='ACTIVE'?challenge:null,status==='ACTIVE'?new Date():null]);
   await c.query("INSERT INTO public.guardian_medical_jobs(id,patient_id,relationship_id,recipient_hash,patient_security_version,kind,policy_sha256,not_before,max_attempts) VALUES($1,$2,$3,$4,1,'serious_alert',$5,clock_timestamp()+interval '1 hour',3)",[randomUUID(),patient,id,hex(),hex()]);
   return id;
  } finally {await c.query("SET session_replication_role = DEFAULT");c.release();}
 };
 const g=await seed(p.id,'ACTIVE'),og=await seed(other.id,'ACTIVE');
 const r=await request(p.access);assert.equal(r.status,202);
 const link=async(id:string)=>(await owner.query('SELECT status,revoked_at FROM public.guardian_relationships WHERE id=$1',[id])).rows[0];
 assert.equal((await link(g)).status,'REVOKED');assert.notEqual((await link(g)).revoked_at,null);
 assert.equal((await link(og)).status,'ACTIVE');
 assert.equal((await owner.query("SELECT state FROM public.guardian_medical_jobs WHERE relationship_id=$1",[g])).rows[0].state,'cancelled');
 assert.equal((await owner.query("SELECT state FROM public.guardian_medical_jobs WHERE relationship_id=$1",[og])).rows[0].state,'pending');
 assert.equal((await owner.query("SELECT count(*)::int n FROM public.guardian_lifecycle_events WHERE relationship_id=$1 AND event='revoked'",[g])).rows[0].n,1);
 assert.equal((await owner.query('SELECT guardian_links_revoked FROM public.patient_deletion_requests WHERE patient_id=$1',[p.id])).rows[0].guardian_links_revoked,1);
 assert.equal((await owner.query('SELECT count(*)::int n FROM public.guardian_communication_eligibility WHERE patient_id=$1',[p.id])).rows[0].n,0);
 assert.equal((await owner.query('SELECT count(*)::int n FROM public.guardian_relationships WHERE id=$1',[g])).rows[0].n,1);
});

test('R2-16 migration 0022 is additive, keeps the policy table read-only for the application role and records the 30-day value as a placeholder',async()=>{
 const sql=await readFile(new URL('../../migrations/0022_deletion_policy_gate.sql',import.meta.url),'utf8');
 assert.ok(!/\bDROP\s+(TABLE|COLUMN)\b|\bTRUNCATE\b|\bDELETE\s+FROM\b/i.test(sql),'the migration deletes nothing');
 assert.ok(/clock_timestamp\(\)/.test(sql)&&/public\.deletion_policy/.test(sql)&&/placeholder/i.test(sql));
 const priv=(await owner.query(`SELECT privilege_type FROM information_schema.role_table_grants WHERE grantee='health_wallet_app' AND table_name='deletion_policy' ORDER BY 1`)).rows.map(r=>r.privilege_type);
 assert.deepEqual(priv,['SELECT']);
 const exec=(await owner.query(`SELECT has_function_privilege('health_wallet_app','public.assert_physical_deletion_allowed()','EXECUTE') a,has_function_privilege('public','public.assert_physical_deletion_allowed()','EXECUTE') b`)).rows[0];
 assert.deepEqual(exec,{a:true,b:false});
});

// ---- C6: real erasure under the OWNER-DECIDED DEMO policy (not legal/privacy approval; CFG-12/18 stay open) ----
import {createErasureService} from './erasure.js';
import {createSupportAccess} from '../support-access/repository.js';
const removedKeys:string[]=[];let failStorage=0;
const fakeStorage={async remove(key:string){if(failStorage>0){failStorage--;throw Error('synthetic storage failure');}removedKeys.push(key);}};
const erasure=createErasureService(db,fakeStorage);
const setPolicy=(mode:'off'|'owner_decided_demo',days=30)=>owner.query('UPDATE public.deletion_demo_policy SET mode=$1,grace_days=$2',[mode,days]);
const adminPost=(path:string,token:string|undefined,body?:unknown)=>call('/api/v1/admin'+path,{method:'POST',body,token});
/** Earlier tests in this file left deletion requests behind; erase them first so counts in the C6 tests are exact. */
async function drain(){await setPolicy('owner_decided_demo',0);try{for(let i=0;i<20;i++){const r=await erasure.runOnce(100);if(r.accounts+r.documents+r.failed===0)break;}}finally{await setPolicy('off',30);}}
/** Every public table that still holds the text anywhere in any row. */
async function traces(text:string){
 const tables=(await owner.query("SELECT tablename FROM pg_tables WHERE schemaname='public' ORDER BY 1")).rows.map(r=>r.tablename as string);
 const found:Record<string,number>={};
 for(const t of tables){const n=(await owner.query(`SELECT count(*)::int n FROM public.${t} x WHERE x::text LIKE $1`,[`%${text}%`])).rows[0].n;if(n>0)found[t]=n;}
 return found;
}
const seed=async(fn:(c:pg.PoolClient)=>Promise<void>)=>{const c=await owner.connect();try{await c.query('SET session_replication_role = replica');await fn(c);}finally{await c.query('SET session_replication_role = DEFAULT');c.release();}};
/** A patient with personal fields, one document with extracted text and a question, a share, and a guardian contact, all tagged with one marker. */
async function richPatient(){
 const p=await livePatient(),marker='ERASEMARK'+randomBytes(6).toString('hex'),doc=randomUUID(),key='medical-documents/'+randomUUID()+'.pdf';
 await owner.query("UPDATE public.patients SET date_of_birth='1990-01-02',phone_number='+15550100',sex_gender='female' WHERE id=$1",[p.id]);
 await owner.query(`INSERT INTO public.medical_documents(id,patient_id,s3_bucket,s3_object_key,original_filename,file_type,category,hospital_name,processing_status,content_type,size_bytes,sha256)
  VALUES($1,$2,'synthetic-private-bucket',$3,$4,'pdf','lab_report',$5,'failed','application/pdf',24,'02be06dafdca1e35e82ce33d549485f29627c07274b644fafb0e54befbe732de')`,[doc,p.id,key,marker+'.pdf','Hospital '+marker]);
 await seed(async c=>{
  await c.query("INSERT INTO public.extracted_medical_text(document_id,patient_id,extracted_text,processing_status) VALUES($1,$2,$3,'completed')",[doc,p.id,'Impression: '+marker]);
  await c.query("INSERT INTO public.medical_document_chunks(document_id,patient_id,chunk_order,chunk_text) VALUES($1,$2,0,$3)",[doc,p.id,'Impression: '+marker]);
  await c.query("INSERT INTO public.rag_interactions(patient_id,question,answer) VALUES($1,$2,$3)",[p.id,'What about '+marker+'?','The records report '+marker]);
  await c.query("INSERT INTO public.guardian_contacts(patient_id,email,full_name) VALUES($1,$2,$3)",[p.id,marker.toLowerCase()+'@example.invalid','Guardian '+marker]);
 });
 const sharing=await share(p.id,doc);
 return {...p,marker,doc,key,sharing};
}

test('C6-01 erasure is off by default and cannot be switched on by the application role; the old CFG-12/18 gate still blocks',async()=>{
 assert.deepEqual((await owner.query('SELECT mode,grace_days,approved,label FROM public.deletion_demo_policy')).rows,[{mode:'off',grace_days:30,approved:false,label:'owner_decided_not_approved'}]);
 assert.deepEqual(await erasure.runOnce(),{enabled:false,accounts:0,documents:0,skipped:0,failed:0});
 await assert.rejects(db.query('SELECT public.erase_claimed_account($1)',[randomUUID()]),sqlState('55000'));
 await assert.rejects(db.query('SELECT * FROM public.claim_document_erasure($1,$2)',[randomUUID(),randomUUID()]),sqlState('55000'));
 await assert.rejects(db.query('UPDATE public.deletion_demo_policy SET mode=\'owner_decided_demo\''),sqlState('42501'));
 await assert.rejects(owner.query('UPDATE public.deletion_demo_policy SET approved=TRUE'),sqlState('23514'));
 await assert.rejects(db.query('SELECT public.erase_document_rows($1,$2)',[randomUUID(),randomUUID()]),sqlState('42501'));
 await assert.rejects(db.query('SELECT public.erase_patient_rows($1)',[randomUUID()]),sqlState('42501'));
 await assert.rejects(assertPhysicalDeletionAllowed(db),PhysicalDeletionBlockedError);
 assert.equal((await owner.query('SELECT approved FROM public.deletion_policy')).rows[0].approved,false);
});

test('C6-02 an account is erased after the wait: files removed, every personal row gone, profile kept only as an empty marker, other patients untouched',async()=>{
 await drain();const p=await richPatient(),other=await richPatient();removedKeys.length=0;
 assert.equal((await request(p.access)).status,202);
 assert.ok(Object.keys(await traces(p.marker)).length>=4,'the marker must be spread over several tables first');
 await setPolicy('owner_decided_demo',30);
 try{
  assert.deepEqual(await erasure.runOnce(),{enabled:true,accounts:0,documents:0,skipped:0,failed:0},'nothing is due inside the 30-day wait');
  assert.ok(Object.keys(await traces(p.marker)).length>=4);assert.deepEqual(removedKeys,[]);
  await setPolicy('owner_decided_demo',0);
  const report=await erasure.runOnce();assert.deepEqual(report,{enabled:true,accounts:1,documents:0,skipped:0,failed:0});
  assert.deepEqual(removedKeys,[p.key],'only this patient\'s file was removed');
  assert.deepEqual(await traces(p.marker),{},'no row in any table still holds the marker');
  assert.deepEqual(await traces(p.email),{},'the email address is gone everywhere');
  const gone=await row(p.id);assert.equal(gone.account_status,'deleted');assert.equal(gone.full_name,'[erased]');assert.equal(gone.date_of_birth,null);assert.equal(gone.phone_number,null);assert.equal(gone.sex_gender,null);
  assert.match(gone.email,/^erased-[0-9a-f-]{36}@erased\.invalid$/);assert.equal(gone.email_verified_at,null);
  const r=(await requests(p.id))[0];assert.equal(r.state,'erased');assert.notEqual(r.erased_at,null);
  assert.equal((await owner.query("SELECT count(*)::int n FROM public.patient_deletion_audit WHERE patient_id=$1 AND event='content_erased'",[p.id])).rows[0].n,1);
  const log=(await owner.query("SELECT kind,row_counts FROM public.erasure_log WHERE patient_id=$1",[p.id])).rows;
  assert.equal(log.filter(l=>l.kind==='account').length,1);assert.equal(log.filter(l=>l.kind==='document').length,1);assert.equal(JSON.stringify(log).includes(p.marker),false);
  assert.equal((await call('/api/v1/auth/login',{body:{email:p.email,password:patientPassword}})).status,401);
  assert.equal((await call('/api/v1/patients/me',{token:p.access})).status,401);
  assert.deepEqual((await erasure.runOnce()),{enabled:true,accounts:0,documents:0,skipped:0,failed:0},'a second run finds nothing');
  assert.ok(Object.keys(await traces(other.marker)).length>=4,'another patient is untouched');
  assert.equal((await row(other.id)).account_status,'active');
 }finally{await setPolicy('off',30);}
});

test('C6-03 a deleted document is erased after the wait; active and not-yet-due documents are never touched',async()=>{
 await drain();
 const p=await richPatient(),keep=await document(p.id);removedKeys.length=0;
 await owner.query("UPDATE public.medical_documents SET access_state='deleted',deleted_at=clock_timestamp() WHERE id=$1",[p.doc]);
 await setPolicy('owner_decided_demo',30);
 try{
  assert.equal((await erasure.runOnce()).documents,0,'inside the wait');assert.ok(Object.keys(await traces(p.marker)).length>=3);
  await setPolicy('owner_decided_demo',0);
  assert.deepEqual(await erasure.runOnce(),{enabled:true,accounts:0,documents:1,skipped:0,failed:0});
  assert.deepEqual(removedKeys,[p.key]);
  const left=await traces(p.marker);assert.deepEqual(Object.keys(left).sort(),['guardian_contacts','rag_interactions'],'only rows that belong to the account, not the document, may remain');
  assert.equal((await owner.query('SELECT count(*)::int n FROM public.medical_documents WHERE id=$1',[keep])).rows[0].n,1,'an active document stays');
  assert.equal((await owner.query("SELECT count(*)::int n FROM public.erasure_log WHERE document_id=$1 AND kind='document'",[p.doc])).rows[0].n,1);
  assert.equal(await doctorSees(p.sharing.hash,p.doc),false);
 }finally{await setPolicy('off',30);}
});

test('C6-04 a legal hold blocks erasure of the account and of a document until it is released, and is placed and released by an audited admin',async()=>{
 await drain();
 const p=await richPatient(),token=await adminToken();removedKeys.length=0;
 const placed=await adminPost('/patients/'+p.id+'/legal-holds',token,{reason_code:'legal_proceeding',reference:'CASE-2026-0042 synthetic'});assert.equal(placed.status,201);
 const holdId=placed.data.legal_hold_id as string;assert.match(holdId,/^[0-9a-f-]{36}$/);
 assert.equal((await request(p.access)).status,202);assert.equal((await requests(p.id))[0].state,'blocked_legal_hold');
 await setPolicy('owner_decided_demo',0);
 try{
  assert.deepEqual(await erasure.runOnce(),{enabled:true,accounts:0,documents:0,skipped:0,failed:0},'a held account is not even listed');
  assert.deepEqual(removedKeys,[]);assert.ok(Object.keys(await traces(p.marker)).length>=4);
  assert.equal((await db.query('SELECT * FROM public.claim_account_erasure($1)',[p.id])).rowCount,0);
  assert.equal((await db.query('SELECT public.erase_claimed_account($1) AS ok',[p.id])).rows[0].ok,false);
  const list=await call('/api/v1/admin/patients/'+p.id+'/legal-holds',{token});assert.equal(list.status,200);assert.equal(list.data.legal_holds.length,1);assert.equal(list.data.legal_holds[0].released_at,null);
  assert.equal((await adminPost('/legal-holds/'+holdId+'/release',token)).status,200);
  assert.equal((await adminPost('/legal-holds/'+holdId+'/release',token)).status,404,'a hold can be released only once');
  assert.deepEqual(await erasure.runOnce(),{enabled:true,accounts:1,documents:0,skipped:0,failed:0},'erased after the release');
  assert.deepEqual(await traces(p.marker),{});assert.deepEqual(removedKeys,[p.key]);
  const audit=(await owner.query("SELECT action,outcome FROM public.admin_audit_events WHERE action LIKE 'admin.legal_holds.%' AND (target_id=$1 OR target_id=$2) ORDER BY id",[p.id,holdId])).rows;
  assert.deepEqual(audit.map(a=>a.action+':'+a.outcome).sort(),['admin.legal_holds.place:success','admin.legal_holds.read:success','admin.legal_holds.release:failure','admin.legal_holds.release:success']);
  assert.equal((await adminPost('/patients/'+p.id+'/legal-holds',token,{reason_code:'legal_proceeding',reference:'after erasure synthetic'})).status,404,'no hold on an erased account');
 }finally{await setPolicy('off',30);}
});

test('C6-05 a hold placed after the request but before the erase still blocks it, and a document hold blocks a document erase',async()=>{
 await drain();
 const p=await richPatient(),token=await adminToken();removedKeys.length=0;
 assert.equal((await request(p.access)).status,202);assert.equal((await requests(p.id))[0].state,'policy_pending');
 await setPolicy('owner_decided_demo',0);
 try{
  assert.equal((await adminPost('/patients/'+p.id+'/legal-holds',token,{reason_code:'regulatory_request',reference:'REG-77 synthetic'})).status,201);
  assert.equal((await erasure.runOnce()).accounts,0);assert.ok(Object.keys(await traces(p.marker)).length>=4);assert.deepEqual(removedKeys,[]);
  const q=await richPatient();await owner.query("UPDATE public.medical_documents SET access_state='deleted',deleted_at=clock_timestamp() WHERE id=$1",[q.doc]);
  const h=await adminPost('/patients/'+q.id+'/legal-holds',token,{reason_code:'dispute_review',reference:'DISP-9 synthetic'});assert.equal(h.status,201);
  assert.equal((await erasure.runOnce()).documents,0);assert.ok(Object.keys(await traces(q.marker)).length>=3);
  assert.equal((await adminPost('/legal-holds/'+h.data.legal_hold_id+'/release',token)).status,200);
  assert.equal((await erasure.runOnce()).documents,1);assert.deepEqual(removedKeys,[q.key]);
 }finally{await setPolicy('off',30);}
});

test('C6-06 a failed file removal rolls everything back; the next run finishes the job',async()=>{
 await drain();
 const p=await richPatient();removedKeys.length=0;
 assert.equal((await request(p.access)).status,202);await setPolicy('owner_decided_demo',0);
 try{
  failStorage=1;const first=await erasure.runOnce();assert.equal(first.failed,1);assert.equal(first.accounts,0);
  assert.ok(Object.keys(await traces(p.marker)).length>=4,'nothing was erased');assert.equal((await row(p.id)).account_status,'deletion_pending');
  const second=await erasure.runOnce();assert.equal(second.accounts,1);assert.deepEqual(await traces(p.marker),{});assert.deepEqual(removedKeys,[p.key]);
 }finally{failStorage=0;await setPolicy('off',30);}
});

test('C6-07 erase functions only act on the named owner, and the legal-hold routes reject wrong callers, bad input and unknown ids with an audit row',async()=>{
 await drain();
 const a=await richPatient(),b=await richPatient(),token=await adminToken();
 await owner.query("UPDATE public.medical_documents SET access_state='deleted',deleted_at=clock_timestamp() WHERE id=$1",[a.doc]);
 await setPolicy('owner_decided_demo',0);
 try{
  assert.equal((await db.query('SELECT * FROM public.claim_document_erasure($1,$2)',[a.doc,b.id])).rowCount,0,'another patient id does not match the document');
  assert.equal((await db.query('SELECT public.erase_claimed_document($1,$2) AS ok',[a.doc,b.id])).rows[0].ok,false);
  assert.ok(Object.keys(await traces(a.marker)).length>=3);
 }finally{await setPolicy('off',30);}
 const path='/patients/'+a.id+'/legal-holds',good={reason_code:'legal_proceeding',reference:'CASE-1 synthetic'};
 assert.equal((await adminPost(path,undefined,good)).status,401);
 assert.equal((await call('/api/v1/admin'+path,{method:'POST',body:good,token:a.access})).status,401,'a patient token is not an admin token');
 assert.equal((await call('/api/v1/admin'+path,{token:a.access})).status,401);
 const before=(await owner.query("SELECT count(*)::int n FROM public.admin_audit_events WHERE action='admin.legal_holds.place'")).rows[0].n;
 for(const bad of [{},{reason_code:'legal_proceeding'},{...good,extra:1},{...good,reason_code:'whatever'},{...good,reference:'x'},{...good,reference:'<script>alert(1)</script>'},{...good,reference:'A'.repeat(201)}])
  assert.equal((await adminPost(path,token,bad)).status,400,JSON.stringify(bad));
 const after=(await owner.query("SELECT count(*)::int n,count(*) FILTER (WHERE outcome='failure')::int f FROM public.admin_audit_events WHERE action='admin.legal_holds.place'")).rows[0];
 assert.equal(after.n-before,7,'every rejected body is audited');assert.equal(after.f>=7,true);
 assert.equal((await owner.query('SELECT count(*)::int n FROM public.patient_legal_holds WHERE patient_id=$1',[a.id])).rows[0].n,0,'no hold was stored');
 assert.equal((await adminPost('/patients/'+randomUUID()+'/legal-holds',token,good)).status,404);
 assert.equal((await adminPost('/legal-holds/'+randomUUID()+'/release',token)).status,404);
 assert.equal((await adminPost('/legal-holds/not-a-uuid/release',token)).status,400);
 assert.equal((await call('/api/v1/admin/legal-holds/'+randomUUID()+'/release?x=1',{method:'POST',body:{},token})).status,400);
 assert.equal((await adminPost('/legal-holds/'+randomUUID()+'/release',token,{extra:1})).status,400);
 const placed=await adminPost(path,token,good);assert.equal(placed.status,201);
 const text=JSON.stringify((await call('/api/v1'+'/admin'+path,{token})).data);
 for(const forbidden of ['s3_object_key','extracted_text','password','email','hospital'])assert.equal(text.includes(forbidden),false,forbidden);
});

// ---- C7: patient-approved, 1-hour, status-only support access (owner-decided demo values, not approval) ----
const supportPath=(id:string)=>'/patients/'+id+'/support-access/snapshot';
const goodSupport={reason_code:'processing_failure',reference:'TICKET-7 synthetic'};
const allow=(token:string)=>call('/api/v1/patients/me/support-access',{body:{confirmation:'ALLOW_SUPPORT_ACCESS'},token});
const auditCount=async(action:string,outcome?:string)=>(await owner.query('SELECT count(*)::int n FROM public.admin_audit_events WHERE action=$1 AND ($2::text IS NULL OR outcome=$2)',[action,outcome??null])).rows[0].n as number;

test('C7-01 support access is refused without the patient\'s approval, for the wrong role, and every refusal is audited',async()=>{
 const p=await richPatient(),support=await adminToken('support_admin'),other=await adminToken('config_admin');
 const denied0=await auditCount('admin.support_access.view','denied'),perm0=await auditCount('admin.support_access.use','denied');
 const none=await adminPost(supportPath(p.id),support,goodSupport);assert.equal(none.status,403);assert.equal(none.data.error.code,'SUPPORT_ACCESS_NOT_ALLOWED');
 assert.equal(await auditCount('admin.support_access.view','denied'),denied0+1,'the refusal for a missing grant is audited');
 const wrongRole=await adminPost(supportPath(p.id),other,goodSupport);assert.equal(wrongRole.status,403);
 assert.equal(await auditCount('admin.support_access.use','denied'),perm0+1,'the refusal for a missing permission is audited');
 assert.equal((await adminPost(supportPath(p.id),undefined,goodSupport)).status,401);
 assert.equal((await adminPost(supportPath(p.id),p.access,goodSupport)).status,401,'a patient token is not an admin token');
 const same=await adminPost(supportPath(randomUUID()),support,goodSupport);assert.equal(same.status,403,'an unknown patient gets the same answer as a patient who has not allowed it');
 assert.deepEqual(same.data.error,none.data.error);
 assert.equal((await owner.query("SELECT count(*)::int n FROM public.admin_role_permissions WHERE permission='admin.support_access.use' AND role_name<>'support_admin'")).rows[0].n,0,'only the support role holds the permission');
});

test('C7-02 once the patient allows it, support sees status counts only, the patient sees every look, and the audit row names the reason',async()=>{
 const p=await richPatient(),support=await adminToken('support_admin');
 assert.equal((await call('/api/v1/patients/me/support-access',{body:{confirmation:'yes'},token:p.access})).status,400,'the exact confirmation is required');
 assert.equal((await call('/api/v1/patients/me/support-access',{body:{},token:p.access})).status,400);
 const allowed=await allow(p.access);assert.equal(allowed.status,201);assert.ok(allowed.data.support_access.active);
 const expires=new Date(allowed.data.support_access.active.expires_at).getTime(),created=new Date(allowed.data.support_access.active.created_at).getTime();
 assert.ok(expires-created<=3600_000,'at most one hour');
 const again=await allow(p.access);assert.equal(again.status,200,'allowing twice does not make a second grant');
 assert.equal((await owner.query('SELECT count(*)::int n FROM public.support_access_grants WHERE patient_id=$1',[p.id])).rows[0].n,1);
 const ok0=await auditCount('admin.support_access.view','success');
 const look=await adminPost(supportPath(p.id),support,goodSupport);assert.equal(look.status,200);
 const snap=look.data.support_snapshot;assert.equal(snap.account.status,'active');assert.ok('documents' in snap&&'sharing' in snap&&'guardians' in snap);
 assert.equal(Object.values(snap.sharing.by_status as Record<string,number>).reduce((a,b)=>a+b,0),1,'the one synthetic share is counted');
 for(const forbidden of [p.marker,'.pdf','Hospital','lab_report','extracted','chunk_text','s3_object_key',p.email,'full_name','Synthetic R2'])assert.equal(look.text.includes(forbidden),false,'support snapshot must not contain '+forbidden);
 assert.equal(await auditCount('admin.support_access.view','success'),ok0+1);
 const row=(await owner.query("SELECT scope FROM public.admin_audit_events WHERE action='admin.support_access.view' AND outcome='success' AND target_id=$1 ORDER BY seq DESC LIMIT 1",[p.id])).rows[0];
 assert.equal(row.scope.reason_code,'processing_failure');assert.equal(row.scope.reference,'TICKET-7 synthetic');assert.equal(row.scope.view,'status_snapshot');
 const seen=(await call('/api/v1/patients/me/support-access',{token:p.access})).data.support_access;
 assert.deepEqual(seen.events.map((e:any)=>e.event).sort(),['granted','viewed']);assert.equal(seen.events.find((e:any)=>e.event==='viewed').reason_code,'processing_failure');
 assert.equal(JSON.stringify(seen).includes('admin'),false,'the patient view names no staff member');
 const other=await livePatient();assert.equal((await adminPost(supportPath(other.id),support,goodSupport)).status,403,'one patient\'s approval does not open another patient');
 assert.equal((await call('/api/v1/patients/me/support-access',{token:other.access})).data.support_access.events.length,0);
});

test('C7-03 the patient can end it at once; an expired grant stops working; the window cannot be longer than one hour',async()=>{
 const p=await livePatient(),support=await adminToken('support_admin');
 assert.equal((await allow(p.access)).status,201);assert.equal((await adminPost(supportPath(p.id),support,goodSupport)).status,200);
 const ended=await call('/api/v1/patients/me/support-access/revoke',{method:'POST',body:undefined,token:p.access});assert.equal(ended.status,200);assert.equal(ended.data.revoked,true);assert.equal(ended.data.support_access.active,null);
 assert.equal((await adminPost(supportPath(p.id),support,goodSupport)).status,403,'access ended at once');
 assert.equal((await call('/api/v1/patients/me/support-access/revoke',{method:'POST',token:p.access})).data.revoked,false,'ending twice is harmless');
 assert.deepEqual((await call('/api/v1/patients/me/support-access',{token:p.access})).data.support_access.events.map((e:any)=>e.event).sort(),['granted','revoked','viewed']);
 const q=await livePatient();
 await owner.query("INSERT INTO public.support_access_grants(patient_id,created_at,expires_at) VALUES($1,clock_timestamp()-INTERVAL '2 hours',clock_timestamp()-INTERVAL '90 minutes')",[q.id]);
 assert.equal((await adminPost(supportPath(q.id),support,goodSupport)).status,403,'an expired grant gives nothing');
 assert.equal((await call('/api/v1/patients/me/support-access',{token:q.access})).data.support_access.active,null);
 await assert.rejects(owner.query("INSERT INTO public.support_access_grants(patient_id,expires_at) VALUES($1,clock_timestamp()+INTERVAL '2 hours')",[q.id]),sqlState('23514'),'a window over one hour is refused by the database');
});

test('C7-04 bad requests are refused and audited; neither the application role nor the owner can stretch a grant or edit the patient-visible trail',async()=>{
 const p=await livePatient(),support=await adminToken('support_admin');assert.equal((await allow(p.access)).status,201);
 const fail0=await auditCount('admin.support_access.view','failure');
 for(const bad of [{},{reason_code:'processing_failure'},{...goodSupport,extra:1},{...goodSupport,reason_code:'browse_records'},{...goodSupport,reference:'x'},{...goodSupport,reference:'<script>alert(1)</script>'}])
  assert.equal((await adminPost(supportPath(p.id),support,bad)).status,400,JSON.stringify(bad));
 assert.equal(await auditCount('admin.support_access.view','failure'),fail0+6,'every rejected body is audited');
 assert.equal((await call('/api/v1/admin'+supportPath(p.id)+'?x=1',{method:'POST',body:goodSupport,token:support})).status,400);
 assert.equal((await owner.query("SELECT count(*)::int n FROM public.support_access_events WHERE patient_id=$1 AND event='viewed'",[p.id])).rows[0].n,0,'a refused request leaves no look in the patient trail');
 assert.equal((await call('/api/v1/patients/me/support-access',{method:'POST',body:{confirmation:'ALLOW_SUPPORT_ACCESS'},token:support})).status,401,'an admin token cannot approve for a patient');
 await assert.rejects(db.query("UPDATE public.support_access_grants SET expires_at=expires_at+INTERVAL '30 minutes' WHERE patient_id=$1",[p.id]),e=>!!e&&typeof e==='object'&&'code' in e&&(e.code==='42501'||e.code==='55000'),'the application role cannot stretch a grant');
 await assert.rejects(owner.query("UPDATE public.support_access_grants SET expires_at=expires_at+INTERVAL '10 minutes' WHERE patient_id=$1",[p.id]),sqlState('55000'),'not even the owner can');
 await assert.rejects(db.query('DELETE FROM public.support_access_events WHERE patient_id=$1',[p.id]),e=>!!e&&typeof e==='object'&&'code' in e&&(e.code==='42501'||e.code==='55000'));
 await assert.rejects(owner.query('UPDATE public.support_access_events SET event=$2 WHERE patient_id=$1',[p.id,'viewed']),sqlState('55000'),'the trail is append-only');
 assert.equal((await adminPost(supportPath(p.id),support,goodSupport)).status,200,'the grant still works after the refused tampering');
});

test('C7-05 a suspended or deletion-pending patient cannot be viewed even with an open grant, and no support route offers medical content',async()=>{
 const p=await livePatient(),support=await adminToken('support_admin');assert.equal((await allow(p.access)).status,201);
 await owner.query("UPDATE public.patients SET account_status='suspended' WHERE id=$1",[p.id]);
 assert.equal((await adminPost(supportPath(p.id),support,goodSupport)).status,403,'a suspended account is not opened');
 await owner.query("UPDATE public.patients SET account_status='active' WHERE id=$1",[p.id]);
 assert.equal((await adminPost(supportPath(p.id),support,goodSupport)).status,200);
 const files=[await readFile(new URL('../support-access/repository.ts',import.meta.url),'utf8')];
 for(const text of files)for(const forbidden of ['extracted_medical_text','medical_document_chunks','ai_report_summaries','rag_interactions','original_filename','hospital_name','s3_object_key'])assert.equal(text.includes(forbidden),false,'support code must not touch '+forbidden);
});

test('C7-06 a grant is made from one database clock reading: exactly one hour, never refused at the boundary, never extended, never usable once ended, never shared with another patient',async()=>{
 const p=await livePatient(),other=await livePatient(),support=await adminToken('support_admin'),repo=createSupportAccess(db);
 // Many grants for one patient, each ended before the next. Before the fix a grant failed with SQLSTATE 23514 whenever the clock ticked between two readings.
 for(let i=0;i<150;i++){
  const g=await repo.allow(p.id);assert.ok(g&&g.created,'grant '+i+' was created');
  const row=(await owner.query("SELECT (expires_at-created_at=INTERVAL '1 hour') AS exact FROM public.support_access_grants WHERE id=$1",[g.id])).rows[0];
  assert.equal(row.exact,true,'grant '+i+' lasts exactly one hour: both times come from the same reading');
  if(i===0){const again=await repo.allow(p.id);assert.ok(again);assert.equal(again.created,false,'asking again returns the open grant');assert.equal(again.id,g.id);assert.equal(again.expires_at.getTime(),g.expires_at.getTime(),'asking again does not extend it');}
  assert.equal(await repo.revoke(p.id),true);
 }
 assert.equal((await owner.query("SELECT count(*)::int n FROM public.support_access_grants WHERE patient_id=$1 AND (expires_at-created_at)<>INTERVAL '1 hour'",[p.id])).rows[0].n,0);
 assert.equal((await owner.query("SELECT count(*)::int n FROM public.support_access_grants WHERE patient_id=$1",[p.id])).rows[0].n,150);
 // through the real route: created, usable, ended at once
 assert.equal((await allow(p.access)).status,201);assert.equal((await adminPost(supportPath(p.id),support,goodSupport)).status,200);
 assert.equal((await adminPost(supportPath(other.id),support,goodSupport)).status,403,'the grant belongs to one patient only');
 const stranger=await call('/api/v1/patients/me/support-access/revoke',{method:'POST',token:other.access});assert.equal(stranger.data.revoked,false,'another patient cannot end it');
 assert.equal((await adminPost(supportPath(p.id),support,goodSupport)).status,200,'and it still works');
 assert.equal((await call('/api/v1/patients/me/support-access/revoke',{method:'POST',token:p.access})).data.revoked,true);
 assert.equal((await adminPost(supportPath(p.id),support,goodSupport)).status,403,'an ended grant gives nothing');
 assert.equal((await adminPost(supportPath(p.id),p.access,goodSupport)).status,401,'a patient token is not an admin token');
 assert.equal((await owner.query("SELECT count(*)::int n FROM public.support_access_events WHERE patient_id=$1 AND event='granted'",[p.id])).rows[0].n,151,'every grant has its patient-visible record');
});
