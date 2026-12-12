import test from 'node:test';
import assert from 'node:assert/strict';
import {explainAnswer} from '../rag/generation.js';
import type {RagClient} from '../rag/client.js';

// Fictional data. No model runs here: a stand-in client plays the AI service so every labelling rule can be proven.
const answered={status:'answered',answer:'The records report:\n• Glucose: 95 mg/dL [C1]',uncertainty:{ambiguous:false},
 citations:[{id:'C1',quote:'Glucose: 95 mg/dL',document_id:'11111111-1111-4111-8111-111111111111'}]};
const real={provider:'ollama-local',model:'qwen2.5:3b-instruct',revision:'1',policy:'patient-records-rag-explain-v1'};
const clientOf=(fn:(body:any)=>any):RagClient&{seen:any[]}=>{const seen:any[]=[];return {seen,call:async(_op:any,body:any)=>{seen.push(body);return fn(body);}} as any;};
const good=()=>({sentences:[{text:'Your glucose result is 95 mg/dL.',cites:['C1']}],provenance:real});

test('GEN-01 the model receives only the question and citation id+quote: no document id, no other field',async()=>{
 const c=clientOf(good);await explainAnswer(c,'What is my glucose?',answered);
 assert.deepEqual(Object.keys(c.seen[0]).sort(),['citations','question']);assert.deepEqual(c.seen[0].citations,[{id:'C1',quote:'Glucose: 95 mg/dL'}]);
 assert.equal(JSON.stringify(c.seen).includes('11111111'),false);
});
test('GEN-02 a verified real-model reply is labelled real_model_verified and carries the model provenance',async()=>{
 const r=await explainAnswer(clientOf(good),'q',answered);assert.equal(r.mode,'real_model_verified');assert.equal(r.provenance?.model,'qwen2.5:3b-instruct');assert.match(r.text,/95 mg\/dL \[C1\]/);
});
test('GEN-03 a reply that fails verification is replaced by the deterministic answer, labelled fallback, with the reasons',async()=>{
 const r=await explainAnswer(clientOf(()=>({sentences:[{text:'Your glucose is 95 mg/dL, which is normal.',cites:['C1']}],provenance:real})),'q',answered);
 assert.equal(r.mode,'verified_evidence_fallback');assert.equal(r.text,answered.answer);assert.ok(r.rejected?.reasons.includes('UNSUPPORTED_TERM' as never));
 const r2=await explainAnswer(clientOf(()=>({sentences:[{text:'Your glucose is 59 mg/dL.',cites:['C1']}],provenance:real})),'q',answered);
 assert.equal(r2.mode,'verified_evidence_fallback');assert.ok(r2.rejected?.reasons.includes('NUMBER_NOT_IN_CITED_QUOTE' as never));
});
test('GEN-04 a provider failure, and a synthetic or missing provenance, are never labelled real',async()=>{
 const failed=await explainAnswer(clientOf(()=>{throw new Error('x');}),'q',answered);assert.deepEqual([failed.mode,failed.rejected?.reasons],['verified_evidence_fallback',['PROVIDER_FAILED']]);
 for(const provenance of [undefined,{provider:'synthetic-offline',model:'exact-evidence-selector',revision:'1',policy:'patient-records-rag-v1'},{...real,provider:'gemini'},{...real,policy:'other'}]){
  const r=await explainAnswer(clientOf(()=>({sentences:good().sentences,provenance})),'q',answered);assert.deepEqual([r.mode,r.rejected?.reasons],['verified_evidence_fallback',['PROVENANCE_MISMATCH']]);
 }
});
test('GEN-05 a question that was not answered never reaches the model; too many citations fall back instead of dropping evidence',async()=>{
 const c=clientOf(good);const r=await explainAnswer(c,'q',{...answered,status:'insufficient',citations:[]});assert.equal(r.mode,'refused');assert.equal(c.seen.length,0);
 const many={...answered,citations:Array.from({length:13},(_,i)=>({id:'C'+(i+1),quote:'Glucose: '+(80+i)+' mg/dL'}))};
 const m=await explainAnswer(c,'q',many);assert.deepEqual([m.mode,m.rejected?.reasons],['verified_evidence_fallback',['TOO_MANY_CITATIONS']]);assert.equal(c.seen.length,0);
});
test('GEN-06 a reply that leaves out an authorised citation is refused (no silent omission of evidence)',async()=>{
 const two={...answered,citations:[{id:'C1',quote:'Hemoglobin: 11.8 g/dL'},{id:'C2',quote:'Hemoglobin: 14.9 g/dL'}]};
 const r=await explainAnswer(clientOf(()=>({sentences:[{text:'Hemoglobin was 14.9 g/dL.',cites:['C2']}],provenance:real})),'q',two);
 assert.deepEqual([r.mode,r.rejected?.reasons],['verified_evidence_fallback',['EVIDENCE_OMITTED']]);
});

import {explainInBatches} from '../rag/generation.js';
test('GEN-07 batching: every item is in exactly one batch, a failing batch falls back to its exact quotes, no batch exceeds the limit',async()=>{
 const items=Array.from({length:20},(_,i)=>({id:'F'+(i+1),quote:'Glucose: '+(80+i)+' mg/dL'}));
 let calls=0;
 const c=clientOf(body=>{calls++;const bad=calls===2;return {sentences:body.citations.map((x:any)=>({text:bad?x.quote+' which is normal':x.quote,cites:[x.id]})),provenance:real};});
 const r=await explainInBatches(c,'q',items,8);
 assert.equal(r.batches.length,3);assert.ok(r.batches.every(b=>b.item_ids.length<=8));assert.equal(r.ledger.every_item_in_exactly_one_batch,true);
 assert.deepEqual([r.batches[0]!.mode,r.batches[1]!.mode,r.batches[2]!.mode],['real_model_verified','verified_evidence_fallback','real_model_verified']);
 assert.deepEqual([r.ledger.in_verified_batches,r.ledger.in_fallback_batches,r.ledger.total],[12,8,20]);
 for(const it of items)assert.ok(r.text.includes(it.quote),it.id);                 // no evidence dropped, in verified or fallback batches
 assert.ok(r.text.includes('[F9]')&&r.text.includes('[F1]'));                      // local ids mapped back to item ids
 assert.equal(r.batches[1]!.text.includes('normal'),false);                        // the rejected model sentence is never shown
 for(const b of c.seen)assert.ok(b.citations.length<=8);
});

test('GEN-08 one safe retry after a provider failure; no retry unless asked',async()=>{
 let n=0;const flaky=clientOf(()=>{n++;if(n===1)throw new Error('busy');return good();});
 const noRetry=await explainAnswer(flaky,'q',answered);assert.equal(noRetry.mode,'verified_evidence_fallback');
 n=0;const retried=await explainAnswer(flaky,'q',answered,undefined,{retryProviderFailure:true,retryDelayMs:1});assert.equal(retried.mode,'real_model_verified');assert.equal(n,2);
 const always=clientOf(()=>{throw new Error('down');});const r=await explainAnswer(always,'q',answered,undefined,{retryProviderFailure:true,retryDelayMs:1});assert.deepEqual([r.mode,r.rejected?.reasons],['verified_evidence_fallback',['PROVIDER_FAILED']]);assert.equal(always.seen.length,2);
});
