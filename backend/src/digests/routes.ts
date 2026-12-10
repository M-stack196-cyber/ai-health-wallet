import {Router} from 'express';
import type {PatientDatabase} from '../patients/repository.js';
import type {AuthenticationConfig} from '../config/auth.js';
import {requirePatient,assertCurrentPatient,patientIdentity,requireJson,rejectQueryParameters,rejectRequestBody} from '../auth/middleware.js';
import {createTokenService} from '../auth/tokens.js';
import {createSecurityRepository,rateHash} from '../auth/security-repository.js';
import {getSecurityPolicy} from '../auth/security-policy.js';
import {ApiError} from '../http/errors.js';
import {decodeCursor,encodeCursor,parseLimit} from '../admin/paging.js';
import type {createDigestService} from './service.js';

/** Patient-only routes. The patient id always comes from the verified session, never from the request. */
export function createDigestRoutes(db:PatientDatabase,auth:AuthenticationConfig,service:ReturnType<typeof createDigestService>){
 const r=Router(),guard=requirePatient(createTokenService(auth),db);
 r.use((_req,res,next)=>{res.set('Cache-Control','no-store');next();});
 const rate=async(req:Parameters<typeof patientIdentity>[0],name:string)=>{
  if(!await createSecurityRepository(db,getSecurityPolicy()).rate(rateHash(auth.jwtKey,name,patientIdentity(req)),60,3600))throw new ApiError(429,'RATE_LIMITED','Too many requests. Try again later.');
 };
 r.get('/patients/me/digest-settings',guard,rejectQueryParameters,rejectRequestBody,async(req,res)=>{
  const settings=await service.getSettings(patientIdentity(req));await assertCurrentPatient(req,db);res.json({success:true,settings});
 });
 r.put('/patients/me/digest-settings',guard,rejectQueryParameters,requireJson,async(req,res)=>{
  await rate(req,'digest-settings');const settings=await service.updateSettings(patientIdentity(req),req.body);await assertCurrentPatient(req,db);res.json({success:true,settings});
 });
 r.get('/patients/me/digests',guard,async(req,res)=>{
  const q=req.query as Record<string,unknown>;
  if(Object.keys(q).some(k=>!['limit','cursor'].includes(k)||typeof q[k]!=='string')||req.body!==undefined&&Object.keys(req.body??{}).length)throw new ApiError(400,'INVALID_INPUT','Request fields are missing, invalid or not permitted.');
  const result=await service.list(patientIdentity(req),q.limit===undefined?20:parseLimit(q.limit as string),q.cursor===undefined?undefined:decodeCursor(q.cursor as string));
  await assertCurrentPatient(req,db);
  res.json({success:true,digests:result.digests,unread:result.unread,next_cursor:result.next?encodeCursor(result.next.createdAt,result.next.id):null});
 });
 r.get('/patients/me/digests/:id',guard,rejectQueryParameters,rejectRequestBody,async(req,res)=>{
  const digest=await service.get(patientIdentity(req),String(req.params.id));await assertCurrentPatient(req,db);res.json({success:true,digest});
 });
 r.post('/patients/me/digests/:id/read',guard,rejectQueryParameters,rejectRequestBody,async(req,res)=>{
  const result=await service.markRead(patientIdentity(req),String(req.params.id));await assertCurrentPatient(req,db);res.json({success:true,...result});
 });
 return r;
}
