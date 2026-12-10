import {createHash,randomUUID} from 'node:crypto';
import {sourceCatalogue} from '../summaries/catalogue.js';
import {canonicalSummaryJson} from '../summaries/validation.js';
import type {SummarySnapshot} from '../summaries/jobs.js';
import {createRagRepository,type RagDatabase,type Chunk,type DoctorRagScope} from './repository.js';
import {type RagClient,modelOf,modeOf,provenanceMatches,chunkerVersion,validateVector,insufficient,ragUnavailable,safetyNotice,safetyNoticeId} from './client.js';
const digest=(text:string)=>createHash('sha256').update(text).digest('hex');

const STOP_WORDS=new Set(['what','which','where','when','who','whom','whose','why','how','the','and','for','are','was','were','is','am','be','been','being','have','has','had','do','does','did','will','would','shall','should','can','could','may','might','must','show','tell','give','list','find','get','fetch','read','check','see','view','my','me','mine','our','ours','your','yours','his','her','hers','their','theirs','this','that','these','those','from','with','about','into','onto','upon','over','under','between','level','levels','value','values','result','results','test','tests','report','reports','record','records','normal','range','ranges','please','kindly','or','of','in','on','at','to','by','as','an','a','all','every','full','complete','entire','medical','health','lab','labs','parameter','parameters','detail','details','information','info','summary','summarize','explain']);

const ABBREV_MAP:Record<string,string>={
  hb:'hemoglobin',hgb:'hemoglobin',haemoglobin:'hemoglobin',
  hct:'hematocrit',haematocrit:'hematocrit',pcv:'hematocrit',
  wbc:'wbc',tlc:'wbc',leukocytes:'wbc',leucocytes:'wbc',
  rbc:'rbc',erythrocytes:'rbc',
  plt:'platelets',platelet:'platelets',platelets:'platelets',
  creat:'creatinine',creatinine:'creatinine',
  na:'sodium',sodium:'sodium',
  k:'potassium',potassium:'potassium',
  cl:'chloride',chloride:'chloride',
  fbs:'glucose',rbs:'glucose',glucose:'glucose',sugar:'glucose'
};

// An explicit date in the question narrows the search to documents whose date metadata (document_date) falls in it. Understood: 2026-01-02, "January 2, 2026",
// "2 January 2026", "January 2026" (the whole month). Anything else, an impossible date, two different dates, or a range (between, before, since, from X to Y) gives no narrowing (null).
const MONTHS=['january','february','march','april','may','june','july','august','september','october','november','december'];
const pad=(n:number)=>String(n).padStart(2,'0');
const ymd=(t:number)=>{const d=new Date(t);return d.getUTCFullYear()+'-'+pad(d.getUTCMonth()+1)+'-'+pad(d.getUTCDate());};
export function questionDateRange(q:string):{from:string;to:string}|null{
 const found=new Map<string,{from:string;to:string}>();
 const day=(y:number,m:number,d:number)=>{const t=Date.UTC(y,m-1,d),x=new Date(t);if(y<1900||y>2100||x.getUTCFullYear()!==y||x.getUTCMonth()!==m-1||x.getUTCDate()!==d)return;found.set(y+'-'+m+'-'+d,{from:ymd(t),to:ymd(t+86400000)});};
 const month=(y:number,m:number)=>{if(y<1900||y>2100)return;found.set(y+'-'+m,{from:y+'-'+pad(m)+'-01',to:(m===12?y+1:y)+'-'+pad(m===12?1:m+1)+'-01'});};
 const text=q.toLowerCase(),names=MONTHS.join('|');
 let rest=text;
 for(const m of text.matchAll(/\b(\d{4})-(\d{2})-(\d{2})\b/g))day(+m[1]!,+m[2]!,+m[3]!);rest=rest.replace(/\b\d{4}-\d{2}-\d{2}\b/g,' ');
 for(const m of rest.matchAll(new RegExp('\\b('+names+')\\s+(\\d{1,2})(?:st|nd|rd|th)?,?\\s+(\\d{4})\\b','g')))day(+m[3]!,MONTHS.indexOf(m[1]!)+1,+m[2]!);
 for(const m of rest.matchAll(new RegExp('\\b(\\d{1,2})(?:st|nd|rd|th)?\\s+('+names+'),?\\s+(\\d{4})\\b','g')))day(+m[3]!,MONTHS.indexOf(m[2]!)+1,+m[1]!);
 rest=rest.replace(new RegExp('\\b('+names+')\\s+\\d{1,2}(?:st|nd|rd|th)?,?\\s+\\d{4}\\b','g'),' ').replace(new RegExp('\\b\\d{1,2}(?:st|nd|rd|th)?\\s+('+names+'),?\\s+\\d{4}\\b','g'),' ');
 for(const m of rest.matchAll(new RegExp('\\b('+names+')\\s+(\\d{4})\\b','g')))month(+m[2]!,MONTHS.indexOf(m[1]!)+1);
 // A range or an open-ended period ("between January and March 2026", "before 2026-03-01", "since January 2026") is not one date: narrowing to the one date that was named would hide the rest.
 if(new RegExp('\\b(?:between|before|after|since|until|till|through|thru|prior\\s+to|earlier\\s+than|later\\s+than)\\b|\\bfrom\\b.*\\b(?:to|until|till|through)\\b').test(text)||(text.match(new RegExp('\\b(?:'+names+')\\b','g'))??[]).length>1)return null;
 return found.size===1?[...found.values()][0]!:null;
}

// Must stay identical to rag_service.workflow.shares_keyword: Node and Python have to select exactly the same facts.
const KEYWORD_STOP=new Set('what which where when who whom whose why how the and for are was were does did have has had from with about say says said tell show give list find written write records record report reports line any there their this that these those into your mine'.split(' '));
const KEYWORD_GENERIC=new Set('mri ray xray scan scans ultrasound sonogram imaging radiology radiograph'.split(' '));   // Must stay identical to KEYWORD_GENERIC in rag_service/workflow.py
export function sharesKeyword(question:string,f:{label?:string|null;quote?:string|null;topic?:string}):boolean{
  const text=((f.topic!=='document_text'?(f.label??''):'')+' '+(f.quote??'')).toLowerCase();
  const words=question.toLowerCase().split(/[^a-z0-9]+/).filter(w=>w.length>=3&&!KEYWORD_STOP.has(w));
  // A scan word alone ("ultrasound", "MRI") must not make a different scan match: "abdominal ultrasound" is not answered from a thyroid ultrasound.
  // When the question has a specific word (a body part, a drug), only specific words count; numbers (dates) never decide; only generic words: any word, as before.
  const specific=words.filter(w=>!KEYWORD_GENERIC.has(w)&&!/^\d+$/.test(w));
  return (specific.length?specific:words).some(w=>text.includes(w));
}

function fuzzyContains(haystack:string,needle:string):boolean{
  if(!needle)return false;
  if(haystack.includes(needle))return true;
  if(needle.length<5)return false;
  const words=haystack.split(/[^a-z0-9]+/).filter(w=>w.length>=4);
  for(const w of words){
    if(Math.abs(w.length-needle.length)>2)continue;
    if(w.slice(0,4)===needle.slice(0,4)){
      let diffs=0,i=0,j=0;
      while(i<w.length&&j<needle.length){
        if(w[i]===needle[j]){i++;j++;}
        else{diffs++;if(diffs>2)break;if(w.length>needle.length)i++;else if(needle.length>w.length)j++;else{i++;j++;}}
      }
      diffs+=(w.length-i)+(needle.length-j);
      if(diffs<=2)return true;
    }
  }
  return false;
}

/** Orders retrieved chunks by how many question words they contain (file name and chunk text), keeping the embedding order for ties.
 *  It only reorders rows the database already allowed: nothing is added or removed, so ownership and grants are unchanged. */
export function rerankRows<T extends {original_filename?:string|null;chunk_text?:string|null}>(rows:T[],question:string):T[]{
  const keywords=extractQueryKeywords(question);if(!keywords.length)return rows;
  const score=(r:T)=>{const text=((r.original_filename??'')+'\n'+(r.chunk_text??'')).toLowerCase();return Math.round(100*keywords.filter(w=>fuzzyContains(text,w)).length/keywords.length);};
  return rows.map((row,index)=>({row,index,score:score(row)})).sort((a,b)=>b.score-a.score||a.index-b.index).map(x=>x.row);
}
export function extractQueryKeywords(q:string):string[]{
  const raw=q.toLowerCase().split(/[^a-z0-9]+/).filter(Boolean);
  const out:string[]=[];
  for(const w of raw){
    if(ABBREV_MAP[w]){out.push(ABBREV_MAP[w]);continue;}
    if(w.length>=2&&!STOP_WORDS.has(w))out.push(w);
  }
  return [...new Set(out)];
}

// Words that carry no subject of their own in a "list everything" question. Must stay identical to LIST_FILLER in rag_service/workflow.py.
export const LIST_FILLER=new Set('what whats which who how show list give summarize summarise explain tell display see view get find me my mine our the a an and or of in on at by for to from with since until between during is are was were am be been do does did have has had can could would will please i you your lab labs medical health results result tests test reports report records record values value parameters parameter summary summaries overall details detail information info data all every full complete entire everything any there this that these those say says said mention mentions mentioned contain contains shows recent latest last previous earlier new old current today week month year years ago january february march april may june july august september october november december'.split(' '));
export const hasSubject=(q:string)=>q.toLowerCase().split(/[^a-z0-9]+/).some(w=>w.length>=2&&!LIST_FILLER.has(w)&&!/^\d+$/.test(w));
// Report headings and the labelled lines under them. Must match is_heading and is_section in rag_service/workflow.py.
export const isHeadingLine=(line:string)=>{const t=line.trim();return !t.includes(':')&&t.split(/\s+/).filter(Boolean).length>0&&t.split(/\s+/).filter(Boolean).length<=8&&/\b(report|summary)\b/i.test(t);};
export const isSectionLine=(line:string)=>/^(findings?|impression)\s*:/i.test(line.trim());
// Identical fail-closed policy to the Python workflow; no document text is used
// to choose authorization, tools or instructions.
const LAB_TOPICS:[string,RegExp][]=[['glucose',/\b(glucose|sugar|fbs|rbs)\b/i],['hemoglobin',/\b(hemoglobin|haemoglobin|hgb|hb)\b/i],['hematocrit',/\b(hematocrit|haematocrit|hct|pcv|packed\s+cell\s+volume)\b/i],['wbc',/\b(wbc|tlc|white\s+(?:blood\s+)?cells?|leukocytes?|leucocytes?)\b/i],['rbc',/\b(rbc|red\s+(?:blood\s+)?cells?|erythrocytes?)\b/i],['platelets',/\b(platelets?|thrombocytes?|plt)\b/i],['creatinine',/\b(creatinine|creat)\b/i],['sodium',/\b(sodium|na)\b/i],['potassium',/\b(potassium|k)\b/i],['chloride',/\b(chloride|cl)\b/i]];
export function recordTopic(q:string){
  if(/\b(diagnos\w*|prescrib\w*|treatment|medication|symptom\w*|system|prompt|secret|ignore|exfiltrat\w*)\b/i.test(q))return null;
  if(/\b(all|every|full|complete|entire)\b.*\b(results?|tests?|values?|reports?|records?|labs?|parameters?)\b/i.test(q))return 'all_measurements';
  // "What do my records say about X?" names its own subject, so it is a keyword question, not a request for everything. Must match Python topic().
  if(/\b(what|show|list|give|summarize|explain)\b.*\b(my\s+(?:lab\s+|medical\s+|health\s+)?(?:results?|tests?|reports?|records?|values?|summary))\b/i.test(q)&&!hasSubject(q))return 'all_measurements';
  // One named test gives that test. Two or more give "multi:" plus the sorted names, e.g. "glucose and platelets". Must match Python topic().
  const hits=LAB_TOPICS.filter(([,re])=>re.test(q)).map(([name])=>name).sort();
  if(hits.length>1)return 'multi:'+hits.join(',');
  if(hits.length)return hits[0];
  if(/\belectrolytes?\b/i.test(q))return 'electrolytes';
  if(/\b(cbc|fbc|complete\s+blood\s+count|blood\s+count)\b/i.test(q))return 'cbc';
  return 'keyword_match';
}
function matchesTopic(topic:string, f:any, q:string, docContext=''):boolean{
  const tid = f.term_ids[0];
  if(topic==='all_measurements')return true;
  if(topic.startsWith('multi:'))return topic.slice(6).split(',').includes(tid);
  if(topic==='electrolytes')return ['sodium','potassium','chloride'].includes(tid);
  if(topic==='cbc')return ['hemoglobin','hematocrit','wbc','rbc','platelets'].includes(tid);
  if(topic==='keyword_match'){
    const label = (f.measurement?.label?.text ?? '').toLowerCase();
    const keywords = extractQueryKeywords(q);
    if(!keywords.length)return true;
    if(keywords.some(w=>label.includes(w)||tid.includes(w)||fuzzyContains(label,w)))return true;
    if(docContext&&keywords.some(w=>fuzzyContains(docContext,w)))return true;
    return false;
  }
  return tid===topic;
}
// Mirrors rag_service.workflow.SYMPTOM; the Python reply must agree or the answer is refused.
export const symptomRelated=(q:string)=>/\b(symptom\w*|pain\w*|aches?|aching|fever\w*|cough\w*|nausea\w*|vomit\w*|dizz\w*|headache\w*|rash\w*|swell\w*|bleed\w*|breath\w*|fatigue\w*|hurt\w*)\b/i.test(q);
export function createRagService(db:RagDatabase,patient:string,client:RagClient,authorize:()=>Promise<void>,doctor?:DoctorRagScope){
 const repo=createRagRepository(db,patient,doctor,modelOf(client));
 return {
 async index(id:string,signal?:AbortSignal){
  await authorize();const s=await repo.snapshot(id),pages=await repo.pages(s);
  const output=await client.call('chunks',{text:s.extracted_text,pages},signal);
  if(output.chunker!==chunkerVersion||output.source_sha256!==digest(s.extracted_text)||!Array.isArray(output.chunks)||output.chunks.length<1||output.chunks.length>128)throw ragUnavailable();
  const source=Buffer.from(s.extracted_text);
  let pageStart=0;const bounds=pages?.map((p:any)=>{const bound={page:p.page,start:pageStart,end:pageStart+Buffer.byteLength(p.text)};pageStart=bound.end+2;return bound;});
  const chunks:Chunk[]=output.chunks.map((c:any,i:number)=>{
   if(c.order!==i||!Number.isSafeInteger(c.start_byte)||!Number.isSafeInteger(c.end_byte)||c.start_byte<0||c.end_byte<=c.start_byte||c.end_byte>source.length||typeof c.text!=='string'||source.subarray(c.start_byte,c.end_byte).toString()!==c.text||!(c.page===null||Number.isSafeInteger(c.page)&&c.page>0&&c.page<=s.source_metadata.source.pageCount))throw ragUnavailable();
   if(bounds?!bounds.some((p:any)=>p.page===c.page&&c.start_byte>=p.start&&c.end_byte<=p.end):c.page!==null)throw ragUnavailable();
   validateVector(c.embedding,modelOf(client).dimensions);return c;
  });
  await authorize();signal?.throwIfAborted();return {document_id:id,indexed_chunks:await repo.index(s,chunks,chunkerVersion),chunker:chunkerVersion,embedding_model:modelOf(client).key,mode:modeOf(client)};
 },
 async query(question:string,category?:string,signal?:AbortSignal){
  await authorize();
  for(const docId of await repo.unindexedDocumentIds(category)){try{await this.index(docId,signal);}catch{}}
  const embedded=await client.call('embedding',{question},signal),rows=rerankRows(await repo.retrieve(validateVector(embedded.embedding,modelOf(client).dimensions),category,questionDateRange(question)),question);
  const records:Record<string,any>[]=[],sources:Record<string,any>[]=[];const seen=new Set<string>();const topic=recordTopic(question);
  const keywords=extractQueryKeywords(question);
  if(rows.length<=20)for(const row of rows){
   if(sources.length>=28)break;
   const docContext=((row.original_filename??'')+'\n'+(row.extracted_text??row.chunk_text??'')).toLowerCase();
   let facts:any[]=[];try{facts=sourceCatalogue({...row,id:row.snapshot_id} as SummarySnapshot);}catch{}
   const approved:any[]=[];
   for(const f of facts){
    if(sources.length>=28)break;
    if(f.kind!=='measurement')continue;
    if(!topic||!matchesTopic(topic,f,question,docContext)||f.evidence.start_byte<row.start_byte||f.evidence.end_byte>row.end_byte)continue;
    if(topic==='keyword_match'&&!sharesKeyword(question,{label:f.measurement?.label?.text,quote:f.evidence.quote}))continue;
    const identity=row.document_id+':'+f.id;if(seen.has(identity))continue;seen.add(identity);
    const citation_id='C'+(sources.length+1),m=f.measurement!;
    approved.push({citation_id,topic:f.term_ids[0],label:m.label.text,value:m.value?.decimal??null,unit:m.unit?.text??null,reported_range:m.reported_range?.text??null,quote:f.evidence.quote,uncertain:f.certainty==='ambiguous',document_name:row.original_filename??null});
    sources.push({...row,citation_id,quote:f.evidence.quote,start_byte:f.evidence.start_byte,end_byte:f.evidence.end_byte});
   }
   // Free-text lines are only for general keyword questions (and 'all results', which the Python check accepts for any fact). A lab-topic question such as glucose or
   // electrolytes uses measurements only: Python accepts only those, so a free-text line here (a diet note, a date) made the two lists differ and the answer a 503.
   if((topic==='keyword_match'||topic==='all_measurements')&&!approved.length){
    const lines=(row.chunk_text??'').split('\n');
    let lineOffset=0;
    for(let li=0;li<lines.length;li++){
     const rawLine=lines[li]!;
     if(sources.length>=28)break;
     const line=rawLine.trim();
     const relStart=rawLine.search(/\S/);
     const byteStart=row.start_byte+Buffer.byteLength((row.chunk_text??'').slice(0,lineOffset+(relStart>=0?relStart:0)));
     lineOffset+=rawLine.length+1;
     if(!line)continue;
     const lowerLine=line.toLowerCase();
     const lineMatches=!keywords.length||keywords.some(w=>fuzzyContains(lowerLine,w)||fuzzyContains((row.original_filename??'').toLowerCase(),w));
     if(lineMatches&&sharesKeyword(question,{quote:line,topic:'document_text'})){
      const identity=row.document_id+':line:'+byteStart;if(seen.has(identity))continue;seen.add(identity);
      const citation_id='C'+(sources.length+1);
      const byteEnd=byteStart+Buffer.byteLength(line);
      approved.push({citation_id,topic:'document_text',label:'Record Line',value:line,unit:null,reported_range:null,quote:line,uncertain:false,document_name:row.original_filename??null});
      sources.push({...row,citation_id,quote:line,start_byte:byteStart,end_byte:byteEnd});
      // A matched report heading alone says nothing: also show the labelled Findings and Impression lines under it, from the same chunk, word for word.
      if(isHeadingLine(line)){
       let off=lineOffset;
       for(let lj=li+1;lj<lines.length&&sources.length<28;lj++){
        const next=lines[lj]!,nextText=next.trim(),nextStart=next.search(/\S/),nextByte=row.start_byte+Buffer.byteLength((row.chunk_text??'').slice(0,off+(nextStart>=0?nextStart:0)));
        off+=next.length+1;
        if(!nextText||isHeadingLine(nextText))break;
        if(!isSectionLine(nextText))continue;
        const sectionIdentity=row.document_id+':line:'+nextByte;if(seen.has(sectionIdentity))continue;seen.add(sectionIdentity);
        const sectionId='C'+(sources.length+1);
        approved.push({citation_id:sectionId,topic:'document_text',label:'Record Line',value:nextText,unit:null,reported_range:null,quote:nextText,uncertain:false,document_name:row.original_filename??null});
        sources.push({...row,citation_id:sectionId,quote:nextText,start_byte:nextByte,end_byte:nextByte+Buffer.byteLength(nextText)});
       }
      }
     }
    }
   }
   if(approved.length)records.push({text:row.chunk_text,document_id:row.document_id,document_name:row.original_filename??null,facts:approved});
  }
  await authorize();const context=canonicalSummaryJson(records),context_sha256=digest(context);
  const contextDocumentIds=[...new Set(records.map(record=>record.document_id))];
  const permittedDocumentIds=doctor?new Set(doctor.permittedDocumentIds):new Set(contextDocumentIds);
  if(contextDocumentIds.some(id=>!permittedDocumentIds.has(id)))throw ragUnavailable();
  const allowedDocumentIds=doctor?contextDocumentIds.filter(id=>permittedDocumentIds.has(id)):contextDocumentIds;
  const answer=await client.call('answers',{question,context_json:context,context_sha256,allowed_document_ids:allowedDocumentIds},signal);
  if(answer.context_sha256!==context_sha256||!provenanceMatches(client,answer.provenance))throw ragUnavailable();
  const symptom=symptomRelated(question);if((answer.safety_notice??null)!==(symptom?safetyNoticeId:null))throw ragUnavailable();
  const expected=sources.map(s=>s.citation_id),expectedSet=new Set(expected),answered=answer.status==='answered';
  if(typeof answer.status!=='string'||answered&&!(Array.isArray(answer.selected)&&answer.selected.every((x:unknown)=>typeof x==='string')))throw ragUnavailable();
  const selectedSet=new Set<string>(answered?answer.selected:[]);
  if(answered&&(!answer.selected.length||selectedSet.size!==answer.selected.length||answer.selected.some((id:string)=>!expectedSet.has(id))||canonicalSummaryJson(answer.selected)!==canonicalSummaryJson(expected)))throw ragUnavailable();
  if(!answered&&!['no_records','insufficient'].includes(answer.status))throw ragUnavailable();
  const activeSources=answered?sources.filter(s=>selectedSet.has(s.citation_id)):[];
  const facts=answered?records.flatMap(r=>r.facts).filter((f:any)=>selectedSet.has(f.citation_id)):[];
  const citations=answered?activeSources.map(s=>({id:s.citation_id,document_id:s.document_id,document_name:s.original_filename,document_date:s.document_date,upload_date:s.uploaded_at,page:s.page,chunk_reference:s.id,source_reference:s.extraction_id,start_byte:s.start_byte,end_byte:s.end_byte,quote:s.quote})):[];
  const text=answered?'The records report:\n'+facts.map(f=>f.topic==='document_text'?'• '+f.value+(f.document_name?' (Source: '+f.document_name+')':'')+' ['+f.citation_id+']':'• '+f.label+': '+(f.value??'unavailable')+(f.unit?' '+f.unit:'; unit unavailable')+(f.reported_range?' (Reference range: '+f.reported_range+')':'')+(f.document_name?' — '+f.document_name:'')+' ['+f.citation_id+']').join('\n')+'\nDifferent source values are preserved separately and have not been reconciled. This is not a diagnosis or treatment recommendation.':insufficient;
  const shown=symptom?text+'\n\n'+safetyNotice:text;
  const result={status:answered?'answered':'insufficient',answer:shown,...(symptom?{safety_notice:safetyNoticeId}:{}),citations,language:'en',mode:modeOf(client),uncertainty:{limited_catalogue:true,ambiguous:facts.some(f=>f.uncertain),missing_values:facts.some(f=>f.value===null)},provenance:{...answer.provenance,embedding_model:'synthetic-hash-32-v1',chunker:chunkerVersion}};
  await authorize();signal?.throwIfAborted();const id=randomUUID();await repo.save(id,question,result,activeSources);await authorize();
  const saved=await repo.get(id);if(!saved)throw ragUnavailable();return {id,...saved.structured_answer};
 },
 async get(id:string){await authorize();const result=await repo.get(id);await authorize();return result?{id,...result.structured_answer}:undefined;}
 };
}
