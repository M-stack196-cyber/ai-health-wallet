import type {RagClient} from './client.js';
import {verifyGrounding,type GroundingReason} from '../summaries/grounding.js';

// Phase 6: EXPERIMENTAL real-model explanation of an already-authorised answer. Not routed, not reachable by patients or doctors.
// Input is the result of createRagService.query(): the citations in it were already selected under the requester's own access checks.
// The model gets only the question and those quotes (never ids of documents or patients). Its output is verified; if verification or the
// provider fails, the caller gets the existing verified-evidence answer, labelled as a fallback. Synthetic output is never labelled as real.
export type ExplainMode='real_model_verified'|'verified_evidence_fallback'|'refused';
export interface ExplainResult {
 mode:ExplainMode;text:string;sentences?:{text:string;cites:string[]}[];
 rejected?:{reasons:(GroundingReason|'PROVIDER_FAILED'|'PROVENANCE_MISMATCH'|'TOO_MANY_CITATIONS'|'NOT_ANSWERED')[]};
 provenance?:Record<string,unknown>;latency_ms:number;
 // Audit only: the model's rejected text, kept so evaluations can study failures. It is NEVER shown to a user (text is what may be shown).
 candidate_text?:string;
}
const MAX_CITATIONS=12;
export interface ExplainOptions {retryProviderFailure?:boolean;retryDelayMs?:number;}
export async function explainAnswer(client:RagClient,question:string,result:{status:string;answer:string;citations:{id:string;quote:string}[];uncertainty?:{ambiguous?:boolean}},signal?:AbortSignal,options:ExplainOptions={}):Promise<ExplainResult>{
 const started=Date.now(),took=()=>Date.now()-started;
 const fallback=(reasons:NonNullable<ExplainResult['rejected']>['reasons']):ExplainResult=>({mode:'verified_evidence_fallback',text:result.answer,rejected:{reasons},latency_ms:took()});
 if(result.status!=='answered'||!result.citations.length)return {mode:'refused',text:result.answer,rejected:{reasons:['NOT_ANSWERED']},latency_ms:took()};
 // Never drop evidence silently: more citations than the model path allows means the fixed answer is shown instead.
 if(result.citations.length>MAX_CITATIONS)return fallback(['TOO_MANY_CITATIONS']);
 let reply:any;
 // Reading only, so one retry is safe (the AI service handles one request at a time and may still be finishing a previous one).
 const attempt=()=>client.call('explain',{question,citations:result.citations.map(c=>({id:c.id,quote:c.quote}))},signal);
 try{reply=await attempt();}catch{
  if(!options.retryProviderFailure||signal?.aborted)return fallback(['PROVIDER_FAILED']);
  await new Promise(r=>setTimeout(r,options.retryDelayMs??3000));
  try{reply=await attempt();}catch{return fallback(['PROVIDER_FAILED']);}
 }
 // The AI service must say it is the local Ollama generator. A synthetic or missing provenance is never presented as a real-model result.
 const p=reply?.provenance;
 if(p?.provider!=='ollama-local'||typeof p.model!=='string'||p.policy!=='patient-records-rag-explain-v1'||!Array.isArray(reply.sentences))return fallback(['PROVENANCE_MISMATCH']);
 const sentences=reply.sentences as {text:string;cites:string[]}[];
 const text=sentences.map(s=>{const t=String(s.text).replace(/\[[A-Za-z0-9_-]{1,32}\]/g,'').replace(/\s*\(C\d{1,3}\)/g,'').trim(),m=/^(.*?)([.!?]*)$/s.exec(t)!;return m[1]!.trimEnd()+' '+s.cites.map(id=>'['+id+']').join(' ')+(m[2]||'.');}).join('\n');
 const check=verifyGrounding({text,citations:result.citations.map(c=>({id:c.id,quote:c.quote,uncertain:result.uncertainty?.ambiguous===true})),requireCoverage:true});
 if(!check.ok)return {...fallback(check.reasons),sentences,provenance:p,candidate_text:text};
 return {mode:'real_model_verified',text,sentences,provenance:p,latency_ms:took()};
}

// ---- Multi-stage (batched) explanation for long reports and histories (Phase 6, Task 6). EXPERIMENTAL, evaluation only.
// Evidence is split into batches of at most `batchSize` quotes. Each batch is explained and verified on its own with full coverage required.
// A batch that fails verification is shown as its exact quotes (labelled fallback). Every item lands in exactly one batch: nothing is dropped,
// and the ledger lets a caller prove it. No model ever sees more than one batch, and no model output is merged into a "summary of summaries".
export interface EvidenceItem {id:string;quote:string;}
export interface BatchOutcome {item_ids:string[];mode:ExplainMode;text:string;rejected?:ExplainResult['rejected'];latency_ms:number;provenance?:Record<string,unknown>;}
export interface BatchedExplanation {batches:BatchOutcome[];ledger:{total:number;in_verified_batches:number;in_fallback_batches:number;every_item_in_exactly_one_batch:boolean};text:string;}
export async function explainInBatches(client:RagClient,question:string,items:readonly EvidenceItem[],batchSize=8,signal?:AbortSignal):Promise<BatchedExplanation>{
 const size=Math.max(1,Math.min(batchSize,MAX_CITATIONS)),batches:BatchOutcome[]=[];
 for(let start=0;start<items.length;start+=size){
  const slice=items.slice(start,start+size);
  // The model sees local ids C1..Cn; the shown text maps them back to the item ids.
  const local=slice.map((it,i)=>({id:'C'+(i+1),quote:it.quote,orig:it.id}));
  const exact='The records report:\n'+local.map(l=>'• '+l.quote+' ['+l.orig+']').join('\n');
  const r=await explainAnswer(client,question,{status:'answered',answer:exact,citations:local.map(l=>({id:l.id,quote:l.quote}))},signal,{retryProviderFailure:true});
  const back=(t:string)=>t.replace(/\[C(\d{1,3})\]/g,(m,n)=>local[Number(n)-1]?'['+local[Number(n)-1]!.orig+']':m);
  batches.push({item_ids:slice.map(s=>s.id),mode:r.mode,text:r.mode==='real_model_verified'?back(r.text):exact,rejected:r.rejected,latency_ms:r.latency_ms,provenance:r.provenance});
 }
 const all=batches.flatMap(b=>b.item_ids),unique=new Set(all);
 const ok=all.length===items.length&&unique.size===items.length&&items.every(i=>unique.has(i.id));
 const sum=(m:ExplainMode)=>batches.filter(b=>b.mode===m).reduce((n,b)=>n+b.item_ids.length,0);
 return {batches,ledger:{total:items.length,in_verified_batches:sum('real_model_verified'),in_fallback_batches:sum('verified_evidence_fallback'),every_item_in_exactly_one_batch:ok},text:batches.map(b=>b.text).join('\n')};
}
