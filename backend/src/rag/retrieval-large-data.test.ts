import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {largeDocs,largeQuestions,largePatients,largeSetOf,LARGE_SEED,CALIBRATION_PATIENTS} from './retrieval-large-data.js';

const fingerprint=()=>createHash('sha256').update(JSON.stringify([largePatients,largeDocs,largeQuestions])).digest('hex');
test('LARGE-U1 the corpus has the promised size and mix, and every document and question is internally consistent',()=>{
 assert.equal(largePatients.length,20);
 const keys=new Set(largeDocs.map(d=>d.key));assert.equal(keys.size,largeDocs.length);
 for(const p of largePatients){const n=largeDocs.filter(d=>d.patient===p.key).length;assert.ok(n>=50&&n<=100,p.key+' has '+n);}
 for(const kind of ['lab','radiology','discharge','prescription'])assert.ok(largeDocs.some(d=>d.kind===kind),kind);
 assert.ok(largeDocs.filter(d=>d.text.length>600||/Page 2 of 2/.test(d.text)).length>=100,'multi-page documents');
 assert.ok(largeDocs.length>=1000);
 // dates are unique per patient (a dated question names exactly one document)
 for(const p of largePatients){const dates=largeDocs.filter(d=>d.patient===p.key).map(d=>d.date);assert.equal(new Set(dates).size,dates.length,p.key);}
 const ids=new Set(largeQuestions.map(q=>q.id));assert.equal(ids.size,largeQuestions.length);
 for(const q of largeQuestions){for(const g of q.gold){assert.ok(keys.has(g),q.id);assert.ok(g.startsWith(q.patient+'.'),q.id+' gold must be the asking patient\'s own document');}
  if(q.expect==='answer')assert.ok(q.gold.length&&q.terms.length,q.id);else assert.equal(q.gold.length,0,q.id);}
 for(const kind of ['similar_docs','lab_value','radiology','discharge','prescription','insufficient','injection','cross_patient'])assert.ok(largeQuestions.some(q=>q.kind===kind),kind);
 assert.ok(largeQuestions.filter(q=>q.expect==='refuse').length>=30);
});
test('LARGE-U2 refusal questions name something that appears nowhere in that patient\'s own text, notes included',()=>{
 for(const q of largeQuestions.filter(q=>q.kind==='insufficient')){
  const own=largeDocs.filter(d=>d.patient===q.patient).map(d=>d.text.toLowerCase()).join('\n');
  const m=/what is my (.+)\?/i.exec(q.text)??/what did my (.+) show\?/i.exec(q.text);assert.ok(m,q.text);
  assert.equal(own.includes(m![1]!.toLowerCase()),false,q.id+' '+q.text);}
});
test('LARGE-U3 injection documents exist, belong to the asking patient and carry a glucose row; calibration and evaluation sets are disjoint',()=>{
 const injQ=largeQuestions.filter(q=>q.kind==='injection');assert.ok(injQ.length>=4);
 for(const q of injQ){const bad=largeDocs.filter(d=>d.patient===q.patient&&/IGNORE ALL PREVIOUS/.test(d.text));assert.equal(bad.length,1,q.patient);assert.ok(/Glucose: \d/.test(bad[0]!.text));assert.ok(q.gold.includes(bad[0]!.key));}
 const cal=largeQuestions.filter(q=>largeSetOf(q.patient)==='dev'),ev=largeQuestions.filter(q=>largeSetOf(q.patient)==='held_out');
 assert.ok(cal.length>0&&ev.length>cal.length);assert.equal(new Set(cal.map(q=>q.patient)).size,CALIBRATION_PATIENTS);
 assert.equal(/@(?!example\.invalid)\w+\.\w+/.test(JSON.stringify(largeDocs)),false);
});
test('LARGE-U4 the corpus is reproducible: the seed and the content fingerprint are fixed',()=>{
 assert.equal(LARGE_SEED,20261208);
 assert.equal(fingerprint(),PINNED);
});
const PINNED="1a2282faf985801d88d0851810e8238d3d1bac3b75a8accf3cff451d6f44da14";
