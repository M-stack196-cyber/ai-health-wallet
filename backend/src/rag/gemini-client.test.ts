import test from 'node:test';
import assert from 'node:assert/strict';
import {createRagClient,modeOf,provenanceMatches,ragClientFromEnvironment} from './client.js';
// C5 step 2 / CFG-01: Gemini is an owner-decided demo choice behind an explicit flag. Synthetic data only; no network, no key.
const base={url:'http://127.0.0.1:8013/internal/v1/rag/',token:'ab12cd34'.repeat(8)};
const env={RAG_PROVIDER:'gemini',RAG_GEMINI_APPROVED:'true',RAG_SERVICE_URL:base.url,RAG_SERVICE_TOKEN:base.token};
const synthetic={provider:'synthetic-offline',model:'exact-evidence-selector',revision:'1',policy:'patient-records-rag-v1'};
const gemini={provider:'gemini',model:'gemini-test-model',revision:'1',policy:'patient-records-rag-v1'};

test('C5-G1 Gemini only starts with the explicit approval flag; synthetic stays the default and unknown names are refused',()=>{
 assert.equal(ragClientFromEnvironment(env)!.provider,'gemini');
 for(const bad of [{RAG_GEMINI_APPROVED:undefined},{RAG_GEMINI_APPROVED:'yes'},{RAG_GEMINI_APPROVED:'TRUE'},{RAG_PROVIDER:'openai'},{RAG_PROVIDER:'Gemini'},{RAG_PROVIDER:undefined}])
  assert.throws(()=>ragClientFromEnvironment({...env,...bad}),/Invalid private RAG configuration/);
 assert.equal(ragClientFromEnvironment({RAG_PROVIDER:'synthetic-offline',RAG_SERVICE_URL:base.url,RAG_SERVICE_TOKEN:base.token})!.provider,'synthetic-offline');
 assert.equal(ragClientFromEnvironment({}),undefined);
 assert.equal(createRagClient({...base,provider:'synthetic-offline'}).provider,'synthetic-offline');
 assert.throws(()=>createRagClient({...base,provider:'openai'}),/Invalid private RAG configuration/);
});
test('C5-G2 the AI service stays on this computer even for Gemini: only the private loopback address is accepted',()=>{
 for(const url of ['https://generativelanguage.googleapis.com/internal/v1/rag/','http://example.invalid/internal/v1/rag/','http://127.0.0.1:8013/other/'])
  assert.throws(()=>createRagClient({...base,url,provider:'gemini'}),/Invalid private RAG configuration/);
});
test('C5-G3 the reported provenance must match the configured provider exactly',()=>{
 const syn=createRagClient({...base,provider:'synthetic-offline'}),gem=createRagClient({...base,provider:'gemini'});
 assert.equal(modeOf(syn),'synthetic-offline');assert.equal(modeOf(gem),'gemini');assert.equal(modeOf({call:async()=>({})}),'synthetic-offline');
 assert.ok(provenanceMatches(syn,synthetic));assert.ok(provenanceMatches(gem,gemini));
 // A service that answers as the wrong provider, or with an odd model name, revision or policy, is refused.
 assert.equal(provenanceMatches(syn,gemini),false);assert.equal(provenanceMatches(gem,synthetic),false);
 for(const bad of [{...gemini,model:'Bad Model'},{...gemini,model:'../x'},{...gemini,model:undefined},{...gemini,revision:'2'},{...gemini,policy:'other'},null,undefined,'gemini'])
  assert.equal(provenanceMatches(gem,bad),false,JSON.stringify(bad));
 assert.equal(provenanceMatches(syn,{...synthetic,model:'other'}),false);
});
