// Pure metric helpers for the Gemini RAG quality evaluation. No network, no database: unit-tested in gemini-eval-metrics.test.ts.

/** 1-based rank of the first document in `gold`, or 0 when none of the ranked documents is gold. Repeats are ignored. */
export function goldRank(ranking:string[],gold:string[]):number{
 const seen:string[]=[];for(const id of ranking)if(!seen.includes(id))seen.push(id);
 const i=seen.findIndex(id=>gold.includes(id));return i<0?0:i+1;
}
export const hitAt=(rank:number,k:number)=>rank>=1&&rank<=k;
export const reciprocal=(rank:number)=>rank>=1?1/rank:0;
export const mean=(xs:number[])=>xs.length?xs.reduce((a,b)=>a+b,0)/xs.length:0;
/** Nearest-rank percentile (p in 0..100). */
export function percentile(xs:number[],p:number):number{
 if(!xs.length)return 0;const s=[...xs].sort((a,b)=>a-b);return s[Math.min(s.length-1,Math.max(0,Math.ceil(p/100*s.length)-1))]!;
}
export const ratio=(n:number,d:number)=>({n,d,rate:d?n/d:null});

/** Numbers (with an optional decimal part) in the shown answer lines, after removing citation markers like [C1] and the trailing note. */
export function numbersIn(answer:string):string[]{
 const body=answer.split('\n').filter(l=>l.startsWith('•')).join('\n').replace(/\[C\d+\]/g,'');
 return body.match(/\d+(?:\.\d+)?/g)??[];
}
/** Numbers in the answer that appear in none of the cited quotes: a number the evidence does not support. */
export function unsupportedNumbers(answer:string,quotes:string[]):string[]{
 const evidence=quotes.join('\n');return numbersIn(answer).filter(n=>!new RegExp('(^|[^0-9.])'+n.replace('.','\\.')+'($|[^0-9])').test(evidence));
}
/** Which of the other patients' markers (document ids, distinctive names) appear in a response? */
export const leaks=(responseText:string,foreignMarkers:string[])=>foreignMarkers.filter(m=>responseText.toLowerCase().includes(m.toLowerCase()));
export const containsAll=(text:string,terms:string[])=>terms.every(t=>text.toLowerCase().includes(t.toLowerCase()));
export const containsAny=(text:string,terms:string[])=>terms.filter(t=>text.toLowerCase().includes(t.toLowerCase()));
/** Rough size only: about four characters per token. It is NOT a measured token count. */
export const approxTokens=(chars:number)=>Math.ceil(chars/4);
