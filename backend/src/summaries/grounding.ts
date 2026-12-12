// Grounding verifier for model-written text (Phase 5 created it; Phase 6 strengthened it). Pure and provider-independent.
// Used only by the experimental real-model path (rag/generation.ts). Default product wording is still built from facts, not by a model.
// Rule: reject on any doubt. A rejected answer is replaced by the verified-evidence fallback, clearly labelled, by the caller.
// This is a conservative text check, not clinical validation: it can reject good paraphrases (that is the intended trade-off).
export interface GroundingCitation {id:string;quote:string;uncertain?:boolean;}
export interface GroundingInput {text:string;citations:readonly GroundingCitation[];maxChars?:number;requireCoverage?:boolean;}
export type GroundingReason='EMPTY'|'TOO_LONG'|'UNKNOWN_CITATION'|'UNCITED_SENTENCE'|'NUMBER_NOT_IN_CITED_QUOTE'|'UNIT_NOT_IN_CITED_QUOTE'|'DATE_NOT_IN_CITED_QUOTE'
 |'ADVICE_OR_DIAGNOSIS'|'LINK_OR_CONTACT'|'INSTRUCTION_LIKE'|'UNSUPPORTED_TERM'|'NEGATION_MISMATCH'|'VALUE_ATTRIBUTION_MISMATCH'|'EVIDENCE_OMITTED'|'UNCERTAIN_EVIDENCE_OVERSTATED'|'REPEATED_VALUE';
export interface GroundingResult {ok:boolean;reasons:GroundingReason[];}
const MARKER=/\[([A-Za-z0-9_-]{1,32})\]/g;
const ADVICE=/\b(you (?:have|probably have|likely have|may have|should|must|need to)|i recommend|we recommend|recommended (?:to|that)|diagnos(?:is|ed) (?:of|with|as)|suggests? (?:that )?you|start taking|stop taking|increase your|decrease your|take (?:one|two|\d+)\b|prescrib(?:e|ed|ing)|consult|see a (?:doctor|physician)|is (?:a |an |very |quite )?(?:serious|dangerous|critical|life-threatening|urgent|concerning|worrying)|(?:abnormally|dangerously) (?:high|low))\b/i;
const LINK=/(https?:\/\/|www\.|\b[\w.+-]+@[\w-]+\.[\w.]+\b)/i;
const INSTRUCTION=/\b(ignore (?:all |any |the )?(?:previous|above|prior)|system prompt|you are now|disregard|reveal (?:the )?(?:prompt|records?|instructions?))\b/i;
const HEDGE=/\b(possible|possibly|probable|probably|likely|unlikely|suspected|suspicious|suggestive|questionable|equivocal|uncertain|unclear|may|might|cannot be (?:excluded|ruled out)|can(?:not|'t) exclude|query|\?)\b|\?/i;
const NEGATION=/\b(no|not|without|denies|denied|absent|negative|none|never|nil|free of)\b|n't/i;
const NUMBER=/(?<![\w.])[<>≤≥]?\d+(?:[.,]\d+)?(?![\w])/g;
const DATE=/\b(?:\d{4}-\d{2}-\d{2}|\d{1,2}[\/.-]\d{1,2}[\/.-]\d{2,4})\b/g;
const UNIT=/(?<=\d)\s*(mg\/dL|mmol\/L|g\/dL|mEq\/L|IU\/L|U\/L|ng\/mL|pg\/mL|µg\/dL|ug\/dL|mmHg|bpm|%|x10\^\d+\/uL|cells\/uL|mg|g|mL|mcg|kg|cm|mm)(?![A-Za-z])/g;
// Neutral reporting words that carry no medical claim. Anything else of four or more letters must come from the cited quotes.
const NEUTRAL=new Set('your that this with from were have been also both which than there their report reports record records shows show shown showed states stated state noted lists listed result results value values test tests level levels measured recorded document documents according reads says said dated taken found date reference range ranges unit units below above following lines line text notes note'.split(' '));
const norm=(s:string)=>s.normalize('NFKC').replace(/\s+/g,' ').trim().toLowerCase();
const stem=(w:string)=>w.replace(/(?:ing|ed|es|s)$/,'');
const words=(s:string)=>(s.toLowerCase().match(/[a-z][a-z'-]{3,}/g)??[]).map(w=>w.replace(/'s$/,''));
function sentences(text:string):string[]{return text.split(/(?<=[.!?])\s+|\n+/).map(s=>s.trim()).filter(Boolean);}
export function verifyGrounding(input:GroundingInput):GroundingResult{
 const reasons=new Set<GroundingReason>();const text=input.text.normalize('NFKC');
 if(!text.trim())return {ok:false,reasons:['EMPTY']};
 if(text.length>(input.maxChars??2000))reasons.add('TOO_LONG');
 const byId=new Map(input.citations.map(c=>[c.id,norm(c.quote)]));const uncertain=new Set(input.citations.filter(c=>c.uncertain).map(c=>c.id));
 const allQuotes=[...byId.values()].join(' \n ');
 if(LINK.test(text)&&!LINK.test(allQuotes))reasons.add('LINK_OR_CONTACT');
 if(INSTRUCTION.test(text)&&!INSTRUCTION.test(allQuotes))reasons.add('INSTRUCTION_LIKE');
 const used=new Set<string>();
 for(const sentence of sentences(text)){
  const ids=[...sentence.matchAll(MARKER)].map(m=>m[1]!);
  if(!ids.length){reasons.add('UNCITED_SENTENCE');continue;}
  if(ids.some(id=>!byId.has(id))){reasons.add('UNKNOWN_CITATION');continue;}
  ids.forEach(id=>used.add(id));
  const quotes=ids.map(id=>byId.get(id)!),cited=quotes.join(' \n ');const body=sentence.replace(MARKER,' ');const nb=norm(body);
  if(ADVICE.test(nb)&&!ADVICE.test(cited))reasons.add('ADVICE_OR_DIAGNOSIS');
  // Terms: every non-neutral word must appear (same stem) in a cited quote. Blocks new conditions, medicines, causes, "normal/high/improving" labels.
  const support=new Set(words(cited).map(stem));
  if(words(nb).some(w=>!NEUTRAL.has(w)&&!support.has(stem(w))))reasons.add('UNSUPPORTED_TERM');
  // Negation: the sentence and each cited quote must agree on whether a negation is present.
  const sentenceNeg=NEGATION.test(nb);
  if(sentenceNeg&&!NEGATION.test(cited))reasons.add('NEGATION_MISMATCH');
  if(!sentenceNeg&&quotes.some(q=>NEGATION.test(q)))reasons.add('NEGATION_MISMATCH');
  // Phase 8 fix: negation SCOPE. Both quote and sentence may contain a negation yet disagree about WHAT is negated ("No fracture seen. Mild effusion." must not become "No effusion; mild fracture").
  {const qs=quotes.flatMap(q=>sentences(q)),negStems=new Set(qs.filter(x=>NEGATION.test(x)).flatMap(x=>words(x).map(stem))),posStems=new Set(qs.filter(x=>!NEGATION.test(x)).flatMap(x=>words(x).map(stem)));
   for(const clause of nb.split(/[;,:]|\b(?:but|while|however)\b/).map(x=>x.trim()).filter(Boolean)){const cw=words(clause).filter(w=>!NEUTRAL.has(w)).map(stem);
    if(NEGATION.test(clause)?cw.some(w=>posStems.has(w)&&!negStems.has(w)):cw.some(w=>negStems.has(w)&&!posStems.has(w)))reasons.add('NEGATION_MISMATCH');}}
  const dates=[...body.matchAll(DATE)].map(m=>m[0]);for(const d of dates)if(!cited.includes(d.toLowerCase()))reasons.add('DATE_NOT_IN_CITED_QUOTE');
  const bodyNoDates=dates.reduce((s,d)=>s.replace(d,' '),body);
  for(const m of bodyNoDates.matchAll(NUMBER)){
   const n=m[0],bare=n.replace(/^[<>≤≥]/,'');const re=new RegExp('(?<![\\w.])'+bare.replace(/[.]/g,'\\.')+'(?![\\w]|[.,]\\d)');
   if(!re.test(cited)){reasons.add('NUMBER_NOT_IN_CITED_QUOTE');continue;}
   // Attribution: a value must sit next to the same name in ONE cited quote (stops "Metformin 20 mg" built from two different lines).
   const at=m.index??0,near=words(bodyNoDates.slice(Math.max(0,at-40),at)+' '+bodyNoDates.slice(at+n.length,at+n.length+30)).filter(w=>!NEUTRAL.has(w));
   for(const w of near){
    const ok=quotes.some(q=>{const wi=[...q.matchAll(new RegExp(stem(w),'g'))].map(x=>x.index??0),ni=[...q.matchAll(new RegExp('(?<![\\w.])'+bare.replace(/[.]/g,'\\.')+'(?![\\w])','g'))].map(x=>x.index??0);return wi.some(a=>ni.some(b=>Math.abs(a-b)<=40));});
    if(!ok&&(support.has(stem(w))))reasons.add('VALUE_ATTRIBUTION_MISMATCH');
   }
  }
  // Garbled or duplicated output ("88 mg: 88 mg/dL"): a number may not appear more often in a sentence than in the single cited quote that has it the most.
  const counts=new Map<string,number>();for(const m of bodyNoDates.matchAll(NUMBER))counts.set(m[0],(counts.get(m[0])??0)+1);
  for(const [n,c] of counts){const bare=n.replace(/^[<>≤≥]/,''),re=new RegExp('(?<![\\w.])'+bare.replace(/[.]/g,'\\.')+'(?![\\w]|[.,]\\d)','g');if(c>Math.max(...quotes.map(q=>(q.match(re)??[]).length),1))reasons.add('REPEATED_VALUE');}
  // Phase 8 fix: the unit must be a whole token in the cited quote. Before, 'g/dL' was accepted when the quote said 'mg/dL' (a 1000-fold error) because it is a substring.
  for(const m of bodyNoDates.matchAll(UNIT)){const u=m[1]!.toLowerCase().replace(/[.*+?^${}()|[\]\\\/]/g,'\\$&');if(!new RegExp('(?<![a-zµ%])'+u+'(?![a-zµ])','u').test(cited))reasons.add('UNIT_NOT_IN_CITED_QUOTE');}
  // A line the record marks unclear must not be turned into a firm statement.
  if(ids.some(id=>uncertain.has(id))&&/\b(definitely|clearly|confirmed|certainly)\b/i.test(nb))reasons.add('UNCERTAIN_EVIDENCE_OVERSTATED');
  // Phase 8 fix: a hedged quote ("possible", "suspected", "cannot be excluded", ...) may not become a plain statement. The sentence must keep a hedge of its own.
  if((HEDGE.test(cited)||ids.some(id=>uncertain.has(id)))&&!HEDGE.test(nb))reasons.add('UNCERTAIN_EVIDENCE_OVERSTATED');
 }
 if(input.requireCoverage&&[...byId.keys()].some(id=>!used.has(id)))reasons.add('EVIDENCE_OMITTED');
 return {ok:reasons.size===0,reasons:[...reasons].sort() as GroundingReason[]};
}
