import {createGuardianRepository} from '../guardians/repository.js';
import {Router, type Request} from 'express';
import {randomUUID} from 'node:crypto';
import {rateLimit} from 'express-rate-limit';
import type {AuthenticationConfig} from '../config/auth.js';
import {ApiError} from '../http/errors.js';
import {createPatientRepository, type PatientDatabase, type PatientConnection} from '../patients/repository.js';
import {validateLogin,validateRegistration,validateProfilePatch,normalizeEmail,password} from '../patients/validation.js';
import {patientIdentity,rejectRequestBody,rejectQueryParameters,requireJson,requirePatient} from './middleware.js';
import {createPasswordService} from './passwords.js';
import {createTokenService} from './tokens.js';
import {createSecurityRepository,rateHash,type ChallengePurpose,type SessionIdentity} from './security-repository.js';
import {getSecurityPolicy,type SecurityPolicy} from './security-policy.js';
import {createSupportAccess} from '../support-access/repository.js';
import {createDeletionRepository,erasurePolicyView} from '../deletion/repository.js';

/** Transport receives secrets only in memory. It must not log payloads or persist plaintext.
 * No real email provider or live sends are enabled by default. */
export interface SecurityMailMessage {to:string;purpose:ChallengePurpose|'guardian_invitation'|'doctor_share_otp';token:string;expiresIn:number;}
export interface SecurityMailer {
 verificationHashKey?:Uint8Array;
 send(message:SecurityMailMessage):Promise<void>;
 enqueue?(message:SecurityMailMessage,client:PatientConnection):Promise<void>;
}
export interface IdentityOptions {mailer?:SecurityMailer;policy?:SecurityPolicy;verificationHashKey?:Uint8Array;}
const denied=()=>new ApiError(401,'INVALID_CREDENTIALS','Invalid credentials or authorization.');
const badChallenge=()=>new ApiError(400,'INVALID_AUTHORIZATION','Authorization is invalid or expired.');
function otpChallengeError(kind:'invalid'|'expired'|'exhausted'):ApiError {
 if(kind==='expired')return new ApiError(400,'VERIFICATION_CHALLENGE_EXPIRED','Verification code has expired. Request a new email.');
 if(kind==='exhausted')return new ApiError(400,'VERIFICATION_CHALLENGE_EXHAUSTED','Verification attempts are exhausted. Request a new email.');
 return new ApiError(400,'INVALID_VERIFICATION_CHALLENGE','Verification code is invalid.');
}
function fields(value:unknown,allowed:string[]):Record<string,unknown>{
 if(!value||typeof value!=='object'||Array.isArray(value)||Object.keys(value).some(k=>!allowed.includes(k)))
  throw new ApiError(400,'INVALID_INPUT','Request fields are missing, invalid or not permitted.');
 return value as Record<string,unknown>;
}
function tokenField(value:unknown):string {
 if(typeof value!=='string'||value.length>160)throw badChallenge();return value;
}
function identity(req:Request):SessionIdentity {
 if(!req.auth?.sessionId)throw denied();return {patientId:patientIdentity(req),sessionId:req.auth.sessionId};
}
export function createPatientRoutes(database:PatientDatabase,config:AuthenticationConfig,options:IdentityOptions={}) {
 const patients=createPatientRepository(database),passwords=createPasswordService(config),tokens=createTokenService(config);
 const policy=options.policy??getSecurityPolicy(),verificationHashKey=options.verificationHashKey??options.mailer?.verificationHashKey??config.jwtKey;
 const security=createSecurityRepository(database,policy,verificationHashKey),deletion=createDeletionRepository(database);
 const auth=Router(),profile=Router();
 const limiter=rateLimit({windowMs:config.rateLimitWindowMs,limit:config.rateLimitMax,standardHeaders:'draft-8',legacyHeaders:false,
  validate:{xForwardedForHeader:false},message:{success:false,error:{code:'RATE_LIMITED',message:'Too many authentication attempts. Try again later.'}}});
 auth.use(limiter,rejectQueryParameters);
 const authorize=requirePatient(tokens,database);
 async function rate(req:Request,scope:string,subject?:string,challenge=false) {
  const max=challenge?policy.challengeRateMax:config.rateLimitMax;
  // Persisted IP and subject buckets work across API instances; neither stores raw IP/email.
  const keys=[rateHash(config.jwtKey,scope+':ip',req.ip??'unknown')];
  if(subject)keys.push(rateHash(config.jwtKey,scope+':subject',subject));
  for(const key of keys)if(!await security.rate(key,max,policy.rateWindowSeconds))throw new ApiError(429,'RATE_LIMITED','Too many authentication attempts. Try again later.');
 }
 function mailReady(){if(!options.mailer)throw new ApiError(503,'IDENTITY_DELIVERY_UNAVAILABLE','Identity email delivery is temporarily unavailable.');}
 async function send(email:string,purpose:ChallengePurpose) {
  const message=await security.issueOtpChallenge(email,purpose,options.mailer?.enqueue?.bind(options.mailer));
  if(message?.issued && message.token && !options.mailer?.enqueue){
   try {await options.mailer!.send({to:message.email,purpose,token:message.token,expiresIn:message.expiresIn});}
   catch {await security.audit('delivery_failed',message.patientId);}
  }
  return message;
 }
 async function sessionResponse(session:{patientId:string;sessionId:string;refreshToken:string;refreshExpiresIn:number}) {
  return {success:true,access_token:await tokens.issue(session.patientId,session.sessionId),token_type:'Bearer',expires_in:config.jwtLifetimeSeconds,
   refresh_token:session.refreshToken,refresh_expires_in:session.refreshExpiresIn};
 }
 auth.post('/register',requireJson,async(req,res)=>{
  const input=validateRegistration(req.body);mailReady();await rate(req,'register',input.email);await rate(req,'challenge:issue',input.email,true);
  try {await patients.register(input,await passwords.hash(input.password));}
  catch(error){if(!(error instanceof ApiError)||error.code!=='REGISTRATION_CONFLICT')throw error;}
  let challengeId:string|undefined;
  try {
   const issued=await send(input.email,'verify_email');
   challengeId=issued?.issued?issued.challengeId:undefined;
  }
  catch {await security.audit('delivery_failed').catch(()=>{});}
  res.status(201).json({success:true,message:'If eligible, an email will be sent.',
   challenge_id:challengeId??randomUUID(),expires_in:300,resend_after:60});
 });
 auth.post('/login',requireJson,async(req,res)=>{
  const input=validateLogin(req.body);await rate(req,'login',input.email);
  const credentials=await patients.credentials(input.email);
  const valid=await passwords.verify(input.password,credentials?.password_hash);
  if(!credentials||!valid){await security.audit('login_failed',credentials?.id);throw denied();}
  const session=await security.login(credentials.id,credentials.password_hash);
  if(!session)throw denied();res.status(200).json(await sessionResponse(session));
 });
 for(const [path,purpose] of [['/verification/resend','verify_email'],['/forgot-password','reset_password']] as const){
  auth.post(path,requireJson,async(req,res)=>{
   const input=fields(req.body,['email','challenge_id']),email=normalizeEmail(input.email);mailReady();
   const requestedId=typeof input.challenge_id==='string'&&/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(input.challenge_id)
    ?input.challenge_id.toLowerCase():undefined;
   await rate(req,'challenge:issue',email,true);
   let issued:Awaited<ReturnType<typeof send>>|undefined;
   try {issued=await send(email,purpose);}
   catch {await security.audit('delivery_failed').catch(()=>{});}
   const associated=issued&&(issued.issued||issued.challengeId===requestedId)?issued:undefined;
   const challengeId=issued?.issued?issued.challengeId:requestedId??randomUUID();
   res.status(202).json({success:true,message:'If eligible, an email will be sent.',
    challenge_id:challengeId,expires_in:associated?.expiresIn??300,
    resend_after:associated?.resendAfter??60});
  });
 }
 auth.post('/verify-email',requireJson,async(req,res)=>{
  const input=fields(req.body,['token','email','challenge_id','otp']);
  if(input.email!==undefined||input.challenge_id!==undefined||input.otp!==undefined){
   if(input.token!==undefined||typeof input.otp!=='string'||input.otp.length>32)throw new ApiError(400,'INVALID_INPUT','Request fields are missing, invalid or not permitted.');
   const email=normalizeEmail(input.email),challengeId=typeof input.challenge_id==='string'?input.challenge_id:'';
   await rate(req,'verify_email:consume',email,true);
   const result=await security.verifyOtpChallenge(email,challengeId,input.otp,'verify_email');
   if(result.kind!=='accepted')throw otpChallengeError(result.kind);
   if(options.mailer?.enqueue){try{await createGuardianRepository(database,policy,options.mailer).registrationIntent(challengeId);}
    catch{await security.audit('delivery_failed').catch(()=>{});}}
   res.json({success:true});return;
  }
  const token=tokenField(input.token);await rate(req,'verify:consume',undefined,true);
  if(!await security.consumeChallenge(token,'verify_email'))throw badChallenge();
  if(options.mailer?.enqueue){
   try{const id=token.split('.',1)[0];await createGuardianRepository(database,policy,options.mailer).registrationIntent(id);}
   catch{await security.audit('delivery_failed').catch(()=>{});}
  }
  res.json({success:true});
 });
 auth.post('/reset-password/verify',requireJson,async(req,res)=>{
  const input=fields(req.body,['email','challenge_id','otp']),email=normalizeEmail(input.email);
  if(typeof input.otp!=='string'||input.otp.length>32)throw new ApiError(400,'INVALID_INPUT','Request fields are missing, invalid or not permitted.');
  const challengeId=typeof input.challenge_id==='string'?input.challenge_id:'';
  await rate(req,'reset_password:verify',email,true);
  const result=await security.verifyOtpChallenge(email,challengeId,input.otp,'reset_password');
  if(result.kind!=='accepted')throw otpChallengeError(result.kind);
  if(!result.resetToken)throw badChallenge();
  res.json({success:true,reset_token:result.resetToken,expires_in:result.expiresIn});
 });
 auth.post('/reset-password',requireJson,async(req,res)=>{
  const input=fields(req.body,['token','reset_token','new_password']),replacement=password(input.new_password,true);
  if((input.token===undefined)===(input.reset_token===undefined))throw new ApiError(400,'INVALID_INPUT','Request fields are missing, invalid or not permitted.');
  await rate(req,'reset:consume',undefined,true);
  const replacementHash=await passwords.hash(replacement);
  if(input.reset_token!==undefined){
   const resetToken=tokenField(input.reset_token);
   if(!await security.completePasswordReset(resetToken,replacementHash))throw badChallenge();
  }else{
   const token=tokenField(input.token);
   if(!await security.consumeChallenge(token,'reset_password',replacementHash))throw badChallenge();
  }
  res.json({success:true});
 });
 auth.post('/refresh',requireJson,async(req,res)=>{
  const input=fields(req.body,['refresh_token']),token=tokenField(input.refresh_token);await rate(req,'refresh');
  const session=await security.refresh(token);if(!session)throw denied();res.json(await sessionResponse(session));
 });
 auth.post('/logout',authorize,requireJson,async(req,res)=>{
  fields(req.body,[]);await security.logout(identity(req));res.json({success:true});
 });
 auth.post('/change-password',authorize,requireJson,async(req,res)=>{
  const input=fields(req.body,['current_password','new_password']);await rate(req,'password-change',patientIdentity(req));
  const current=password(input.current_password,false),replacement=password(input.new_password,true);
  const p=await patients.get(patientIdentity(req)),credentials=await patients.credentials(p.email);
  if(!credentials||!await passwords.verify(current,credentials.password_hash))throw denied();
  if(!await security.changePassword(identity(req),credentials.password_hash,await passwords.hash(replacement)))throw denied();
  res.json({success:true});
 });
 profile.use(authorize,rejectQueryParameters);
 profile.get('/me',rejectRequestBody,async(req,res)=>res.json({success:true,patient:await patients.get(patientIdentity(req))}));
 profile.patch('/me',requireJson,async(req,res)=>{
  const changes=validateProfilePatch(req.body);res.json({success:true,patient:await patients.update(patientIdentity(req),changes)});
 });
 profile.post('/me/deletion-request',requireJson,async(req,res)=>{
  const input=fields(req.body,['current_password','confirmation']);await rate(req,'account-deletion',patientIdentity(req));
  const current=password(input.current_password,false);
  if(input.confirmation!=='DELETE_MY_ACCOUNT')throw new ApiError(400,'CONFIRMATION_REQUIRED','Confirmation text is missing or incorrect.');
  const p=await patients.get(patientIdentity(req)),credentials=await patients.credentials(p.email);
  if(!credentials||!await passwords.verify(current,credentials.password_hash))throw denied();
  const result=await deletion.request(identity(req),credentials.password_hash);if(!result)throw denied();
  // Honest outcome: access is ended now; nothing has been physically deleted yet.
  res.status(202).json({success:true,deletion_request:result,access_revoked:true,physical_deletion:'not_performed',erasure:await erasurePolicyView(database)});
 });
 profile.get('/me/deletion-policy',rejectQueryParameters,rejectRequestBody,async(req,res)=>{
  patientIdentity(req);res.json({success:true,erasure:await erasurePolicyView(database)});
 });
 // C7: the patient allows or ends status-only support access. It lasts 1 hour. Owner-decided demo value, not approval.
 const support=createSupportAccess(database);
 profile.get('/me/support-access',rejectQueryParameters,rejectRequestBody,async(req,res)=>{
  res.json({success:true,support_access:await support.view(patientIdentity(req))});
 });
 profile.post('/me/support-access',requireJson,async(req,res)=>{
  const id=patientIdentity(req),input=fields(req.body,['confirmation']);await rate(req,'support-access',id);
  if(input.confirmation!=='ALLOW_SUPPORT_ACCESS')throw new ApiError(400,'CONFIRMATION_REQUIRED','Confirmation text is missing or incorrect.');
  const grant=await support.allow(id);if(!grant)throw denied();
  res.status(grant.created?201:200).json({success:true,support_access:await support.view(id)});
 });
 profile.post('/me/support-access/revoke',rejectQueryParameters,rejectRequestBody,async(req,res)=>{
  const id=patientIdentity(req);await rate(req,'support-access',id);
  res.json({success:true,revoked:await support.revoke(id),support_access:await support.view(id)});
 });
 return {auth,profile};
}
