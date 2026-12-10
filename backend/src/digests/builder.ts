import {sourceCatalogue,catalogueVersion,UNSAFE_NARRATIVE} from '../summaries/catalogue.js';
import type {SummarySnapshot} from '../summaries/jobs.js';
import {compareWithPrintedRange,type RangeOutcome,type UnableReason} from './lab-range.js';

/**
 * Turns one processed document into source-grounded digest items. Only exact quotes and the printed reference range are used.
 * No diagnosis, severity, treatment or new instruction is produced here, and no AI provider is called.
 */
export const digestCatalogueVersion=catalogueVersion;
export type DigestItem=
 |{kind:'report_text';data:{section:'finding'|'diagnosis';quote:string;start_byte:number;end_byte:number;page:number|null}}
 |{kind:'lab_value';data:{label:string;value:string|null;unit:string|null;range_text:string|null;comparison:RangeOutcome;reason:UnableReason|null;quote:string;start_byte:number;end_byte:number;page:number|null}};
export interface BuiltDocument {outcome:'included'|'unsupported';items:DigestItem[];}
export interface PageLookup {(startByte:number):number|null;}

const norm=(s:string)=>s.toLowerCase().replace(/\s+/g,' ').trim();
/** Page numbers come from the stored retrieval chunks when they exist. A chunk that does not cover the line gives no page. */
export function pageLookupFromChunks(chunks:{page:number|null;start_byte:number|null;end_byte:number|null}[]):PageLookup{
 return start=>chunks.find(c=>c.page!==null&&c.start_byte!==null&&c.end_byte!==null&&start>=c.start_byte&&start<c.end_byte)?.page??null;
}
/** Comparison is allowed only when every page was read as digital PDF text. Scanned or OCR pages stay "unable to verify". */
export function sourceVerified(metadata:any):boolean{
 const pages=metadata?.source?.pages;
 return Array.isArray(pages)&&pages.length>0&&pages.every((p:any)=>p?.method==='pdf_text');
}

export function buildDocumentItems(input:{id:string;text:string;metadata:any;page:PageLookup}):BuiltDocument{
 let facts;
 try{facts=sourceCatalogue({id:input.id,extracted_text:input.text} as unknown as SummarySnapshot);}
 catch{return {outcome:'unsupported',items:[]};}
 const verified=sourceVerified(input.metadata);
 const items:DigestItem[]=[];
 // The same test appearing twice with different values or ranges is a conflict: neither row is compared.
 const seen=new Map<string,Set<string>>();
 for(const f of facts)if(f.kind==='measurement'&&f.measurement)
  (seen.get(norm(f.measurement.label.text))??seen.set(norm(f.measurement.label.text),new Set()).get(norm(f.measurement.label.text))!)
   .add((f.measurement.value?.decimal??'?')+'|'+(f.measurement.reported_range?.text??''));
 for(const f of facts){
  if(items.length>=64)break;
  const quote=f.evidence.quote.slice(0,300);
  if(f.kind==='reported_finding'||f.kind==='reported_diagnosis'){
   items.push({kind:'report_text',data:{section:f.kind==='reported_diagnosis'?'diagnosis':'finding',quote,start_byte:f.evidence.start_byte,end_byte:f.evidence.end_byte,page:input.page(f.evidence.start_byte)}});
   continue;
  }
  const m=f.measurement;if(f.kind!=='measurement'||!m)continue;
  const label=m.label.text.trim().slice(0,80);
  if(UNSAFE_NARRATIVE.test(label))continue;   // a hostile label is dropped, never shown as a finding
  const conflicting=(seen.get(norm(m.label.text))?.size??0)>1;
  const result=conflicting?{outcome:'unable' as const,reason:'conflicting_values' as const}
   :compareWithPrintedRange({value:m.value?.decimal??null,ambiguous:f.certainty==='ambiguous',unit:m.unit?.text??null,rangeText:m.reported_range?.text??null,sourceVerified:verified});
  items.push({kind:'lab_value',data:{label,value:m.value?.decimal??null,unit:m.unit?.text??null,range_text:m.reported_range?.text??null,comparison:result.outcome,reason:result.reason,
   quote,start_byte:f.evidence.start_byte,end_byte:f.evidence.end_byte,page:input.page(f.evidence.start_byte)}});
 }
 return {outcome:items.length?'included':'unsupported',items};
}
