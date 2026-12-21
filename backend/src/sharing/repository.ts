import {randomUUID,randomBytes,timingSafeEqual} from 'node:crypto';
import type {PatientDatabase,PatientConnection} from '../patients/repository.js';
import {challengeOtpHash,generateOtpCode,transaction,secretHash,secretId} from '../auth/security-repository.js';
import type {SecurityMailer} from '../auth/routes.js';
import type {SharingConfig} from './config.js';
import {ApiError} from '../http/errors.js';
export const shareDenied=()=>new ApiError(403,'SHARE_ACCESS_DENIED','Sharing authorization is invalid or expired.');
export interface DoctorScope {patientId:string;grantId:string;sessionHash:string;permittedDocumentIds:string[];}
// Phase 7 (PROPOSED FR-059, FR-061): what the patient chose. 'full' means every eligible record at creation time, copied into the grant's own list.
export interface GrantScopeChoice {mode:'restricted'|'full';includeAllergies:boolean;includeFamilyHistory:boolean;}
export const FULL_SHARE_MAX_DOCUMENTS=Math.min(1000,Math.max(1,Number(process.env.FULL_SHARE_MAX_DOCUMENTS)||500));   // resource safeguard, not a policy: measured in docs/PHASE_8_FULL_SHARING_SCALABILITY.md; hard ceiling 1000
export async function shareEvent(db:PatientDatabase,event:string,grantId?:string){await db.query('INSERT INTO doctor_share_events(grant_id,event) VALUES($1,$2)',[grantId??null,event]);}
const equal=(a:string,b:string)=>a.length===b.length&&timingSafeEqual(Buffer.from(a),Buffer.from(b));
export function createSharingRepository(db:PatientDatabase,config:SharingConfig,verificationHashKey?:Uint8Array){
 async function grant(c:PatientDatabase,token:string,lock=false){
  if(!/^sh1\.[a-f0-9]{64}$/.test(token))return undefined;
  if(lock){const owner=(await c.query('SELECT patient_id FROM doctor_sharing_grants WHERE token_digest=$1',[Buffer.from(secretHash('share',token),'hex')])).rows[0];if(!owner)return undefined;await c.query('SELECT id FROM patients WHERE id=$1 FOR UPDATE',[owner.patient_id]);}
  return (await c.query(`SELECT g.*,(g.revoked_at IS NULL AND g.expires_at>clock_timestamp()) live,(g.expires_at<=clock_timestamp()) expired,p.security_version current_security_version FROM doctor_sharing_grants g JOIN patients p ON p.id=g.patient_id WHERE g.token_digest=$1 AND p.account_status='active' AND p.email_verified_at IS NOT NULL AND g.patient_security_version=p.security_version ${lock?'FOR UPDATE OF g':''}`,[Buffer.from(secretHash('share',token),'hex')])).rows[0];
 }
 const live=(g:any)=>g&&g.live===true;
 async function denial(c:PatientDatabase,g:any){await shareEvent(c,g&&g.expired===true?'expiry_denied':'denied',g?.id);}
 return {
 async create(patient:string,session:string,ids:string[],kind:'qr_code'|'unique_link',email?:string,ttlSeconds?:number,label?:string,choice:GrantScopeChoice={mode:'restricted',includeAllergies:false,includeFamilyHistory:false}){return transaction(db,async c=>{
  await c.query('SELECT id FROM patients WHERE id=$1 FOR UPDATE',[patient]);
  const p=(await c.query(`SELECT p.security_version FROM patients p JOIN patient_auth_sessions s ON s.patient_id=p.id WHERE p.id=$1 AND s.id=$2 AND p.account_status='active' AND p.email_verified_at IS NOT NULL AND s.security_version=p.security_version AND s.revoked_at IS NULL AND s.expires_at>clock_timestamp() AND s.idle_expires_at>clock_timestamp()`,[patient,session])).rows[0];if(!p)throw shareDenied();
  const full=choice.mode==='full';
  // Full mode: the eligible set is read here, under the same patient lock, and then fixed as this grant's list. The same eligibility test as restricted mode.
  const docs=(await c.query(full?`SELECT id FROM medical_documents WHERE patient_id=$1 AND access_state='active' AND sha256 IS NOT NULL AND size_bytes>0 ORDER BY id FOR SHARE`:`SELECT id FROM medical_documents WHERE patient_id=$1 AND id=ANY($2::uuid[]) AND access_state='active' AND sha256 IS NOT NULL AND size_bytes>0 ORDER BY id FOR SHARE`,full?[patient]:[patient,ids])).rows;
  if(full){if(!docs.length)throw new ApiError(400,'INVALID_SHARE_SELECTION','You have no accessible original records to share.');if(docs.length>FULL_SHARE_MAX_DOCUMENTS)throw new ApiError(400,'FULL_SHARE_TOO_LARGE','Too many records for full sharing. Select records instead.');ids=docs.map((d:any)=>d.id);}
  else if(docs.length!==ids.length)throw new ApiError(400,'INVALID_SHARE_SELECTION','Select only your currently accessible original records.');
  const id=randomUUID(),token='sh1.'+randomBytes(32).toString('hex');
  const row=(await c.query(`INSERT INTO doctor_sharing_grants(id,patient_id,doctor_email,sharing_method,token_digest,expires_at,recipient_bound,patient_security_version,label,mode,include_allergies,include_family_history,eligible_count_at_grant) VALUES($1,$2,$3,$4,$5,clock_timestamp()+$6*interval '1 second',$7,$8,$9,$10,$11,$12,$13) RETURNING id,sharing_method,created_at,expires_at,revoked_at,label,mode,include_allergies,include_family_history`,[id,patient,email??'unclaimed@example.invalid',kind,Buffer.from(secretHash('share',token),'hex'),ttlSeconds??(kind==='qr_code'?config.qrSeconds:config.linkSeconds),!!email,p.security_version,label??null,choice.mode,choice.includeAllergies,choice.includeFamilyHistory,ids.length])).rows[0];
  const ins=await c.query('INSERT INTO sharing_grant_documents(grant_id,document_id,patient_id) SELECT $1,x,$3 FROM unnest($2::uuid[]) AS x RETURNING 1',[id,ids,patient]);if(ins.rows.length!==ids.length)throw new ApiError(500,'SHARE_SCOPE_INCOMPLETE','Share could not be created.');   // one bulk insert; the grant is never created with fewer records than were eligible
  await shareEvent(c,'created',id);return {grant:{...row,document_count:ids.length,view_count:0,last_viewed_at:null},token};
 });},
 // Phase 8: the patient can page through exactly which records a grant covers (keyset pagination, at most 100 per page).
 async scopeDocuments(id:string,patient:string,after:string|null,limit:number){
  const g=(await db.query('SELECT id,mode,eligible_count_at_grant FROM doctor_sharing_grants WHERE id=$1 AND patient_id=$2',[id,patient])).rows[0];if(!g)return null;
  const rows=(await db.query('SELECT m.document_id FROM sharing_grant_documents m WHERE m.grant_id=$1 AND m.patient_id=$2 AND ($3::uuid IS NULL OR m.document_id>$3::uuid) ORDER BY m.document_id LIMIT $4',[id,patient,after,limit+1])).rows;
  const more=rows.length>limit;return {mode:g.mode,total:(await db.query('SELECT count(*)::int n FROM sharing_grant_documents WHERE grant_id=$1',[id])).rows[0].n as number,document_ids:rows.slice(0,limit).map((r:any)=>r.document_id as string),next_after:more?rows[limit-1].document_id as string:null};
 },
 async revoke(id:string,patient:string){return transaction(db,async c=>{const g=(await c.query('SELECT id,revoked_at FROM doctor_sharing_grants WHERE id=$1 AND patient_id=$2 FOR UPDATE',[id,patient])).rows[0];if(!g)return false;if(!g.revoked_at){await c.query('UPDATE doctor_sharing_grants SET revoked_at=clock_timestamp(),authorization_version=authorization_version+1 WHERE id=$1',[id]);await c.query('UPDATE doctor_share_sessions SET revoked_at=clock_timestamp() WHERE grant_id=$1 AND revoked_at IS NULL',[id]);await shareEvent(c,'revoked',id);}return true;});},
 async list(patient:string){return (await db.query(`SELECT g.id,g.sharing_method,g.created_at,g.expires_at,g.revoked_at,g.label,g.mode,g.include_allergies,g.include_family_history,COALESCE(d.document_count,0)::int AS document_count,COALESCE(e.view_count,0)::int AS view_count,e.last_viewed_at FROM doctor_sharing_grants g LEFT JOIN (SELECT grant_id,COUNT(*)::int AS document_count FROM sharing_grant_documents GROUP BY grant_id) d ON d.grant_id=g.id LEFT JOIN (SELECT grant_id,COUNT(*)::int AS view_count,MAX(occurred_at) AS last_viewed_at FROM doctor_share_events WHERE event IN ('opened','authorized') GROUP BY grant_id) e ON e.grant_id=g.id WHERE g.patient_id=$1 ORDER BY g.created_at DESC LIMIT 100`,[patient])).rows;},
 async open(token:string){const g=await grant(db,token);if(!live(g)){await denial(db,g);throw shareDenied();}await shareEvent(db,'opened',g!.id);return {requires_email_otp:true,sharing_method:g!.sharing_method,expires_at:g!.expires_at};},
 async requestOtp(token:string,email:string,name:string,organization:string|null,mailer:SecurityMailer){
  if(!verificationHashKey)throw new ApiError(503,'SHARING_UNAVAILABLE','Record sharing is temporarily unavailable.');
  return transaction(db,async c=>{
   const g=await grant(c,token,true);if(!live(g)||g!.recipient_bound&&g!.doctor_email!==email){await denial(c,g);return null;}
   const recent=(await c.query<{id:string;expires_in:number;resend_after:number}>(`SELECT id,
    GREATEST(0,CEIL(EXTRACT(EPOCH FROM expires_at-clock_timestamp())))::int expires_in,
    GREATEST(0,CEIL(EXTRACT(EPOCH FROM created_at+$2*interval '1 second'-clock_timestamp())))::int resend_after
    FROM doctor_otp_challenges WHERE grant_id=$1 AND created_at>clock_timestamp()-$2*interval '1 second'
    ORDER BY created_at DESC LIMIT 1`,[g!.id,config.resendSeconds])).rows[0];
   if(recent)return {challenge_id:recent.id,expires_in:recent.expires_in,resend_after:recent.resend_after};
   if(!g!.recipient_bound)await c.query('UPDATE doctor_sharing_grants SET doctor_email=$2,recipient_bound=true WHERE id=$1',[g!.id,email]);
   await c.query("UPDATE patient_auth_challenges c SET consumed_at=clock_timestamp() FROM doctor_otp_challenges d WHERE d.auth_challenge_id=c.id AND d.grant_id=$1 AND c.consumed_at IS NULL",[g!.id]);
   await c.query('UPDATE doctor_share_sessions SET revoked_at=clock_timestamp() WHERE grant_id=$1 AND revoked_at IS NULL',[g!.id]);
   const id=randomUUID(),code=generateOtpCode(),otp=id+'.'+code;
   const hash=challengeOtpHash('doctor_share_otp',g!.patient_id,email,id,code,verificationHashKey);
   await c.query(`INSERT INTO patient_auth_challenges(id,patient_id,purpose,token_hash,expires_at,security_version) VALUES($1,$2,'doctor_share_otp',$3,LEAST($4::timestamptz,clock_timestamp()+$5*interval '1 second'),$6)`,[id,g!.patient_id,hash,g!.expires_at,config.otpSeconds,g!.current_security_version]);
   await c.query(`INSERT INTO doctor_otp_challenges(id,grant_id,patient_id,doctor_email,otp_verifier,verifier_key_version,expires_at,auth_challenge_id,doctor_name,organization) VALUES($1,$2,$3,$4,$5,'hmac-sha256-context-v1',LEAST($6::timestamptz,clock_timestamp()+$7*interval '1 second'),$1,$8,$9)`,[id,g!.id,g!.patient_id,email,Buffer.from(hash,'hex'),g!.expires_at,config.otpSeconds,name,organization]);
   if(!mailer.enqueue)throw new ApiError(503,'SHARING_EMAIL_UNAVAILABLE','Sharing email is temporarily unavailable.');await mailer.enqueue({to:email,purpose:'doctor_share_otp',token:otp,expiresIn:config.otpSeconds},c);
   await shareEvent(c,'otp_requested',g!.id);return {challenge_id:id,expires_in:config.otpSeconds,resend_after:config.resendSeconds};
  });
 },
 async verify(token:string,email:string,id:string,otp:string){if(!verificationHashKey)throw new ApiError(503,'SHARING_UNAVAILABLE','Record sharing is temporarily unavailable.');return transaction(db,async c=>{
  const g=await grant(c,token,true);if(!live(g)){await denial(c,g);return null;}
  const challenge=(await c.query(`SELECT d.*,c.token_hash,c.consumed_at,c.security_version,c.expires_at auth_expires,(c.expires_at>clock_timestamp()) otp_live FROM doctor_otp_challenges d JOIN patient_auth_challenges c ON c.id=d.auth_challenge_id WHERE d.id=$1 AND d.grant_id=$2 AND d.doctor_email=$3 AND c.purpose='doctor_share_otp' FOR UPDATE OF d,c`,[id,g!.id,email])).rows[0];
  if(!challenge||challenge.verified_at||challenge.consumed_at||challenge.attempt_count>=config.attempts||!challenge.otp_live||String(challenge.security_version)!==String(g!.current_security_version)){await shareEvent(c,'otp_failed',g!.id);return null;}
  await c.query('UPDATE doctor_otp_challenges SET attempt_count=attempt_count+1 WHERE id=$1',[id]);
  const legacy=challenge.verifier_key_version==='sha256-purpose-v1';
  const expected=legacy?secretHash('doctor_share_otp',otp):challengeOtpHash('doctor_share_otp',challenge.patient_id,email,id,otp,verificationHashKey);
  const matches=legacy?secretId(otp)===id&&equal(expected,challenge.token_hash):/^[0-9]{6}$/.test(otp)&&equal(expected,challenge.token_hash);
  if(!matches){if(challenge.attempt_count+1>=config.attempts)await c.query('UPDATE patient_auth_challenges SET consumed_at=clock_timestamp() WHERE id=$1',[id]);await shareEvent(c,'otp_failed',g!.id);return null;}
  await c.query('UPDATE doctor_otp_challenges SET verified_at=clock_timestamp() WHERE id=$1',[id]);await c.query('UPDATE patient_auth_challenges SET consumed_at=clock_timestamp() WHERE id=$1',[id]);
  const sessionId=randomUUID(),session='ds1.'+sessionId+'.'+randomBytes(32).toString('hex');
  const row=(await c.query(`INSERT INTO doctor_share_sessions(id,grant_id,patient_id,doctor_email,doctor_name,organization,challenge_id,token_hash,grant_version,patient_security_version,expires_at) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,LEAST($11::timestamptz,clock_timestamp()+$12*interval '1 second')) RETURNING expires_at`,[sessionId,g!.id,g!.patient_id,email,challenge.doctor_name,challenge.organization,id,secretHash('doctor_session',session),g!.authorization_version,g!.current_security_version,g!.expires_at,config.sessionSeconds])).rows[0];await shareEvent(c,'otp_verified',g!.id);return {access_token:session,expires_at:row!.expires_at};
 });},
 // Phase 7 (PROPOSED FR-060, FR-063): consent scope plus patient-reported entries, only where the grant includes them. The database function re-checks the session.
 async clinicalContext(sessionHash:string){const r=(await db.query('SELECT public.doctor_clinical_context($1) AS context',[sessionHash])).rows[0];if(!r?.context)throw shareDenied();return r.context as Record<string,any>;},
 async resolve(session:string):Promise<DoctorScope>{
  if(!/^ds1\.[a-f0-9-]{36}\.[a-f0-9]{64}$/.test(session)){await shareEvent(db,'denied');throw shareDenied();}
  const hash=secretHash('doctor_session',session);
  const rows=(await db.query('SELECT grant_id,patient_id,document_id FROM public.doctor_current_documents($1)',[hash])).rows;   // one set-based statement (migration 0033); same conditions as doctor_document_current
  if(!rows.length){const g=(await db.query('SELECT s.grant_id id,(s.expires_at<=clock_timestamp() OR g.expires_at<=clock_timestamp()) expired FROM doctor_share_sessions s JOIN doctor_sharing_grants g ON g.id=s.grant_id WHERE s.token_hash=$1',[hash])).rows[0];await denial(db,g);throw shareDenied();}
  return {patientId:rows[0].patient_id,grantId:rows[0].grant_id,sessionHash:hash,permittedDocumentIds:rows.map(r=>r.document_id)};
 }
 };
}
