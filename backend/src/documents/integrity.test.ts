import assert from 'node:assert/strict';
import {mkdtemp,rm,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {after,before,test} from 'node:test';
import {ApiError} from '../http/errors.js';
import {syntheticDigitalPdf} from '../processing/fixtures/pdf-fixtures.js';
import {ValidationUnavailableError,verifyIntegrity} from './integrity.js';

// Phase 3.1 / H1: a validator that cannot answer must never say "your file is malformed".
const config={maxFileBytes:2097152,maxConcurrentUploads:2,uploadTimeoutMs:30000,validationTimeoutMs:15000,maxImagePixels:2000000,maxPdfPages:5,downloadExpirySeconds:60,uploadRateLimitMax:1000,storage:null};
let dir:string,good:string,bad:string;
before(async()=>{
 dir=await mkdtemp(join(tmpdir(),'h1-integrity-'));
 good=join(dir,'good.pdf');bad=join(dir,'bad.pdf');
 await writeFile(good,syntheticDigitalPdf([['Synthetic nonmedical fixture']]));
 await writeFile(bad,'%PDF-1.4\nnot a real document\n');
});
after(async()=>{await rm(dir,{recursive:true,force:true});});
const signal=()=>new AbortController().signal;

test('H1-01 a valid PDF passes validation',async()=>{
 await verifyIntegrity({path:good,type:'pdf'},config,signal());
});
test('H1-02 a malformed PDF is a content rejection: 422 INVALID_DOCUMENT_CONTENT',async()=>{
 await assert.rejects(verifyIntegrity({path:bad,type:'pdf'},config,signal()),(e:unknown)=>e instanceof ApiError&&!(e instanceof ValidationUnavailableError)&&e.status===422&&e.code==='INVALID_DOCUMENT_CONTENT');
});
test('H1-03 a validation timeout on a VALID file is a retryable 503, never a 422',async()=>{
 await assert.rejects(verifyIntegrity({path:good,type:'pdf'},config,signal(),{timeoutMs:1}),(e:unknown)=>{
  assert.ok(e instanceof ValidationUnavailableError);
  assert.equal(e.status,503);assert.equal(e.code,'DOCUMENT_VALIDATION_UNAVAILABLE');
  assert.doesNotMatch(e.message,/malformed|invalid|unsupported/i);
  return true;});
});
test('H1-04 a client abort is 400 UPLOAD_INTERRUPTED, not a content verdict',async()=>{
 const c=new AbortController();const p=verifyIntegrity({path:good,type:'pdf'},config,c.signal);c.abort();
 await assert.rejects(p,(e:unknown)=>e instanceof ApiError&&e.status===400&&e.code==='UPLOAD_INTERRUPTED');
});
test('H1-05 four validations at once all finish with the right verdicts (valid x2, malformed x2)',async()=>{
 const r=await Promise.allSettled([good,bad,good,bad].map(p=>verifyIntegrity({path:p,type:'pdf'},config,signal())));
 assert.deepEqual(r.map(x=>x.status),['fulfilled','rejected','fulfilled','rejected']);
 for(const x of [r[1],r[3]])assert.equal(((x as PromiseRejectedResult).reason as ApiError).status,422);
});
test('H1-06 the log line carries duration and outcome but no path or file name',async()=>{
 const lines:string[]=[];const orig=console.info;console.info=(...a:unknown[])=>{lines.push(a.join(' '));};
 try{await verifyIntegrity({path:good,type:'pdf'},config,signal());}finally{console.info=orig;}
 const line=lines.find(l=>l.startsWith('document-validation '));
 assert.ok(line&&/duration_ms=\d+ outcome=valid/.test(line));
 assert.doesNotMatch(line,/good\.pdf|h1-integrity|\//);
});
