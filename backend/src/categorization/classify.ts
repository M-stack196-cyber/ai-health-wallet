// Phase 7 (PROPOSED FR-064): deterministic, evidence-based category suggestion. No model is used.
// It reads only text already extracted from the patient's own document and answers with the exact words it relied on (quote + offsets).
// It stays silent ("not enough evidence") when evidence is thin or points to two categories. Categories are the three that already exist.
export type SuggestedCategory='lab_report'|'prescription';
export interface CategoryEvidence {category:SuggestedCategory;uncertainty:'strong'|'moderate';quote:string;start:number;end:number;}
export type CategoryOutcome={suggestion:CategoryEvidence}|{suggestion:null;reason:'not_enough_evidence'|'conflicting_evidence'};
const HEAD=700;   // a title or heading is only trusted near the top of the document
const LAB_TITLE=/\b(?:laboratory|lab|pathology|haematology|hematology|clinical chemistry)\s+(?:test\s+)?(?:report|results?)\b/i;
const RX_TITLE=/(?:^|\n)\s*(?:prescription|rx)\b\s*[:\n]?/i;
const LAB_TERMS=/\b(?:reference range|specimen|glucose|hemoglobin|haemoglobin|creatinine|cholesterol|triglycerides|platelets|mg\/dL|g\/dL|mmol\/L|x10\^?\d+\/[uµ]L)\b/gi;
const RX_TERMS=/\b(?:tablets?|capsules?|syrup|once daily|twice daily|three times daily|dosage|refills?|sig:|take \d+|\d+\s*mg\s+(?:daily|twice|once))\b/gi;
function hits(text:string,re:RegExp){return [...text.matchAll(re)];}
const snippet=(text:string,start:number,len:number)=>{const end=Math.min(text.length,start+Math.min(len,160));return {quote:text.slice(start,end).replace(/\s+/g,' ').trim(),start,end};};
export function suggestCategory(text:string):CategoryOutcome{
 const t=text.slice(0,200_000),head=t.slice(0,HEAD);
 const labTitle=LAB_TITLE.exec(head),rxTitle=RX_TITLE.exec(head),lab=hits(t,LAB_TERMS),rx=hits(t,RX_TERMS);
 const labScore=(labTitle?3:0)+new Set(lab.map(m=>m[0].toLowerCase())).size,rxScore=(rxTitle?3:0)+new Set(rx.map(m=>m[0].toLowerCase())).size;
 // Two categories both with evidence: say so rather than pick one.
 if(labScore>=3&&rxScore>=3)return {suggestion:null,reason:'conflicting_evidence'};
 if(labTitle&&labScore>=3){const m=labTitle,e=snippet(t,m.index,m[0].length);return {suggestion:{category:'lab_report',uncertainty:'strong',...e}};}
 if(rxTitle&&rxScore>=3){const s=rxTitle.index+(rxTitle[0].length-rxTitle[0].trimStart().length),e=snippet(t,s,(rxTitle[0].trim().length)||2);return {suggestion:{category:'prescription',uncertainty:'strong',...e}};}
 if(labScore>=4&&rxScore<2){const m=lab[0]!,e=snippet(t,m.index,m[0].length);return {suggestion:{category:'lab_report',uncertainty:'moderate',...e}};}
 if(rxScore>=3&&labScore<2){const m=rx[0]!,e=snippet(t,m.index,m[0].length);return {suggestion:{category:'prescription',uncertainty:'moderate',...e}};}
 return {suggestion:null,reason:'not_enough_evidence'};
}
