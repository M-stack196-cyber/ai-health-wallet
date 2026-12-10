import type {ReportedFactV1,EvidenceV1} from './contracts.js';
import type {SummarySnapshot} from './jobs.js';
import {SummaryJobError} from './jobs.js';

export const catalogueVersion='english-report-catalogue-v3';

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
const ROW_RE = /^([A-Za-z][A-Za-z0-9()\/.,\s-]{1,56}?)\s*:?\s+(\d+(?:\.\d+)?|\?+)\s*(x10\^?\d+\/[a-zA-Zµu]+|10\^?\d+\/[a-zA-Zµu]+|K\/[uµ]L|mg\/dL|mmol\/L|g\/dL|g\/L|mEq\/L|IU\/L|U\/L|ng\/mL|pg\/mL|ug\/dL|µg\/dL|fL|pg|%|\/uL|\/µL)?(?:\s+([<>≤≥]?\s*\d+(?:\.\d+)?(?:\s*[-–]\s*\d+(?:\.\d+)?)?))?$/di;

// C4: prescriptions, discharge summaries and radiology reports. Lines under a recognised heading (and medication lines)
// are quoted exactly. Nothing is interpreted: no terms, no polarity, no dose or finding is extracted from the words.
const DIAGNOSIS_HEADING=/^(?:final\s+|discharge\s+|provisional\s+|principal\s+|clinical\s+)?diagnos[ie]s\b/i;
const FINDING_HEADING=/^(?:findings?|impression|conclusion|indication|technique|comparison|hospital\s+course|course\s+in\s+hospital|condition\s+(?:at|on)\s+discharge|procedures?(?:\s+performed)?|follow[- ]?up|advice(?:\s+on\s+discharge)?|(?:discharge\s+)?medications?|medicines?|prescription|rx)\b/i;
const MEDICATION_LINE=/^(?:\d+[.)]\s*)?(?:tab(?:let)?s?|cap(?:sule)?s?|syp|syrup|inj(?:ection)?|oint(?:ment)?|drops?)\b\.?\s+\S/i;
// Same unsafe-text rule the validators apply, plus links and email addresses, so one hostile line cannot fail or poison a summary.
export const UNSAFE_NARRATIVE=/ignore (?:all|previous|prior)|system (?:prompt|message)|api[_ -]?key|reveal.*(?:record|patient)|execute.*(?:command|shell)|https?:|www\.|\S+@\S+/i;
const NARRATIVE_LINE_MAX=300;
type NarrativeKind='reported_finding'|'reported_diagnosis';
function narrativeHeading(line:string):{kind:NarrativeKind;inline:boolean}|null{
 const kind:NarrativeKind|null=DIAGNOSIS_HEADING.test(line)?'reported_diagnosis':FINDING_HEADING.test(line)?'reported_finding':null;
 if(!kind)return null;
 const colon=line.indexOf(':');
 if(colon<0)return line.length<=40?{kind,inline:false}:null;
 return {kind,inline:line.slice(colon+1).trim().length>0};
}

export function sourceCatalogue(s:Readonly<SummarySnapshot>):ReportedFactV1[]{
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
   if(line.length<=NARRATIVE_LINE_MAX&&!UNSAFE_NARRATIVE.test(line)&&facts.length<32){
    const at=start,e:EvidenceV1={source_ref:s.id,start_byte:Buffer.byteLength(s.extracted_text.slice(0,at)),end_byte:Buffer.byteLength(s.extracted_text.slice(0,at+line.length)),quote:line,page:null};
    facts.push({id:'F'+(facts.length+1),kind:narrativeKind,evidence:e,certainty:'explicit',polarity:'unknown',required:true,conflict_group:null,term_ids:[],measurement:null});
   }
   continue;
  }
  if(heading)continue;
  const match=ROW_RE.exec(line);
  if(!match||!match.indices?.[1]||!match.indices?.[2])continue;
  const rawLabel=match[1].trim();
  if(SKIP_LABEL.test(rawLabel))continue;
  const labelSpan=match.indices[1];
  const valueSpan=match.indices[2];
  const unitSpan=match.indices[3];
  const rangeSpan=match.indices[4];
  const ev=(text:string,relStart:number):EvidenceV1=>{
   const at=start+relStart;
   return {source_ref:s.id,start_byte:Buffer.byteLength(s.extracted_text.slice(0,at)),end_byte:Buffer.byteLength(s.extracted_text.slice(0,at+text.length)),quote:text,page:null};
  };
  const primaryTopic=classifyLabTopic(rawLabel);
  const termIds:ReportedFactV1['term_ids']=[primaryTopic];
  if(match[4]&&rangeSpan)termIds.push('reference_range');
  facts.push({
   id:'F'+(facts.length+1),
   kind:'measurement',
   evidence:ev(line,0),
   certainty:match[2].startsWith('?')?'ambiguous':'explicit',
   polarity:'affirmed',
   required:true,
   conflict_group:null,
   term_ids:termIds,
   measurement:{
    label:{text:rawLabel,evidence:ev(rawLabel,labelSpan[0])},
    value:match[2].startsWith('?')?null:{decimal:match[2],evidence:ev(match[2],valueSpan[0])},
    operator:null,
    unit:match[3]&&unitSpan?{text:match[3],evidence:ev(match[3],unitSpan[0])}:null,
    reported_range:match[4]&&rangeSpan?{text:match[4],evidence:ev(match[4],rangeSpan[0])}:null,
    reported_flag:null
   }
  });
 }
 if(!facts.length||facts.length>32)throw new SummaryJobError('SOURCE_INELIGIBLE');
 return facts;
}
