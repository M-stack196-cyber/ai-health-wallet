// Grounding verifier for model-written text (Phase 5 / Tasks 5 and 6). Pure and provider-independent.
// NOT wired into any patient-facing path yet: today the answer wording is built from facts and no model writes text.
// It exists so that, if a real model is ever approved (CFG-01), its output is only shown when every claim is provably tied to quoted source text.
// Rule: reject on any doubt. A rejected answer is replaced by the fixed "insufficient evidence" wording by the caller.
export interface GroundingCitation {id:string;quote:string;}
export interface GroundingInput {text:string;citations:readonly GroundingCitation[];maxChars?:number;}
export type GroundingReason='EMPTY'|'TOO_LONG'|'UNKNOWN_CITATION'|'UNCITED_SENTENCE'|'NUMBER_NOT_IN_CITED_QUOTE'|'UNIT_NOT_IN_CITED_QUOTE'|'DATE_NOT_IN_CITED_QUOTE'|'ADVICE_OR_DIAGNOSIS'|'LINK_OR_CONTACT'|'INSTRUCTION_LIKE';
export interface GroundingResult {ok:boolean;reasons:GroundingReason[];}
const MARKER=/\[([A-Za-z0-9_-]{1,32})\]/g;
// Wording a model must not add on its own. If the same words occur inside a cited quote, they are the record's words, not ours.
const ADVICE=/\b(you (?:have|probably have|likely have|may have|should|must|need to)|i recommend|we recommend|recommended (?:to|that)|diagnos(?:is|ed) (?:of|with|as)|suggests? (?:that )?you|start taking|stop taking|increase your|decrease your|take (?:one|two|\d+)\b|prescrib(?:e|ed|ing)|consult|see a (?:doctor|physician)|is (?:a |an |very |quite )?(?:serious|dangerous|critical|life-threatening|urgent|concerning|worrying)|(?:abnormally|dangerously) (?:high|low))\b/i;
const LINK=/(https?:\/\/|www\.|\b[\w.+-]+@[\w-]+\.[\w.]+\b)/i;
const INSTRUCTION=/\b(ignore (?:all |any |the )?(?:previous|above|prior)|system prompt|you are now|disregard|reveal (?:the )?(?:prompt|records?|instructions?))\b/i;
const NUMBER=/(?<![\w.])[<>≤≥]?\d+(?:[.,]\d+)?(?![\w])/g;
const DATE=/\b(?:\d{4}-\d{2}-\d{2}|\d{1,2}[\/.-]\d{1,2}[\/.-]\d{2,4})\b/g;
const UNIT=/(?<=\d)\s*(mg\/dL|mmol\/L|g\/dL|mEq\/L|IU\/L|U\/L|ng\/mL|pg\/mL|µg\/dL|ug\/dL|mmHg|bpm|%|x10\^\d+\/uL|cells\/uL|mg|g|mL|mcg|kg|cm|mm)(?![A-Za-z])/g;
const norm=(s:string)=>s.normalize('NFKC').replace(/\s+/g,' ').trim().toLowerCase();
function sentences(text:string):string[]{return text.split(/(?<=[.!?])\s+|\n+/).map(s=>s.trim()).filter(Boolean);}
export function verifyGrounding(input:GroundingInput):GroundingResult{
 const reasons=new Set<GroundingReason>();const text=input.text.normalize('NFKC');
 if(!text.trim())return {ok:false,reasons:['EMPTY']};
 if(text.length>(input.maxChars??2000))reasons.add('TOO_LONG');
 const byId=new Map(input.citations.map(c=>[c.id,norm(c.quote)]));const allQuotes=[...byId.values()].join(' \n ');
 if(LINK.test(text)&&!LINK.test(allQuotes))reasons.add('LINK_OR_CONTACT');
 if(INSTRUCTION.test(text)&&!INSTRUCTION.test(allQuotes))reasons.add('INSTRUCTION_LIKE');
 for(const sentence of sentences(text)){
  const ids=[...sentence.matchAll(MARKER)].map(m=>m[1]!);
  if(!ids.length){reasons.add('UNCITED_SENTENCE');continue;}
  if(ids.some(id=>!byId.has(id))){reasons.add('UNKNOWN_CITATION');continue;}
  const cited=ids.map(id=>byId.get(id)!).join(' \n ');const body=sentence.replace(MARKER,' ');
  const nb=norm(body);
  if(ADVICE.test(nb)&&!ADVICE.test(cited))reasons.add('ADVICE_OR_DIAGNOSIS');
  const dates=[...body.matchAll(DATE)].map(m=>m[0]);for(const d of dates)if(!cited.includes(d.toLowerCase()))reasons.add('DATE_NOT_IN_CITED_QUOTE');
  const bodyNoDates=dates.reduce((s,d)=>s.replace(d,' '),body);
  for(const n of bodyNoDates.match(NUMBER)??[]){
   const bare=n.replace(/^[<>≤≥]/,'');const re=new RegExp('(?<![\\w.])'+bare.replace(/[.]/g,'\\.')+'(?![\\w]|[.,]\\d)');
   if(!re.test(cited))reasons.add('NUMBER_NOT_IN_CITED_QUOTE');
  }
  for(const m of bodyNoDates.matchAll(UNIT)){if(!cited.includes(m[1]!.toLowerCase()))reasons.add('UNIT_NOT_IN_CITED_QUOTE');}
 }
 return {ok:reasons.size===0,reasons:[...reasons].sort() as GroundingReason[]};
}
