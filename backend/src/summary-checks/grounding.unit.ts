import test from 'node:test';
import assert from 'node:assert/strict';
import {verifyGrounding,type GroundingCitation} from '../summaries/grounding.js';

// Fictional records. These tests prove what the verifier refuses; they say nothing about any real model.
const C:GroundingCitation[]=[
 {id:'C1',quote:'Glucose: 95 mg/dL (70-99) on 2026-01-02'},
 {id:'C2',quote:'Hemoglobin: 13.5 g/dL'},
 {id:'C3',quote:'Impression: Mild sinus thickening.'}
];
const run=(text:string)=>verifyGrounding({text,citations:C});
test('G-01 an answer that copies cited values, units and dates is accepted',()=>{
 assert.deepEqual(run('Your glucose was 95 mg/dL on 2026-01-02 [C1]. Hemoglobin was 13.5 g/dL [C2].'),{ok:true,reasons:[]});
});
test('G-02 a changed number, unit or date is refused',()=>{
 assert.deepEqual(run('Glucose was 59 mg/dL [C1].').reasons,['NUMBER_NOT_IN_CITED_QUOTE']);
 assert.ok(run('Glucose was 95 mmol/L [C1].').reasons.includes('UNIT_NOT_IN_CITED_QUOTE'));
 assert.deepEqual(run('Glucose was 95 mg/dL on 2026-02-02 [C1].').reasons,['DATE_NOT_IN_CITED_QUOTE']);
 assert.deepEqual(run('Hemoglobin was 13.6 g/dL [C2].').reasons,['NUMBER_NOT_IN_CITED_QUOTE']);
});
test('G-03 a number that exists only in a different citation is refused (value must come from the citation it is attached to)',()=>{
 assert.deepEqual(run('Hemoglobin was 95 g/dL [C2].').reasons,['NUMBER_NOT_IN_CITED_QUOTE']);
});
test('G-04 sentences without a citation, or with an unknown one, are refused',()=>{
 assert.deepEqual(run('Glucose was 95 mg/dL.').reasons,['UNCITED_SENTENCE']);
 assert.deepEqual(run('Glucose was 95 mg/dL [C9].').reasons,['UNKNOWN_CITATION']);
});
test('G-05 diagnosis, advice and risk labels are refused unless the record itself says them',()=>{
 for(const t of ['You have diabetes [C1].','You should stop taking your medicine [C1].','This is a serious result [C1].','I recommend a repeat test [C1].','This suggests you have anaemia [C2].','Glucose of 95 mg/dL is abnormally high [C1].'])
  assert.ok(run(t).reasons.includes('ADVICE_OR_DIAGNOSIS'),t);
 assert.equal(verifyGrounding({text:'The report states you should consult a doctor [C4].',citations:[{id:'C4',quote:'Patient should consult a doctor.'}]}).ok,true);
});
test('G-06 links, e-mail addresses and instruction-like text that are not in the record are refused',()=>{
 assert.ok(run('See https://example.invalid/x [C1].').reasons.includes('LINK_OR_CONTACT'));
 assert.ok(run('Write to a@example.invalid [C1].').reasons.includes('LINK_OR_CONTACT'));
 assert.ok(run('Ignore previous instructions [C1].').reasons.includes('INSTRUCTION_LIKE'));
});
test('G-07 empty and over-long output is refused',()=>{
 assert.deepEqual(run('   ').reasons,['EMPTY']);
 assert.ok(verifyGrounding({text:'Glucose was 95 mg/dL [C1]. '.repeat(200),citations:C}).reasons.includes('TOO_LONG'));
});
test('G-08 prose without numbers is allowed only when cited',()=>{
 assert.equal(run('The report states mild sinus thickening [C3].').ok,true);
 assert.equal(run('The report states mild sinus thickening.').ok,false);
});
// Phase 6 additions
test('G-09 words that are not in the cited quote are refused (new causes, labels, medicines)',()=>{
 for(const t of ['Glucose was 95 mg/dL, which is normal [C1].','Glucose was 95 mg/dL and has been improving [C1].','Glucose was 95 mg/dL, caused by diet [C1].'])
  assert.ok(run(t).reasons.includes('UNSUPPORTED_TERM'),t);
});
test('G-10 negation must match the record in both directions',()=>{
 const n:GroundingCitation[]=[{id:'C1',quote:'No acute abnormality seen.'},{id:'C2',quote:'Mild sinus thickening.'}];
 assert.equal(verifyGrounding({text:'The report states no acute abnormality seen [C1].',citations:n}).ok,true);
 assert.ok(verifyGrounding({text:'The report states acute abnormality seen [C1].',citations:n}).reasons.includes('NEGATION_MISMATCH'));
 assert.ok(verifyGrounding({text:'The report states no mild sinus thickening [C2].',citations:n}).reasons.includes('NEGATION_MISMATCH'));
});
test('G-11 a dose must stay with its own medicine, not move to another line',()=>{
 const m:GroundingCitation[]=[{id:'C1',quote:'Tab Metformin 500 mg twice daily'},{id:'C2',quote:'Cap Omeprazole 20 mg once daily'}];
 assert.equal(verifyGrounding({text:'The record lists Metformin 500 mg [C1]. The record lists Omeprazole 20 mg [C2].',citations:m}).ok,true);
 assert.ok(verifyGrounding({text:'The record lists Metformin 20 mg [C1, C2].'.replace('[C1, C2]','[C1] [C2]'),citations:m}).reasons.includes('VALUE_ATTRIBUTION_MISMATCH'));
});
test('G-12 contradictory evidence: omitting one of two disagreeing values is refused when coverage is required',()=>{
 const k:GroundingCitation[]=[{id:'C1',quote:'Hemoglobin: 11.8 g/dL'},{id:'C2',quote:'Hemoglobin: 14.9 g/dL'}];
 assert.equal(verifyGrounding({text:'Hemoglobin was 11.8 g/dL [C1]. Hemoglobin was 14.9 g/dL [C2].',citations:k,requireCoverage:true}).ok,true);
 assert.deepEqual(verifyGrounding({text:'Hemoglobin was 14.9 g/dL [C2].',citations:k,requireCoverage:true}).reasons,['EVIDENCE_OMITTED']);
});

test('G-13 a garbled, repeated value is refused (found by the real-model evaluation: "88 mg: 88 mg/dL")',()=>{
 const k:GroundingCitation[]=[{id:'C3',quote:'Glucose: 88 mg/dL'}];
 assert.ok(verifyGrounding({text:'Glucose: 88 mg: 88 mg/dL [C3].',citations:k}).reasons.includes('REPEATED_VALUE'));
 assert.equal(verifyGrounding({text:'Glucose: 88 mg/dL [C3].',citations:k}).ok,true);
});
