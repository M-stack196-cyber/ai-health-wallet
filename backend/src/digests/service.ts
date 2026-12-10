import {randomUUID,createHash} from 'node:crypto';
import type {PatientDatabase,PatientConnection} from '../patients/repository.js';
import {transaction} from '../auth/security-repository.js';
import {EmailDeliveryFailure,type SecurityEmailProvider} from '../auth/security-email.js';
import {ApiError} from '../http/errors.js';
import {buildDocumentItems,digestCatalogueVersion,pageLookupFromChunks,type DigestItem} from './builder.js';
import {defaultInterval,intervalUnits,nextGridRun,validateInterval,validateTimezone,type DigestPolicy,type IntervalUnit} from './interval.js';

/**
 * C9 unified health digest. DEVELOPER DEFAULTS, NOT APPROVED (CFG-06, CFG-07, CFG-11 stay open).
 * One logical digest per patient and reporting period, with a separate delivery record for every recipient.
 * The patient reads the full digest in the app. E-mail to the patient or the guardian is a NOTICE ONLY (no medical details).
 * Nothing here raises a serious-finding alert: out-of-range values are factual comparisons with the range printed on the same report.
 */
export const noticeWordingVersion='draft-unreviewed-1';   // wording has had no clinical, privacy or legal review
const hashOf=(label:string,value:string)=>createHash('sha256').update(label+'\0'+value).digest('hex');
const notFound=()=>new ApiError(404,'NOT_FOUND','The requested update was not found.');
const invalid=()=>new ApiError(400,'INVALID_INPUT','Request fields are missing, invalid or not permitted.');
const SETTINGS_KEYS=['enabled','interval_value','interval_unit','timezone','email_enabled','share_with_guardian'];

export interface DigestServiceOptions {provider?:SecurityEmailProvider;from?:string;timeoutMs?:number;retrySeconds?:number;maxAttempts?:number;}
type Row=Record<string,any>;

export function createDigestService(db:PatientDatabase,options:DigestServiceOptions={}){
 const timeoutMs=options.timeoutMs??10000,retrySeconds=options.retrySeconds??30,maxAttempts=options.maxAttempts??3;
 async function policy(c:Pick<PatientDatabase,'query'>=db):Promise<DigestPolicy&{guardianDetailApproved:boolean}>{
  const r=(await c.query('SELECT min_interval_seconds,max_interval_seconds,testing_min_interval_seconds,short_intervals_for_testing,guardian_detail_approved FROM public.digest_policy',[])).rows[0];
  return {minSeconds:r.min_interval_seconds,maxSeconds:r.max_interval_seconds,testing:r.short_intervals_for_testing,testingMinSeconds:r.testing_min_interval_seconds,guardianDetailApproved:r.guardian_detail_approved};
 }
 async function event(c:Pick<PatientDatabase,'query'>,patient:string,type:string,digest?:string,delivery?:string){
  await c.query('INSERT INTO public.health_digest_events(patient_id,digest_id,delivery_id,event) VALUES($1,$2,$3,$4)',[patient,digest??null,delivery??null,type]);
 }
 async function ensureSettings(c:Pick<PatientDatabase,'query'>,patient:string){
  await c.query(`INSERT INTO public.digest_settings(patient_id,window_start,enrolled_at,next_run_at)
   SELECT p.id,clock_timestamp(),clock_timestamp(),clock_timestamp()+make_interval(secs=>$2) FROM public.patients p
   WHERE p.id=$1 AND p.account_status='active' ON CONFLICT(patient_id) DO NOTHING`,[patient,defaultInterval.seconds]);
 }
 /** The guardian who may be told right now: accepted, not revoked, patient active and verified. Resolved at the moment of use, never cached. */
 async function eligibleGuardian(c:Pick<PatientDatabase,'query'>,patient:string):Promise<{id:string;email:string}|undefined>{
  return (await c.query<{id:string;email:string}>(`SELECT g.id,g.email FROM public.guardian_relationships g JOIN public.patients p ON p.id=g.patient_id
   WHERE g.patient_id=$1 AND g.status='ACTIVE' AND g.accepted_at IS NOT NULL AND g.revoked_at IS NULL AND p.account_status='active' AND p.email_verified_at IS NOT NULL`,[patient])).rows[0];
 }
 function view(s:Row,pol:DigestPolicy&{guardianDetailApproved:boolean},guardian:{id:string}|undefined,guardianStatus:string|null){
  return {enabled:s.enabled,interval:{value:s.interval_value,unit:s.interval_unit as IntervalUnit,seconds:Number(s.interval_seconds)},timezone:s.timezone,email_enabled:s.email_enabled,
   share_with_guardian:s.share_with_guardian&&!!guardian&&guardian.id===s.guardian_consent_relationship_id,
   next_run_at:s.next_run_at,last_digest_at:s.last_digest_at,window_start:s.window_start,
   guardian:{status:guardianStatus,detail:'notice_only' as const,detail_approved:pol.guardianDetailApproved},
   policy:{min_seconds:pol.testing?Math.min(pol.testingMinSeconds,pol.minSeconds):pol.minSeconds,max_seconds:pol.maxSeconds,short_intervals_for_testing:pol.testing,units:intervalUnits,approved:false as const}};
 }
 async function readSettings(c:Pick<PatientDatabase,'query'>,patient:string){
  const s=(await c.query('SELECT * FROM public.digest_settings WHERE patient_id=$1',[patient])).rows[0];
  if(!s)return undefined;
  const g=(await c.query<{id:string;status:string}>("SELECT id,status FROM public.guardian_relationships WHERE patient_id=$1 AND status IN ('PENDING','ACTIVE') ORDER BY created_at DESC LIMIT 1",[patient])).rows[0];
  const eligible=await eligibleGuardian(c,patient);
  return view(s,await policy(c),eligible,g?.status??null);
 }

 const service={
  policy:()=>policy(),
  async getSettings(patient:string){
   await ensureSettings(db,patient);
   const s=await readSettings(db,patient);if(!s)throw new ApiError(403,'FORBIDDEN','This account cannot use digests.');return s;
  },
  /** Exact keys only. The patient's own session is the only authority: nothing here takes a patient id from the request. */
  async updateSettings(patient:string,body:unknown){
   const input=body&&typeof body==='object'&&!Array.isArray(body)?body as Record<string,unknown>:undefined;
   if(!input||!Object.keys(input).length||Object.keys(input).some(k=>!SETTINGS_KEYS.includes(k)))throw invalid();
   if(('interval_value' in input)!==('interval_unit' in input))throw invalid();
   for(const k of ['enabled','email_enabled','share_with_guardian'])if(k in input&&typeof input[k]!=='boolean')throw invalid();
   const pol=await policy();
   const interval='interval_value' in input?validateInterval(input.interval_value,input.interval_unit,pol):undefined;
   const timezone='timezone' in input?validateTimezone(input.timezone):undefined;
   await transaction(db,async c=>{
    const p=(await c.query("SELECT id FROM public.patients WHERE id=$1 AND account_status='active' FOR UPDATE",[patient])).rows[0];if(!p)throw new ApiError(403,'FORBIDDEN','This account cannot use digests.');
    await ensureSettings(c,patient);
    const s=(await c.query('SELECT * FROM public.digest_settings WHERE patient_id=$1 FOR UPDATE',[patient])).rows[0];
    let consent:string|null=s.guardian_consent_relationship_id;
    if('share_with_guardian' in input){
     if(input.share_with_guardian){
      const g=await eligibleGuardian(c,patient);
      if(!g)throw new ApiError(409,'GUARDIAN_NOT_ACTIVE','An accepted guardian is needed before updates can be shared.');
      consent=g.id;
     }else consent=null;
    }
    const enabled=typeof input.enabled==='boolean'?input.enabled:s.enabled,resumed=!s.enabled&&enabled;
    const iv=interval??{value:s.interval_value,unit:s.interval_unit,seconds:Number(s.interval_seconds)};
    // A changed interval is measured from the start of the current window. A resumed digest starts a new window now.
    const nextValue=interval?new Date(new Date(s.window_start).getTime()+iv.seconds*1000):null;
    await c.query(`UPDATE public.digest_settings SET enabled=$2,interval_value=$3,interval_unit=$4,interval_seconds=$5::bigint,timezone=$6,email_enabled=$7,share_with_guardian=$8,
     guardian_consent_relationship_id=$9::uuid,window_start=CASE WHEN $10::boolean THEN clock_timestamp() ELSE window_start END,
     next_run_at=CASE WHEN $10::boolean THEN clock_timestamp()+make_interval(secs=>$5::bigint::double precision) ELSE COALESCE($11::timestamptz,next_run_at) END,updated_at=clock_timestamp() WHERE patient_id=$1`,
     [patient,enabled,iv.value,iv.unit,iv.seconds,timezone??s.timezone,typeof input.email_enabled==='boolean'?input.email_enabled:s.email_enabled,consent!==null,consent,resumed,nextValue]);
    await event(c,patient,'settings_changed');
   });
   return service.getSettings(patient);
  },

  /** Creates the due digests. Safe to run from several workers: each patient is handled inside one transaction under row locks. */
  async runDue(limit=10){
   const report={enrolled:0,created:0,empty:0,skipped:0};
   report.enrolled=(await db.query<{patient_id:string}>(`INSERT INTO public.digest_settings(patient_id,window_start,enrolled_at,next_run_at)
    SELECT p.id,clock_timestamp(),clock_timestamp(),clock_timestamp()+make_interval(secs=>$1) FROM public.patients p
    WHERE p.account_status='active' AND p.email_verified_at IS NOT NULL AND NOT EXISTS(SELECT 1 FROM public.digest_settings s WHERE s.patient_id=p.id) LIMIT 200 ON CONFLICT DO NOTHING RETURNING patient_id`,[defaultInterval.seconds])).rows.length;
   const due=(await db.query<{patient_id:string}>(`SELECT s.patient_id FROM public.digest_settings s JOIN public.patients p ON p.id=s.patient_id
    WHERE s.enabled AND s.next_run_at<=clock_timestamp() AND p.account_status='active' AND p.email_verified_at IS NOT NULL ORDER BY s.next_run_at,s.patient_id LIMIT $1`,[limit])).rows;
   for(const {patient_id} of due){
    const outcome=await transaction(db,c=>service._createFor(c,patient_id));
    report[outcome]++;
   }
   return report;
  },
  async _createFor(c:PatientConnection,patient:string):Promise<'created'|'empty'|'skipped'>{
   // Lock order everywhere: patient first, then settings. A patient being edited elsewhere is simply skipped this time.
   if(!(await c.query("SELECT id FROM public.patients WHERE id=$1 AND account_status='active' AND email_verified_at IS NOT NULL FOR UPDATE SKIP LOCKED",[patient])).rows[0])return 'skipped';
   const s=(await c.query('SELECT * FROM public.digest_settings WHERE patient_id=$1 AND enabled AND next_run_at<=clock_timestamp() FOR UPDATE',[patient])).rows[0];
   if(!s)return 'skipped';
   const now:Date=(await c.query('SELECT clock_timestamp() AS now',[])).rows[0].now;
   const next=nextGridRun(new Date(s.next_run_at),now,Number(s.interval_seconds));
   const docs=(await c.query(`SELECT d.id,d.category,d.processing_status,d.sha256,x.extracted_text,x.source_metadata,j.state job_state,COALESCE(x.updated_at,d.uploaded_at) processed_at
    FROM public.medical_documents d LEFT JOIN public.extracted_medical_text x ON (x.document_id,x.patient_id)=(d.id,d.patient_id)
    LEFT JOIN public.document_processing_jobs j ON (j.document_id,j.patient_id)=(d.id,d.patient_id)
    WHERE d.patient_id=$1 AND public.document_accessible(d.id,d.patient_id) AND NOT EXISTS(SELECT 1 FROM public.health_digest_documents h WHERE h.document_id=d.id)
    AND COALESCE(x.updated_at,d.uploaded_at)>=$2 AND COALESCE(x.updated_at,d.uploaded_at)<$3
    AND ((j.state='completed' AND x.processing_status='completed' AND x.processing_attempt=j.attempt_count AND x.processing_claim_token IS NOT NULL AND octet_length(x.extracted_text)<=32768)
     OR d.processing_status='failed' OR j.state='failed')
    ORDER BY COALESCE(x.updated_at,d.uploaded_at),d.id LIMIT 50`,[patient,s.enrolled_at,now])).rows;
   const advance=async(extra:string)=>{await c.query(`UPDATE public.digest_settings SET next_run_at=$2,${extra}updated_at=clock_timestamp() WHERE patient_id=$1`,[patient,next]);};
   if(!docs.length){await advance('');await event(c,patient,'no_new_reports');return 'empty';}
   const digestId=randomUUID(),windowStart:Date=s.window_start;
   if(now<=windowStart){await advance('');return 'skipped';}
   const shas=new Set<string>((await c.query<{source_sha256:string}>("SELECT source_sha256 FROM public.health_digest_documents WHERE patient_id=$1 AND outcome='included' AND source_sha256 IS NOT NULL",[patient])).rows.map(r=>r.source_sha256));
   const planned:{d:Row;outcome:'included'|'unsupported'|'processing_failed'|'duplicate';items:DigestItem[]}[]=[];
   for(const d of docs){
    let outcome:'included'|'unsupported'|'processing_failed'|'duplicate'='processing_failed';let items:DigestItem[]=[];
    if(d.job_state==='completed'&&d.extracted_text!==null){
     if(d.sha256&&shas.has(d.sha256))outcome='duplicate';
     else{
      const chunks=(await c.query('SELECT page,start_byte,end_byte FROM public.medical_document_chunks WHERE document_id=$1 AND patient_id=$2 AND start_byte IS NOT NULL',[d.id,patient])).rows;
      const built=buildDocumentItems({id:d.id,text:d.extracted_text,metadata:d.source_metadata,page:pageLookupFromChunks(chunks as {page:number|null;start_byte:number|null;end_byte:number|null}[])});
      outcome=built.outcome;items=built.items;
     }
    }
    if(outcome==='included'&&d.sha256)shas.add(d.sha256);
    planned.push({d,outcome,items});
   }
   const included=planned.filter(x=>x.outcome==='included').length;
   await c.query('INSERT INTO public.health_digests(id,patient_id,window_start,window_end,documents_included,documents_unavailable,catalogue_version) VALUES($1,$2,$3,$4,$5,$6,$7)',[digestId,patient,windowStart,now,included,planned.length-included,digestCatalogueVersion]);
   for(const {d,outcome,items} of planned){
    await c.query('INSERT INTO public.health_digest_documents(digest_id,patient_id,document_id,category,outcome,source_sha256,processed_at) VALUES($1,$2,$3,$4,$5,$6,$7)',[digestId,patient,d.id,d.category,outcome,d.sha256??null,d.processed_at]);
    let position=0;for(const item of items)await c.query('INSERT INTO public.health_digest_items(digest_id,patient_id,document_id,kind,position,data) VALUES($1,$2,$3,$4,$5,$6)',[digestId,patient,d.id,item.kind,position++,item.data]);
   }
   // One logical digest. Separate delivery records, so one recipient failing never marks another as delivered.
   const patientRow=(await c.query('SELECT email FROM public.patients WHERE id=$1',[patient])).rows[0];
   const inApp=randomUUID();
   await c.query("INSERT INTO public.health_digest_deliveries(id,digest_id,patient_id,recipient,channel,detail_level,state,delivered_at) VALUES($1,$2,$3,'patient','in_app','full','delivered',clock_timestamp())",[inApp,digestId,patient]);
   await event(c,patient,'delivered',digestId,inApp);
   if(s.email_enabled){
    const id=randomUUID();
    await c.query("INSERT INTO public.health_digest_deliveries(id,digest_id,patient_id,recipient,channel,recipient_hash,detail_level,max_attempts) VALUES($1,$2,$3,'patient','email',$4,'notice',$5)",[id,digestId,patient,hashOf('digest_recipient',patientRow.email),maxAttempts]);
   }
   if(s.share_with_guardian){
    const g=await eligibleGuardian(c,patient);
    if(g&&g.id===s.guardian_consent_relationship_id)
     await c.query("INSERT INTO public.health_digest_deliveries(id,digest_id,patient_id,recipient,channel,relationship_id,recipient_hash,detail_level,max_attempts) VALUES($1,$2,$3,'guardian','email',$4,$5,'notice',$6)",[randomUUID(),digestId,patient,g.id,hashOf('digest_recipient',g.email),maxAttempts]);
    else await event(c,patient,'guardian_not_authorized',digestId);
   }
   await event(c,patient,'digest_created',digestId);
   await advance('window_start=clock_timestamp(),last_digest_at=clock_timestamp(),');
   return 'created';
  },

  /** Sends the e-mail notices. Authorisation is read again immediately before every send, and the patient lock is held until the handoff settles. */
  async drain(limit=10){
   const result={processed:0,delivered:0,failed:0,cancelled:0,waiting:0};
   if(!options.provider||!options.from)return {...result,waiting:(await db.query("SELECT count(*)::int n FROM public.health_digest_deliveries WHERE channel='email' AND state IN ('pending','retry_wait')",[])).rows[0].n};
   const provider=options.provider,from=options.from;
   for(let n=0;n<limit;n++){
    const claimed=await transaction(db,async c=>{
     const expired=(await c.query("SELECT id,patient_id,attempts,max_attempts FROM public.health_digest_deliveries WHERE state='running' AND lease_expires_at<=clock_timestamp() FOR UPDATE SKIP LOCKED",[])).rows;
     for(const e of expired){
      await c.query("UPDATE public.health_digest_deliveries SET state=CASE WHEN attempts<max_attempts THEN 'retry_wait' ELSE 'permanent_failed' END,claim_token=NULL,lease_expires_at=NULL,failure_code='lease_expired' WHERE id=$1",[e.id]);
      await event(c,e.patient_id,'lease_recovered',undefined,e.id);
     }
     return (await c.query(`WITH candidate AS(SELECT id FROM public.health_digest_deliveries WHERE channel='email' AND state IN ('pending','retry_wait') AND attempts<max_attempts
       AND next_attempt_at<=clock_timestamp() ORDER BY next_attempt_at,id LIMIT 1 FOR UPDATE SKIP LOCKED)
      UPDATE public.health_digest_deliveries d SET state='running',attempts=attempts+1,claim_token=$1,lease_expires_at=clock_timestamp()+make_interval(secs=>$2)
      FROM candidate x WHERE d.id=x.id RETURNING d.id,d.patient_id,d.claim_token`,[randomUUID(),(timeoutMs+10000)/1000])).rows[0] as Row|undefined;
    });
    if(!claimed)break;
    result.processed++;
    const outcome=await transaction(db,async c=>{
     await c.query('SELECT id FROM public.patients WHERE id=$1 FOR UPDATE',[claimed.patient_id]);
     const d=(await c.query("SELECT * FROM public.health_digest_deliveries WHERE id=$1 AND claim_token=$2 AND state='running' AND lease_expires_at>clock_timestamp() FOR UPDATE",[claimed.id,claimed.claim_token])).rows[0];
     if(!d)return 'lease_lost' as const;
     const stop=async(code:string)=>{
      await c.query("UPDATE public.health_digest_deliveries SET state='cancelled',failure_code=$2,claim_token=NULL,lease_expires_at=NULL WHERE id=$1",[d.id,code]);
      await event(c,d.patient_id,'blocked',d.digest_id,d.id);return 'cancelled' as const;
     };
     const p=(await c.query("SELECT email FROM public.patients WHERE id=$1 AND account_status='active' AND email_verified_at IS NOT NULL",[d.patient_id])).rows[0];
     if(!p)return stop('recipient_denied');
     const s=(await c.query('SELECT * FROM public.digest_settings WHERE patient_id=$1',[d.patient_id])).rows[0];
     if(!s||!s.enabled)return stop('consent_withdrawn');
     let to:string;
     if(d.recipient==='patient'){
      if(!s.email_enabled)return stop('consent_withdrawn');
      to=p.email;
     }else{
      const g=await eligibleGuardian(c,d.patient_id);
      if(!g||g.id!==d.relationship_id)return stop('recipient_denied');
      if(!s.share_with_guardian||s.guardian_consent_relationship_id!==d.relationship_id)return stop('consent_withdrawn');
      to=g.email;
     }
     if(hashOf('digest_recipient',to)!==d.recipient_hash)return stop('recipient_denied');
     const sources=(await c.query('SELECT 1 FROM public.health_digest_documents h WHERE h.digest_id=$1 AND public.document_accessible(h.document_id,h.patient_id) LIMIT 1',[d.digest_id])).rows[0];
     if(!sources)return stop('source_denied');
     const text=d.recipient==='guardian'
      ?'A new health update is available for someone who named you as their guardian in AI Health Wallet.\n\nThis message contains no medical details. The person can choose what else to share with you.\n\nThis is an informational notice, not a medical diagnosis.'
      :'A new health update is ready in your AI Health Wallet app. Open the app and go to Updates to read it.\n\nThis message contains no medical details.\n\nThis is an informational notice, not a medical diagnosis.';
     const controller=new AbortController();let timer:ReturnType<typeof setTimeout>|undefined;let failure:EmailDeliveryFailure|undefined,receipt:{messageReference?:string}|undefined;
     try{
      receipt=await Promise.race([provider.send({idempotencyKey:d.id,from,to,subject:'AI Health Wallet: a new update is available',text},controller.signal),
       new Promise<never>((_,reject)=>{timer=setTimeout(()=>{controller.abort();reject(new EmailDeliveryFailure('timeout',true));},timeoutMs);})]);
     }catch(e){failure=e instanceof EmailDeliveryFailure?e:new EmailDeliveryFailure('transport',true);}finally{clearTimeout(timer);}
     if(!failure){
      await c.query("UPDATE public.health_digest_deliveries SET state='delivered',delivered_at=clock_timestamp(),claim_token=NULL,lease_expires_at=NULL,failure_code=NULL WHERE id=$1",[d.id]);
      await event(c,d.patient_id,'delivered',d.digest_id,d.id);return 'delivered' as const;
     }
     const retry=failure.transient&&d.attempts<d.max_attempts;
     await c.query("UPDATE public.health_digest_deliveries SET state=$2,failure_code=$3,claim_token=NULL,lease_expires_at=NULL,next_attempt_at=clock_timestamp()+make_interval(secs=>$4) WHERE id=$1",
      [d.id,retry?'retry_wait':'permanent_failed',failure.category,retrySeconds*2**(d.attempts-1)]);
     await event(c,d.patient_id,'failed',d.digest_id,d.id);return 'failed' as const;
    });
    if(outcome==='delivered')result.delivered++;else if(outcome==='failed')result.failed++;else if(outcome==='cancelled')result.cancelled++;
   }
   return result;
  },

  /** What the patient sees. Everything is read through the current accessibility of each source: a deleted, restricted or erased
   * document drops out of the digest and of its evidence at once. */
  async list(patient:string,limit=20,cursor?:{createdAt:string;id:string}){
   if(!Number.isSafeInteger(limit)||limit<1||limit>50)throw invalid();
   const values:unknown[]=[patient];let where='';
   if(cursor){values.push(cursor.createdAt,cursor.id);where='AND (g.created_at,g.id)<($2::timestamptz,$3::uuid)';}
   values.push(limit+1);
   const rows=(await db.query(`SELECT g.id,g.window_start,g.window_end,g.created_at,g.catalogue_version,
     (SELECT count(*)::int FROM public.health_digest_documents h WHERE h.digest_id=g.id AND h.outcome='included' AND public.document_accessible(h.document_id,h.patient_id)) documents_included,
     (SELECT count(*)::int FROM public.health_digest_documents h WHERE h.digest_id=g.id AND h.outcome<>'included' AND public.document_accessible(h.document_id,h.patient_id)) documents_unavailable,
     (SELECT count(*)::int FROM public.health_digest_items i JOIN public.health_digest_documents h ON (h.digest_id,h.document_id)=(i.digest_id,i.document_id)
       WHERE i.digest_id=g.id AND i.kind='lab_value' AND i.data->>'comparison' IN ('below','above') AND public.document_accessible(h.document_id,h.patient_id)) outside_reference_range,
     (SELECT read_at FROM public.health_digest_deliveries v WHERE v.digest_id=g.id AND v.channel='in_app') read_at
    FROM public.health_digests g WHERE g.patient_id=$1 ${where} ORDER BY g.created_at DESC,g.id DESC LIMIT $${values.length}`,values)).rows;
   const page=rows.slice(0,limit);
   return {digests:page.map(r=>({...r,unread:r.read_at===null})),next:rows.length>limit?{createdAt:page[page.length-1].created_at.toISOString(),id:page[page.length-1].id}:null,
    unread:(await db.query("SELECT count(*)::int n FROM public.health_digest_deliveries WHERE patient_id=$1 AND channel='in_app' AND state='delivered' AND read_at IS NULL",[patient])).rows[0].n as number};
  },
  async get(patient:string,id:string){
   if(!/^[0-9a-f-]{36}$/i.test(id))throw notFound();
   const g=(await db.query('SELECT id,window_start,window_end,created_at,catalogue_version FROM public.health_digests WHERE id=$1 AND patient_id=$2',[id,patient])).rows[0];
   if(!g)throw notFound();
   const docs=(await db.query(`SELECT h.document_id,h.category,h.outcome,h.source_sha256,h.processed_at,m.original_filename,m.document_date::text document_date FROM public.health_digest_documents h
    JOIN public.medical_documents m ON (m.id,m.patient_id)=(h.document_id,h.patient_id) WHERE h.digest_id=$1 AND h.patient_id=$2 AND public.document_accessible(h.document_id,h.patient_id)
    ORDER BY h.processed_at,h.document_id`,[id,patient])).rows;
   const items=(await db.query(`SELECT i.id,i.document_id,i.kind,i.position,i.data FROM public.health_digest_items i JOIN public.health_digest_documents h ON (h.digest_id,h.document_id)=(i.digest_id,i.document_id)
    WHERE i.digest_id=$1 AND i.patient_id=$2 AND public.document_accessible(h.document_id,h.patient_id) ORDER BY i.document_id,i.position`,[id,patient])).rows;
   const byDoc=new Map(docs.map(d=>[d.document_id as string,d]));
   const evidence=(i:Row)=>{const d=byDoc.get(i.document_id)!;return {item_id:i.id,document_id:i.document_id,document_category:d.category,filename:d.original_filename,page:i.data.page,quote:i.data.quote,
    start_byte:i.data.start_byte,end_byte:i.data.end_byte,source_sha256:d.source_sha256,processed_at:d.processed_at,catalogue_version:g.catalogue_version};};
   const explain=(c:string)=>c==='above'?'The reported value is above the reference range shown on this laboratory report. A healthcare professional can help interpret the result.'
    :c==='below'?'The reported value is below the reference range shown on this laboratory report. A healthcare professional can help interpret the result.'
    :c==='within'?'The reported value is within the reference range shown on this laboratory report.'
    :'This value could not be compared reliably with a reference range, so no comparison is shown.';
   const sectionDocs=docs.map(d=>({document_id:d.document_id,category:d.category,filename:d.original_filename,document_date:d.document_date,outcome:d.outcome,
    summary:items.filter(i=>i.document_id===d.document_id&&i.kind==='report_text').map(i=>({section:i.data.section,quote:i.data.quote,evidence:evidence(i)})),
    lab_findings:items.filter(i=>i.document_id===d.document_id&&i.kind==='lab_value').map(i=>({label:i.data.label,value:i.data.value,unit:i.data.unit,reference_range:i.data.range_text,
     comparison:i.data.comparison,reason:i.data.reason,explanation:explain(i.data.comparison),evidence:evidence(i)}))}));
   const outside=sectionDocs.flatMap(d=>d.lab_findings).filter(f=>f.comparison==='below'||f.comparison==='above').length;
   const deliveries=(await db.query('SELECT recipient,channel,state,detail_level,attempts,delivered_at,read_at,failure_code FROM public.health_digest_deliveries WHERE digest_id=$1 AND patient_id=$2 ORDER BY recipient DESC,channel',[id,patient])).rows;
   const included=sectionDocs.filter(d=>d.outcome==='included').length;
   return {id:g.id,window_start:g.window_start,window_end:g.window_end,created_at:g.created_at,
    reports_processed:included,reports_unavailable:sectionDocs.length-included,outside_reference_range:outside,documents:sectionDocs,
    // Clinically approved rules do not exist yet (CFG-06). Nothing is classified as serious.
    serious_findings:[] as unknown[],serious_findings_note:'No clinically approved rules are active, so nothing is classified as serious.',
    sources_available:sectionDocs.length>0,
    summary:included===0?'None of the reports in this period could be summarised reliably.':
     'This update contains information from '+included+(included===1?' newly processed report.':' newly processed reports.')+(outside?' '+outside+(outside===1?' laboratory value is':' laboratory values are')+' outside the reference range printed on its report.':''),
    disclaimer:'This is an informational summary, not a medical diagnosis.',deliveries};
  },
  async markRead(patient:string,id:string){
   if(!/^[0-9a-f-]{36}$/i.test(id))throw notFound();
   return transaction(db,async c=>{
    const row=(await c.query("SELECT id,read_at FROM public.health_digest_deliveries WHERE digest_id=$1 AND patient_id=$2 AND channel='in_app' AND state='delivered' FOR UPDATE",[id,patient])).rows[0];
    if(!row)throw notFound();
    if(row.read_at===null){await c.query('UPDATE public.health_digest_deliveries SET read_at=clock_timestamp() WHERE id=$1',[row.id]);await event(c,patient,'read',id,row.id);}
    return {read:true};
   });
  },
 };
 return service;
}
