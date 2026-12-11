import type {ReportedFactV1,EvidenceV1} from './contracts.js';
import type {SummarySnapshot} from './jobs.js';
import {SummaryJobError} from './jobs.js';

export const catalogueVersion='english-report-catalogue-v4';

export type LabTopic = 'glucose' | 'hemoglobin' | 'hematocrit' | 'wbc' | 'rbc' | 'platelets' | 'creatinine' | 'sodium' | 'potassium' | 'chloride' | 'lab_measurement';

export function classifyLabTopic(label: string): LabTopic {
  const s = label.toLowerCase();
  if (/\b(?:glucose|blood\s+sugar|fbs|rbs)\b/.test(s)) return 'glucose';
  if (/\b(?:ha?emoglobin|hgb|hb)\b/.test(s)) return 'hemoglobin';
  if (/\b(?:hematocrit|haematocrit|hct|pcv|packed\s+cell\s+volume)\b/.test(s)) return 'hematocrit';
  if (/\b(?:wbc|tlc|white\s+(?:blood\s+)?cells?|leukocytes?|leucocytes?)\b/.test(s)) return 'wbc';
  if (/\b(?:rbc|red\s+(?:blood\s+)?cells?|erythrocytes?)\b/.test(s)) return 'rbc';
  if (/\b(?:platelets?|thrombocytes?|plt)\b/.test(s)) return 'platelets';
  if (/\b(?:creatinine|creat)\b/.test(s)) return 'creatinine';
  if (/\b(?:sodium|na)\b/.test(s)) return 'sodium';
  if (/\b(?:potassium|k)\b/.test(s)) return 'potassium';
  if (/\b(?:chloride|cl)\b/.test(s)) return 'chloride';
  return 'lab_measurement';
}

const SKIP_LABEL = /^(?:medical\s+laboratory|laboratory\s+report|test\s+results?|parameter|patient\s+id|date|name|age|gender|sex|doctor|hospital|specimen|sample|page|phone|address)\b/i;
const ROW_RE = /^([A-Za-z][A-Za-z0-9()\/.,\s-]{1,56}?)\s*:?\s+([<>≤≥])?\s*(\d+(?:\.\d+)?|\?+)\s*(x10\^?\d+\/[a-zA-Zµu]+|10\^?\d+\/[a-zA-Zµu]+|K\/[uµ]L|mg\/dL|mmol\/L|g\/dL|g\/L|mEq\/L|IU\/L|U\/L|ng\/mL|pg\/mL|ug\/dL|µg\/dL|fL|pg|%|\/uL|\/µL)?(?:\s+\(?\b(H|L|N|High|Low|Normal)\b\)?)?(?:\s+[(\[]?([<>≤≥]?\s*\d+(?:\.\d+)?(?:\s*[-–]\s*\d+(?:\.\d+)?)?)[)\]]?)?(?:\s+\(?\b(H|L|N|High|Low|Normal)\b\)?)?$/di;

// C4: prescriptions, discharge summaries and radiology reports. Lines under a recognised heading (and medication lines)
// are quoted exactly. Nothing is interpreted: no terms, no polarity, no dose or finding is extracted from the words.
const DIAGNOSIS_HEADING=/^(?:final\s+|discharge\s+|provisional\s+|principal\s+|clinical\s+)?diagnos[ie]s\b/i;
const FINDING_HEADING=/^(?:findings?|impression|conclusion|indication|technique|comparison|hospital\s+course|course\s+in\s+hospital|condition\s+(?:at|on)\s+discharge|procedures?(?:\s+performed)?|follow[- ]?up|advice(?:\s+on\s+discharge)?|(?:discharge\s+)?medications?|medicines?|prescription|rx)\b/i;
const MEDICATION_LINE=/^(?:\d+[.)]\s*)?(?:tab(?:let)?s?|cap(?:sule)?s?|syp|syrup|inj(?:ection)?|oint(?:ment)?|drops?)\b\.?\s+\S/i;
// Same unsafe-text rule the validators apply, plus links and email addresses, so one hostile line cannot fail or poison a summary.
export const UNSAFE_NARRATIVE=/ignore (?:all|previous|prior)|system (?:prompt|message)|api[_ -]?key|reveal.*(?:record|patient)|execute.*(?:command|shell)|https?:|www\.|\S+@\S+/i;
// A row that has a label, a unit and a number-like token that is not a clean number ("13,5", "9O"): kept as an ambiguous measurement with no value, never skipped.
const NOISY_ROW=/^([A-Za-z][A-Za-z0-9()\/.,\s-]{1,56}?)\s*:?\s+([0-9][0-9OolI.,]*|[OolI][0-9][0-9OolI.,]*)\s*(x10\^?\d+\/[a-zA-Zµu]+|10\^?\d+\/[a-zA-Zµu]+|K\/[uµ]L|mg\/dL|mmol\/L|g\/dL|g\/L|mEq\/L|IU\/L|U\/L|ng\/mL|pg\/mL|ug\/dL|µg\/dL|fL|pg|%|\/uL|\/µL)$/di;
const TOLERANT_LINE_MAX=300;        // retrieval and digests keep their earlier limit
const NARRATIVE_LINE_MAX=1000;   // the contract allows quotes up to 1024 characters
const FACT_LIMIT=32;              // the contract allows at most 32 facts per source
type NarrativeKind='reported_finding'|'reported_diagnosis';
function narrativeHeading(line:string):{kind:NarrativeKind;inline:boolean}|null{
 const kind:NarrativeKind|null=DIAGNOSIS_HEADING.test(line)?'reported_diagnosis':FINDING_HEADING.test(line)?'reported_finding':null;
 if(!kind)return null;
 const colon=line.indexOf(':');
 if(colon<0)return line.length<=40?{kind,inline:false}:null;
 return {kind,inline:line.slice(colon+1).trim().length>0};
}

// Tolerant form used by retrieval and digests: lines it cannot take are skipped. Unchanged behaviour.
export function sourceCatalogue(s:Readonly<SummarySnapshot>):ReportedFactV1[]{return buildCatalogue(s,false);}
// Strict form used by report and history summaries (phase 4 / M07). It never drops medical text silently:
//  - a line over the quote limit is split at sentence ends, and if a piece is still too long the source is refused;
//  - more than 32 facts refuses the source instead of cutting it off;
//  - measurements that repeat the same test with different values or units in one report are marked as conflicting.
// Only links, e-mail addresses and instruction-like lines are dropped on purpose (prompt-injection policy).
export function summaryCatalogue(s:Readonly<SummarySnapshot>):ReportedFactV1[]{return buildCatalogue(s,true);}
function sentenceSpans(line:string):[number,number][]{
 const spans:[number,number][]=[];let from=0;const re=/[.!?;](?=\s|$)/g;let m:RegExpExecArray|null;
 while((m=re.exec(line))){const end=m.index+1;if(line.slice(from,end).trim()){spans.push([from,end]);}from=end;}
 if(line.slice(from).trim())spans.push([from,line.length]);
 return spans;
}
function buildCatalogue(s:Readonly<SummarySnapshot>,strict:boolean):ReportedFactV1[]{
 const facts:ReportedFactV1[]=[];let cursor=0;let section:NarrativeKind|null=null;
 for(const raw of s.extracted_text.split('\n')){
  const trimOffset=raw.search(/\S/);
  const line=trimOffset>=0?raw.trim():'';
  const start=cursor+(trimOffset>=0?trimOffset:0);
  cursor+=raw.length+1;
  if(!line){section=null;continue;}
  const heading=narrativeHeading(line),medication=MEDICATION_LINE.test(line);
  // A line with a recognised unit is still a lab measurement even inside a section; a heading with text on its own line never opens a section.
  const labRow=!heading&&!medication?ROW_RE.exec(line):null,labWithUnit=labRow!==null&&!!labRow[3];
  const narrativeKind:NarrativeKind|null=heading?heading.kind:medication?'reported_finding':labWithUnit?null:section;
  if(heading)section=heading.inline?null:heading.kind;
  if(narrativeKind&&!(heading&&!heading.inline)){
   if(!UNSAFE_NARRATIVE.test(line)){
    // Pieces of this line to quote: the whole line, or (strict only) sentence pieces when it is too long.
    let pieces:[number,number][]=[[0,line.length]];
    const lineMax=strict?NARRATIVE_LINE_MAX:TOLERANT_LINE_MAX;
    if(line.length>lineMax){
     if(!strict)pieces=[];
     else{pieces=sentenceSpans(line).map(([a,b])=>{const t=line.slice(a,b),lead=t.length-t.trimStart().length;return [a+lead,b-(t.length-t.trimEnd().length)] as [number,number];});
      if(!pieces.length||pieces.some(([a,b])=>b-a>NARRATIVE_LINE_MAX))throw new SummaryJobError('SOURCE_INELIGIBLE');}
    }
    for(const [a,b] of pieces){
     if(facts.length>=FACT_LIMIT){if(strict)throw new SummaryJobError('SOURCE_INELIGIBLE');break;}
     const at=start+a,text=line.slice(a,b);
     const e:EvidenceV1={source_ref:s.id,start_byte:Buffer.byteLength(s.extracted_text.slice(0,at)),end_byte:Buffer.byteLength(s.extracted_text.slice(0,at+text.length)),quote:text,page:null};
     facts.push({id:'F'+(facts.length+1),kind:narrativeKind,evidence:e,certainty:'explicit',polarity:'unknown',required:true,conflict_group:null,term_ids:[],measurement:null});
    }
   }
   continue;
  }
  if(heading)continue;
  const match=ROW_RE.exec(line);
  if(!match&&strict){
   const noisy=NOISY_ROW.exec(line);
   if(noisy?.indices?.[1]&&noisy.indices[3]&&!SKIP_LABEL.test(noisy[1].trim())){
    if(facts.length>=FACT_LIMIT)throw new SummaryJobError('SOURCE_INELIGIBLE');
    const label=noisy[1].trim(),at=(text:string,rel:number):EvidenceV1=>{const a=start+rel;return {source_ref:s.id,start_byte:Buffer.byteLength(s.extracted_text.slice(0,a)),end_byte:Buffer.byteLength(s.extracted_text.slice(0,a+text.length)),quote:text,page:null};};
    facts.push({id:'F'+(facts.length+1),kind:'measurement',evidence:at(line,0),certainty:'ambiguous',polarity:'affirmed',required:true,conflict_group:null,term_ids:[classifyLabTopic(label)],
     measurement:{label:{text:label,evidence:at(label,noisy.indices[1][0])},value:null,operator:null,unit:{text:noisy[3],evidence:at(noisy[3],noisy.indices[3][0])},reported_range:null,reported_flag:null}});
   }
   continue;
  }
  if(!match||!match.indices?.[1]||!match.indices?.[3])continue;
  if(strict&&facts.length>=FACT_LIMIT&&!SKIP_LABEL.test(match[1].trim()))throw new SummaryJobError('SOURCE_INELIGIBLE');
  const rawLabel=match[1].trim();
  if(SKIP_LABEL.test(rawLabel))continue;
  const labelSpan=match.indices[1],opSpan=match.indices[2],valueSpan=match.indices[3],unitSpan=match.indices[4],rangeSpan=match.indices[6];
  const flagSpan=match.indices[5]??match.indices[7],flagText=match[5]??match[7];
  const ev=(text:string,relStart:number):EvidenceV1=>{
   const at=start+relStart;
   return {source_ref:s.id,start_byte:Buffer.byteLength(s.extracted_text.slice(0,at)),end_byte:Buffer.byteLength(s.extracted_text.slice(0,at+text.length)),quote:text,page:null};
  };
  const primaryTopic=classifyLabTopic(rawLabel);
  // OCR can split one number in two ("Glucose 1 05 mg/dL"). For a known test a number at the end of the label is not trusted:
  // the value is left unavailable and the row is marked ambiguous instead of reporting "05".
  const splitNumber=primaryTopic!=='lab_measurement'&&/[\s,]\d+$/.test(rawLabel);
  const unclear=match[3].startsWith('?')||splitNumber;
  const termIds:ReportedFactV1['term_ids']=[primaryTopic];
  if(match[6]&&rangeSpan)termIds.push('reference_range');
  const flagValue=flagText?({h:'high',high:'high',l:'low',low:'low',n:'normal',normal:'normal'} as const)[flagText.toLowerCase() as 'h']:undefined;
  facts.push({
   id:'F'+(facts.length+1),
   kind:'measurement',
   evidence:ev(line,0),
   certainty:unclear?'ambiguous':'explicit',
   polarity:'affirmed',
   required:true,
   conflict_group:null,
   term_ids:termIds,
   measurement:{
    label:{text:rawLabel,evidence:ev(rawLabel,labelSpan[0])},
    value:unclear?null:{decimal:match[3],evidence:ev(match[3],valueSpan[0])},
    operator:!unclear&&match[2]&&opSpan?{symbol:match[2] as '<'|'>'|'≤'|'≥',evidence:ev(match[2],opSpan[0])}:null,
    unit:match[4]&&unitSpan?{text:match[4],evidence:ev(match[4],unitSpan[0])}:null,
    reported_range:match[6]&&rangeSpan?{text:match[6],evidence:ev(match[6],rangeSpan[0])}:null,
    reported_flag:flagValue&&flagSpan&&flagText?{value:flagValue,evidence:ev(flagText,flagSpan[0])}:null
   }
  });
 }
 if(!facts.length||facts.length>FACT_LIMIT)throw new SummaryJobError('SOURCE_INELIGIBLE');
 if(strict)markConflicts(facts);
 return facts;
}

// Same test written twice in one report with a different value or unit. Both lines are kept and flagged; nothing is chosen or averaged.
const testKey=(label:string)=>label.toLowerCase().replace(/[^a-z0-9]+/g,' ').trim();
function markConflicts(facts:ReportedFactV1[]):void{
 const byKey=new Map<string,ReportedFactV1[]>();
 for(const f of facts){const m=f.measurement;if(!m||!m.value||f.certainty!=='explicit')continue;const k=testKey(m.label.text);byKey.set(k,[...(byKey.get(k)??[]),f]);}
 let n=0;
 for(const group of byKey.values()){
  if(group.length<2)continue;
  const forms=new Set(group.map(f=>f.measurement!.value!.decimal+'|'+(f.measurement!.unit?.text??'')));
  if(forms.size<2)continue;
  const id='C'+(++n);
  for(const f of group)f.conflict_group=id;
 }
}
