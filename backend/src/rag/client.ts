import {randomUUID} from 'node:crypto';
import {ApiError} from '../http/errors.js';
export const embeddingModel='synthetic-hash-32-v1',chunkerVersion='lc-recursive-600-80-v1';
// C5 / CFG-02: the second entry is an OWNER-DECIDED local demo choice (Ollama on this computer), not an approved selection. The first stays the default.
export interface EmbeddingModel {key:string;provider:string;model:string;revision:string;dimensions:number;}
export const embeddingModels:Readonly<Record<string,EmbeddingModel>>={
 'synthetic-hash-32-v1':{key:'synthetic-hash-32-v1',provider:'local-synthetic',model:'hash-token',revision:'1',dimensions:32},
 'ollama-nomic-embed-text-768-v1':{key:'ollama-nomic-embed-text-768-v1',provider:'ollama-local',model:'nomic-embed-text',revision:'1',dimensions:768}
};
export const insufficient='The available health records do not contain enough information to answer this question.';
// M08-007: fixed wording, never generated. Wording has no clinical approval (CFG-06 does not apply to it, but it is not clinically reviewed).
export const safetyNoticeId='non_diagnostic_v1';
export const safetyNotice='This service does not diagnose or give medical advice about symptoms. Symptoms should be assessed by a qualified health professional; seek urgent medical care if they are severe or sudden.';
export const ragUnavailable=()=>new ApiError(503,'RAG_UNAVAILABLE','Record questions are temporarily unavailable.');
export function validateVector(v:unknown,dimensions=32):number[]{
 if(!Array.isArray(v)||v.length!==dimensions||v.some(x=>typeof x!=='number'||!Number.isFinite(x)||Math.abs(x)>1)||!v.some(x=>x!==0))throw ragUnavailable();return v;
}
// C5 step 2 / CFG-01: 'gemini' is an OWNER-DECIDED demo choice behind RAG_GEMINI_APPROVED=true. It is not an approved provider for real patient data.
export type RagProvider='synthetic-offline'|'gemini';
export interface RagClient {embedding?:EmbeddingModel;provider?:RagProvider;call(operation:'chunks'|'embedding'|'answers'|'explain',body:Record<string,unknown>,signal?:AbortSignal):Promise<any>;}
/** Own keys only: a name such as __proto__ or constructor must not find an inherited object. */
const namedModel=(name:string)=>typeof name==='string'&&Object.hasOwn(embeddingModels,name)?embeddingModels[name]:undefined;
/** A client that names no embedding model (a test double, for example) means the default synthetic one. */
export const modelOf=(client:RagClient):EmbeddingModel=>client.embedding??embeddingModels[embeddingModel]!;
/** Answers for a record question, as shown to the user: the mode names the provider that selected the citations. */
export const modeOf=(client:RagClient):RagProvider=>client.provider??'synthetic-offline';
/** What the AI service must report as its provenance: exact for the synthetic selector, a safe model-name shape for Gemini. */
export function provenanceMatches(client:RagClient,p:any):boolean{
 if(p?.revision!=='1'||p?.policy!=='patient-records-rag-v1')return false;
 return modeOf(client)==='gemini'?p.provider==='gemini'&&typeof p.model==='string'&&/^[a-z0-9][a-z0-9.\-]{2,59}$/.test(p.model):p.provider==='synthetic-offline'&&p.model==='exact-evidence-selector';
}
export function createRagClient(config:{provider:string;url:string;token:string;embedding?:string;timeoutMs?:number}):RagClient&{embedding:EmbeddingModel}{
 const url=new URL(config.url),embedding=namedModel(config.embedding??embeddingModel),timeoutMs=config.timeoutMs??10000;
 if(!embedding||!Number.isSafeInteger(timeoutMs)||timeoutMs<1000||timeoutMs>120000)throw Error('Invalid private RAG configuration.');
 if(!['synthetic-offline','gemini'].includes(config.provider)||url.protocol!=='http:'||!['127.0.0.1','[::1]'].includes(url.hostname)||url.pathname!=='/internal/v1/rag/'||url.search||url.hash||url.username||url.password||!/^[a-f0-9]{64}$/.test(config.token))throw Error('Invalid private RAG configuration.');
 return {embedding,provider:config.provider as RagProvider,async call(operation:'chunks'|'embedding'|'answers'|'explain',body:Record<string,unknown>,signal?:AbortSignal){
  const requestId=randomUUID();
  try{
   const response=await fetch(new URL(operation,url),{method:'POST',redirect:'error',headers:{Authorization:'Bearer '+config.token,'Content-Type':'application/json'},body:JSON.stringify({schema_version:1,request_id:requestId,...body}),signal:AbortSignal.any([AbortSignal.timeout(timeoutMs),...(signal?[signal]:[])])});
   const reader=response.body?.getReader();let size=0;const parts:Uint8Array[]=[];
   try{if(reader)while(true){const p=await reader.read();if(p.done)break;size+=p.value.length;if(size>524288)throw Error();parts.push(p.value);}}finally{await reader?.cancel().catch(()=>{});}
   const value=JSON.parse(Buffer.concat(parts).toString());
   if(!response.ok||value.schema_version!==1||value.request_id!==requestId)throw Error();
   if(operation!=='answers'&&operation!=='explain'&&(value.model?.key!==embedding.key||value.model?.provider!==embedding.provider||value.model?.model!==embedding.model||value.model?.revision!==embedding.revision||value.model?.dimensions!==embedding.dimensions))throw Error();
   return value;
  }catch{throw ragUnavailable();}
 }};
}

/** Builds the private RAG client from deployment settings; absent settings mean "not available", partial or odd ones refuse to start. */
export function ragClientFromEnvironment(env:NodeJS.ProcessEnv=process.env){
 if(!env.RAG_SERVICE_URL)return undefined;
 const provider=env.RAG_PROVIDER;
 // Gemini sends record text to Google, so it only starts with an explicit approval flag set by the owner.
 if(provider!=='synthetic-offline'&&!(provider==='gemini'&&env.RAG_GEMINI_APPROVED==='true'))throw Error('Invalid private RAG configuration.');
 // The embedding model is chosen by name. The default is the synthetic one; the local Ollama one needs a longer wait because it really computes.
 const embedding=env.RAG_EMBEDDING_MODEL??embeddingModel;
 return createRagClient({provider,url:env.RAG_SERVICE_URL,token:env.RAG_SERVICE_TOKEN??'',embedding,timeoutMs:provider==='gemini'?60000:embedding===embeddingModel?10000:75000});
}
