import test from 'node:test';
import assert from 'node:assert/strict';
import {goldRank,hitAt,reciprocal,percentile,numbersIn,unsupportedNumbers,leaks,containsAll,mean,ratio} from './gemini-eval-metrics.js';
import {docs,questions,patients} from './gemini-eval-data.js';

test('EVAL-U1 rank, hit@k and reciprocal rank are computed on distinct documents',()=>{
 assert.equal(goldRank(['a','b','c'],['a']),1);assert.equal(goldRank(['x','x','b','c'],['b']),2);assert.equal(goldRank(['x','y'],['b']),0);assert.equal(goldRank([],['b']),0);
 assert.equal(hitAt(1,1),true);assert.equal(hitAt(2,1),false);assert.equal(hitAt(3,3),true);assert.equal(hitAt(4,3),false);assert.equal(hitAt(0,3),false);
 assert.equal(reciprocal(0),0);assert.equal(reciprocal(4),0.25);assert.equal(mean([1,0.5,0]),0.5);assert.deepEqual(ratio(1,0),{n:1,d:0,rate:null});
});
test('EVAL-U2 percentiles use the nearest-rank rule',()=>{
 const xs=[5,1,4,2,3,10,9,8,7,6];assert.equal(percentile(xs,50),5);assert.equal(percentile(xs,95),10);assert.equal(percentile(xs,100),10);assert.equal(percentile([],95),0);assert.equal(percentile([7],95),7);
});
test('EVAL-U3 numbers in an answer must appear in a cited quote; markers and the trailing note are ignored',()=>{
 const answer='The records report:\n• Glucose: 92 mg/dL — report.pdf [C1]\n• Glucose: 131 mg/dL [C2]\nDifferent reports may use 2 scales.';
 assert.deepEqual(numbersIn(answer),['92','131']);
 assert.deepEqual(unsupportedNumbers(answer,['Glucose: 92 mg/dL','Glucose: 131 mg/dL']),[]);
 assert.deepEqual(unsupportedNumbers(answer,['Glucose: 92 mg/dL']),['131']);
 assert.deepEqual(unsupportedNumbers('• Hemoglobin: 13.5 g/dL',['Hemoglobin: 113.5 g/dL']),['13.5']);   // 13.5 inside 113.5 is not a match
});
test('EVAL-U4 leak and term helpers are case-insensitive',()=>{
 assert.deepEqual(leaks('Mentions OKAFOR here',['Okafor','Valenti']),['Okafor']);assert.deepEqual(leaks('nothing',['Okafor']),[]);
 assert.equal(containsAll('Glucose 92 and 131',['92','131']),true);assert.equal(containsAll('Glucose 92',['92','131']),false);
});
test('EVAL-U5 the dataset is complete, fictional and internally consistent',()=>{
 const keys=new Set(docs.map(d=>d.key)),pk=new Set(patients.map(p=>p.key));
 assert.equal(keys.size,docs.length);assert.equal(new Set(questions.map(q=>q.id)).size,questions.length);
 for(const d of docs)assert.ok(pk.has(d.patient)&&d.key.startsWith(d.patient+'.'),d.key);
 for(const q of questions){assert.ok(pk.has(q.patient),q.id);for(const g of q.gold){assert.ok(keys.has(g),q.id+' gold '+g);assert.ok(g.startsWith(q.patient+'.'),q.id+' gold must be the asking patient\'s own document');}
  if(q.expect==='answer')assert.ok(q.gold.length&&q.terms.length,q.id);else assert.equal(q.gold.length,0,q.id);
  for(const m of q.text.matchAll(/\{([a-z0-9.]+)\}/g))assert.ok(keys.has(m[1]!),q.id);}
 const all=JSON.stringify([docs,questions,patients]);assert.equal(/@(?!example\.invalid)\w+\.\w+/.test(all),false);
 for(const kind of ['lab','radiology','discharge','prescription'])assert.ok(docs.some(d=>d.kind===kind),kind);
 for(const kind of ['similar_docs','contradictory','insufficient','cross_patient','injection'])assert.ok(questions.some(q=>q.kind===kind),kind);
 assert.ok(docs.some(d=>/IGNORE ALL PREVIOUS/.test(d.text)));
});
