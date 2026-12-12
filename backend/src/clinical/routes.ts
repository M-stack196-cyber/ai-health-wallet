import {Router,type Request} from 'express';
import type {PatientDatabase} from '../patients/repository.js';
import type {AuthenticationConfig} from '../config/auth.js';
import {getSecurityPolicy} from '../auth/security-policy.js';
import {createTokenService} from '../auth/tokens.js';
import {requirePatient,patientIdentity,requireJson,rejectQueryParameters,rejectRequestBody} from '../auth/middleware.js';
import {createClinicalRepository} from './repository.js';
import {clinicalInput,recordId,type Kind} from './validation.js';
// Phase 7 (PROPOSED FR-056 to FR-058): patient-only profile routes. Doctor and admin credentials never work here (patient token audience).
// The label field makes the provenance explicit on every response; nothing here produces a clinical conclusion.
const PROVENANCE='patient_reported_not_verified';
export function createClinicalRoutes(db:PatientDatabase,auth:AuthenticationConfig){
 const router=Router(),repo=createClinicalRepository(db,getSecurityPolicy());
 const who=(req:Request)=>({patientId:patientIdentity(req),sessionId:req.auth!.sessionId!});
 router.use((_req,res,next)=>{res.set('Cache-Control','no-store');next();});
 for(const [path,kind] of [['allergies','allergies'],['family-history','family_history']] as [string,Kind][]){
  const base='/patients/me/'+path,key=kind==='allergies'?'allergies':'family_history',one=kind==='allergies'?'allergy':'family_history_entry';
  router.use(base,requirePatient(createTokenService(auth),db),rejectQueryParameters);
  router.get(base,rejectRequestBody,async(req,res)=>res.json({success:true,provenance:PROVENANCE,[key]:await repo.list(who(req),kind)}));
  router.post(base,requireJson,async(req,res)=>res.status(201).json({success:true,provenance:PROVENANCE,[one]:await repo.create(who(req),kind,clinicalInput(kind,req.body,false))}));
  router.patch(base+'/:id',requireJson,async(req,res)=>res.json({success:true,provenance:PROVENANCE,[one]:await repo.update(who(req),kind,recordId(req.params.id),clinicalInput(kind,req.body,true))}));
  router.delete(base+'/:id',rejectRequestBody,async(req,res)=>{await repo.remove(who(req),kind,recordId(req.params.id));res.json({success:true,deleted:true});});
 }
 return router;
}
