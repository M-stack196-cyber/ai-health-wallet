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
 assert.deepEqual(run('Glucose was 95 mmol/L [C1].').reasons,['UNIT_NOT_IN_CITED_QUOTE']);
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
 assert.equal(run('The report describes mild sinus thickening [C3].').ok,true);
 assert.equal(run('The report describes mild sinus thickening.').ok,false);
});
