import type {ReportedFactV1} from './contracts.js';

// Phase 4 / M07: longitudinal assembly over summaries that were already validated.
// It only regroups quoted source facts by test and date. It never averages, never picks a "correct" value,
// never computes a change or a trend, and never turns an upload date into a clinical date without saying so.
export interface TimelineEntry {source_document_id:string;date:string;date_source:'document_date'|'uploaded_at';reported_information:ReportedFactV1[];}
export interface TimelinePoint {
  date:string;date_source:'document_date'|'uploaded_at';value:string;operator:string|null;unit:string|null;
  source_document_ids:string[];quotes:string[];conflicts_with_same_date:boolean;position:'most_recent'|'earlier';
}
export interface TestTimeline {test:string;points:TimelinePoint[];unavailable_in:string[];}
export interface RepeatedStatement {kind:'reported_finding'|'reported_diagnosis';quote:string;dates:string[];source_document_ids:string[];}
export interface AssembledTimeline {tests:TestTimeline[];repeated_statements:RepeatedStatement[];date_notice:string|null;}

const key=(s:string)=>s.toLowerCase().replace(/[^a-z0-9]+/g,' ').trim();
const norm=(s:string)=>s.toLowerCase().replace(/\s+/g,' ').trim();

export function assembleTimeline(entries:readonly TimelineEntry[]):AssembledTimeline{
 const tests=new Map<string,{test:string;points:Map<string,TimelinePoint>;unavailable:Set<string>}>();
 const statements=new Map<string,RepeatedStatement>();
 let uploadDated=false;
 for(const e of entries){
  if(e.date_source==='uploaded_at')uploadDated=true;
  for(const f of e.reported_information){
   const m=f.measurement;
   if(m){
    const k=key(m.label.text),t=tests.get(k)??{test:m.label.text,points:new Map(),unavailable:new Set()};tests.set(k,t);
    if(!m.value||f.certainty!=='explicit'){t.unavailable.add(e.source_document_id);continue;}
    const unit=m.unit?.text??null,op=m.operator?.symbol??null,pk=[e.date,e.date_source,op??'',m.value.decimal,unit??''].join('|');
    const p=t.points.get(pk);
    if(p){if(!p.source_document_ids.includes(e.source_document_id)){p.source_document_ids.push(e.source_document_id);p.quotes.push(f.evidence.quote);}}
    else t.points.set(pk,{date:e.date,date_source:e.date_source,value:m.value.decimal,operator:op,unit,source_document_ids:[e.source_document_id],quotes:[f.evidence.quote],conflicts_with_same_date:false,position:'earlier'});
   }else if(f.kind==='reported_finding'||f.kind==='reported_diagnosis'){
    const sk=f.kind+'|'+norm(f.evidence.quote),s=statements.get(sk)??{kind:f.kind,quote:f.evidence.quote,dates:[],source_document_ids:[]};statements.set(sk,s);
    if(!s.source_document_ids.includes(e.source_document_id)){s.source_document_ids.push(e.source_document_id);s.dates.push(e.date);}
   }
  }
 }
 const out:TestTimeline[]=[];
 for(const t of tests.values()){
  const points=[...t.points.values()].sort((a,b)=>a.date<b.date?-1:a.date>b.date?1:a.value<b.value?-1:a.value>b.value?1:0);
  if(!points.length&&!t.unavailable.size)continue;
  const last=points.at(-1)?.date;
  for(const p of points){
   p.position=p.date===last?'most_recent':'earlier';
   p.conflicts_with_same_date=points.some(q=>q!==p&&q.date===p.date&&(q.value!==p.value||q.unit!==p.unit||q.operator!==p.operator));
  }
  out.push({test:t.test,points,unavailable_in:[...t.unavailable]});
 }
 out.sort((a,b)=>a.test.localeCompare(b.test));
 return {tests:out,repeated_statements:[...statements.values()].filter(s=>s.source_document_ids.length>1),
  date_notice:uploadDated?'Some records have no report date; for those the upload date is shown and labelled. It may differ from the date the test was taken.':null};
}

export function renderTimeline(t:AssembledTimeline):string{
 const lines:string[]=[];
 for(const x of t.tests){
  lines.push(x.test);
  for(const p of x.points){
   const tag=p.date_source==='document_date'?'report date':'upload date, not a confirmed test date';
   const n=p.source_document_ids.length;
   lines.push('  '+p.date+' ('+tag+'): '+(p.operator?p.operator+' ':'')+p.value+(p.unit?' '+p.unit:'; unit not stated')
    +(n>1?' (same value in '+n+' reports)':'')+(p.conflicts_with_same_date?' [differs from another value reported for the same date]':'')+(p.position==='most_recent'?' [latest listed]':''));
  }
  if(x.unavailable_in.length)lines.push('  value unavailable or unclear in '+x.unavailable_in.length+' report(s)');
 }
 for(const s of t.repeated_statements)lines.push('Repeated statement ('+s.dates.join(', ')+'): '+JSON.stringify(s.quote));
 if(t.date_notice)lines.push(t.date_notice);
 return lines.join('\n');
}
