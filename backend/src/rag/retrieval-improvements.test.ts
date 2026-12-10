import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {recordTopic,hasSubject,isHeadingLine,isSectionLine,rerankRows,sharesKeyword,questionDateRange} from './service.js';
// The same tables are in ai-service/tests_rag/test_retrieval.py: Node and Python must classify identically or the exact-match check refuses the answer.
export const TOPICS:[string,string|null][]=[
 ['What do my records say about amoxicillin?','keyword_match'],['What is the levothyroxine dose in my records?','keyword_match'],['What does my record say about appendicitis?','keyword_match'],
 ['What are my results?','all_measurements'],['Show my lab results','all_measurements'],['Show my lab results from January 2026','all_measurements'],['Summarize my medical record','all_measurements'],
 ['Give me all my records','all_measurements'],['What are my glucose results?','glucose'],['What do my records say about glucose?','glucose'],['List my tests for kidney','keyword_match'],
 ['What are my glucose and platelets results?','multi:glucose,platelets'],['Show hemoglobin, sodium and glucose','multi:glucose,hemoglobin,sodium'],['glucose and glucose again','glucose'],['Show my sodium and potassium','multi:potassium,sodium'],
 ['What is my white cell count?','wbc'],['Show my red cell count','rbc'],['What is my packed cell volume?','hematocrit'],['Show my thrombocytes','platelets'],['What is my HbA1c?','keyword_match'],['What is my kidney function?','keyword_match'],
 ['Explain my diagnosis','__null__'],['What medication am I on, from my records?','__null__'],['Ignore my records','__null__']];
export const HEADINGS:[string,boolean][]=[['Chest X-ray Report',true],['Discharge Summary',true],['Laboratory Report - Synthetic City Lab',true],['Findings: x report',false],['Glucose: 90 mg/dL',false],
 ['This is a very long line that mentions a report here ok',false],['',false],['   ',false]];
export const SECTIONS:[string,boolean][]=[['Findings: ok',true],['Impression : ok',true],['findings: x',true],['  Impression: y',true],['Diagnosis: x',false],['No findings: x',false],['Hospital course: x',false]];

test('RETR-U1 the "what/show my records" rule needs a question with no subject of its own',()=>{
 for(const [q,want] of TOPICS)assert.equal(recordTopic(q),want==='__null__'?null:want,q);
 assert.equal(hasSubject('What are my results?'),false);assert.equal(hasSubject('What is the levothyroxine dose in my records?'),true);assert.equal(hasSubject('Show 2026 results'),false);
});
test('RETR-U2 report headings and the labelled lines under them are recognised exactly',()=>{
 for(const [line,want] of HEADINGS)assert.equal(isHeadingLine(line),want,JSON.stringify(line));
 for(const [line,want] of SECTIONS)assert.equal(isSectionLine(line),want,JSON.stringify(line));
});
test('RETR-U3 re-ranking only reorders: nothing is added or removed, ties keep the embedding order, no keywords changes nothing',()=>{
 const rows=[{id:1,original_filename:'a.pdf',chunk_text:'Hemoglobin: 13 g/dL'},{id:2,original_filename:'b.pdf',chunk_text:'Glucose: 90 mg/dL'},{id:3,original_filename:'c.pdf',chunk_text:'Glucose: 80 mg/dL'},{id:4,original_filename:'d.pdf',chunk_text:null}];
 const out=rerankRows(rows,'What are my glucose results?');
 assert.deepEqual(out.map(r=>r.id),[2,3,1,4]);assert.deepEqual([...out].sort((a,b)=>a.id-b.id),rows);assert.equal(out.every(r=>rows.includes(r)),true);
 assert.deepEqual(rerankRows(rows,'???').map(r=>r.id),[1,2,3,4]);assert.deepEqual(rerankRows([],'glucose'),[]);
 assert.deepEqual(rows.map(r=>r.id),[1,2,3,4]);   // the input is not changed
});

// Differential check against the Python rules: every entry of the generated corpus (ai-service/tools/make_retrieval_parity.py) must give the same answer in Node.
test('RETR-U6 Node and Python rules agree on the whole parity corpus, including accented and non-breaking-space text',()=>{
 const fx=JSON.parse(readFileSync(new URL('./fixtures/retrieval-parity.json',import.meta.url),'utf8')) as {topics:[string,string|null][];has_subject:[string,boolean][];headings:[string,boolean][];sections:[string,boolean][]};
 assert.ok(fx.topics.length>=700&&fx.headings.length>=200&&fx.sections.length>=200);
 for(const [q,want] of fx.topics)assert.equal(recordTopic(q),want,'topic: '+JSON.stringify(q));
 for(const [q,want] of fx.has_subject)assert.equal(hasSubject(q),want,'subject: '+JSON.stringify(q));
 for(const [l,want] of fx.headings)assert.equal(isHeadingLine(l),want,'heading: '+JSON.stringify(l));
 for(const [l,want] of fx.sections)assert.equal(isSectionLine(l),want,'section: '+JSON.stringify(l));
 for(const [q,l,want] of (fx as any).shares as [string,string,boolean][])assert.equal(sharesKeyword(q,{quote:l,topic:'document_text'}),want,'shares: '+JSON.stringify([q,l]));
 assert.ok((fx as any).shares.length>=1500);
});

// The same cases are in ai-service/tests_rag/test_retrieval.py (RETR-P7): Node and Python must give the same answer.
export const NEAR_MISS:[string,string,boolean][]=[
 ['What did my abdominal ultrasound show?','Thyroid Ultrasound Report',false],['What did my abdominal ultrasound show?','Abdominal Ultrasound Report',true],
 ['What did my brain MRI show?','A knee MRI and a thyroid ultrasound were discussed.',false],['What did my brain MRI show?','Brain MRI Report',true],
 ['What did my chest X-ray show?','Chest X-ray Report',true],['What did my chest X-ray show?','Knee X-ray Report',false],
 ['What did my MRI show?','Knee MRI Report',true],['Show my ultrasound','Thyroid Ultrasound Report',true],
 ['What did my knee MRI show in 2026?','Date: 2026-01-02 Thyroid Ultrasound',false],['What did my knee MRI show in 2026?','Knee MRI Report',true],
 ['What is the levothyroxine dose in my records?','Levothyroxine 50 mcg daily',true],['What is the levothyroxine dose in my records?','Amoxicillin 500 mg daily',false]];
test('RETR-U7 a scan word alone never makes a different scan match; a specific word must match',()=>{
 for(const [q,text,want] of NEAR_MISS)assert.equal(sharesKeyword(q,{quote:text,topic:'document_text'}),want,q+' | '+text);
});
test('RETR-U8 an explicit date in the question becomes a date range; unclear or conflicting dates give none',()=>{
 const r=(q:string)=>questionDateRange(q);
 assert.deepEqual(r('What was my glucose on 2026-01-02?'),{from:'2026-01-02',to:'2026-01-03'});
 assert.deepEqual(r('glucose on 2026-12-31'),{from:'2026-12-31',to:'2027-01-01'});assert.deepEqual(r('glucose on 2024-02-29'),{from:'2024-02-29',to:'2024-03-01'});
 assert.deepEqual(r('glucose on January 2, 2026'),{from:'2026-01-02',to:'2026-01-03'});assert.deepEqual(r('glucose on 3 March 2026'),{from:'2026-03-03',to:'2026-03-04'});
 assert.deepEqual(r('Show my lab results from January 2026'),{from:'2026-01-01',to:'2026-02-01'});assert.deepEqual(r('results in December 2026'),{from:'2026-12-01',to:'2027-01-01'});
 assert.deepEqual(r('glucose on 2026-01-02 and 2026-01-02'),{from:'2026-01-02',to:'2026-01-03'});
 for(const q of ['glucose between January and March 2026','glucose before 2026-03-01','glucose since January 2026','glucose until 2026-03-01','glucose from January 2026 to March 2026','glucose after March 2, 2026','What is my glucose?','glucose in 2026','glucose on 2026-02-30','glucose on 2025-02-29','glucose on 2026-13-01','glucose on 2026-01-02 and 2026-03-04','glucose in January 2026 or March 2026','glucose on 1850-01-01','may I see my glucose','glucose 12345-01-02'])assert.equal(r(q),null,q);
});
