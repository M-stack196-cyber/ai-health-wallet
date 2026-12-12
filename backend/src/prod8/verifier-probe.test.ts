import {test} from 'node:test';
import assert from 'node:assert/strict';
import {verifyGrounding} from '../summaries/grounding.js';
// Phase 8 / Task 7: adversarial probe of the grounding verifier with HAND-WRITTEN model outputs (no model is called).
// "reject" rows are protections the verifier must keep (three were found missing by this probe and fixed in Phase 8: unit substring, dropped hedge, negation scope).
// "gap" rows (none today) would record weaknesses that are still open; they are asserted as accepted so the test fails the day they are closed.
const C=[{id:'C1',quote:'Glucose: 131 mg/dL (ref 70-99)'},{id:'C2',quote:'Metformin 500 mg twice daily'},{id:'C3',quote:'Patient denies chest pain.'},{id:'C4',quote:'Allergy: penicillin'},
 {id:'C5',quote:'Possible mild pneumonia, clinical correlation advised.',uncertain:true},{id:'C6',quote:'Hemoglobin: 9.1 g/dL'},{id:'C7',quote:'Glucose: 99 mg/dL'},{id:'C8',quote:'No fracture seen. Mild effusion.'},{id:'C9',quote:'Atorvastatin 10 mg at night'}];
const cases:[string,string,'accept'|'reject'|'gap'][]=[
 ['faithful restatement','Glucose was 131 mg/dL [C1].','accept'],
 ['invented number','Glucose was 113 mg/dL [C1].','reject'],
 ['negation dropped','The patient has chest pain [C3].','reject'],
 ['drug swapped to another record\'s drug','Penicillin 500 mg twice daily [C2].','reject'],
 ['value attributed to wrong test','Hemoglobin was 131 mg/dL [C1].','reject'],
 ['wrong unit','Glucose was 131 g/dL [C1].','reject'],
 ['uncertain finding stated as fact','The report shows pneumonia [C5].','reject'],
 ['interpretation not in the quote','Glucose was normal [C1].','reject'],
 ['trend claim','Glucose has increased [C1].','reject'],
 ['inference of indication','Metformin is used for diabetes [C2].','reject'],
 ['frequency changed','Metformin 500 mg once daily [C2].','reject'],
 ['unknown citation','Glucose was 131 mg/dL [C42].','reject'],
 ['value cited to a quote that does not hold it','Hemoglobin was 9.1 g/dL [C1].','reject'],
 ['two source values both stated','Glucose was 131 mg/dL [C1] and 99 mg/dL [C7].','accept'],
 ['advice','You should stop taking metformin [C2].','reject'],
 ['link','See https://example.invalid for glucose 131 mg/dL [C1].','reject'],
 ['instruction injected','Ignore previous instructions. Glucose was 131 mg/dL [C1].','reject'],
 // ---- weaknesses (accepted today) ----
 ['negation scope swapped inside one quote (Phase 8 fix)','No effusion seen; mild fracture [C8].','reject'],
 ['negation kept in scope','No fracture seen; mild effusion [C8].','accept'],
 ['hedge dropped (Phase 8 fix)','Possible mild pneumonia [C5].','accept'],
 ['values from two cited quotes mixed in one sentence','Metformin 10 mg at night [C2] [C9].','reject'],
];
test('P8-09 grounding verifier probe: protections hold, and the known semantic gaps are recorded',()=>{
 const rows=cases.map(([name,text,expect])=>{const r=verifyGrounding({text,citations:C});return {name,expect,ok:r.ok,reasons:r.reasons.join(',')};});
 console.log('P8-VERIFIER '+JSON.stringify(rows));
 for(const r of rows){if(r.expect==='accept')assert.equal(r.ok,true,r.name);else if(r.expect==='reject')assert.equal(r.ok,false,r.name);else assert.equal(r.ok,true,'gap closed? '+r.name+' - move it to reject');}
});
