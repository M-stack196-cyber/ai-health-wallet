/**
 * Factual comparison of one laboratory value with the reference range printed on the SAME report row. Nothing here is a clinical threshold:
 * no range is ever supplied by this program, and a value that cannot be compared safely is reported as "unable", never guessed.
 */
export type RangeOutcome='below'|'within'|'above'|'unable';
export type UnableReason='missing_unit'|'missing_reference_range'|'ambiguous_value'|'range_not_recognised'|'range_invalid'|'ocr_not_verified'|'conflicting_values'|'not_numeric';
export interface RangeResult {outcome:RangeOutcome;reason:UnableReason|null;low:number|null;high:number|null;}
type Parsed={low:number|null;high:number|null;lowInclusive:boolean;highInclusive:boolean};
const NUMBER='(\\d+(?:\\.\\d+)?)';
const INTERVAL=new RegExp('^'+NUMBER+'\\s*[-–]\\s*'+NUMBER+'$');
const BOUND=new RegExp('^([<>≤≥]=?)\\s*'+NUMBER+'$');

/** Understands "4.0-6.0", "4.0 – 6.0", "<5.7", "<=5.7", "≤5.7", ">10", ">=10", "≥10". Anything else (a bare number, text) is not understood. */
export function parseReferenceRange(text:string):Parsed|null{
 const t=text.trim().replace(/\s+/g,' ');
 const interval=INTERVAL.exec(t);
 if(interval){const low=Number(interval[1]),high=Number(interval[2]);return Number.isFinite(low)&&Number.isFinite(high)?{low,high,lowInclusive:true,highInclusive:true}:null;}
 const bound=BOUND.exec(t);
 if(!bound)return null;
 const number=Number(bound[2]);if(!Number.isFinite(number))return null;
 const op=bound[1],inclusive=op.length===2||op==='≤'||op==='≥';
 return op[0]==='<'||op==='≤'?{low:null,high:number,lowInclusive:false,highInclusive:inclusive}:{low:number,high:null,lowInclusive:inclusive,highInclusive:false};
}
const unable=(reason:UnableReason):RangeResult=>({outcome:'unable',reason,low:null,high:null});

export interface RangeInput {value:string|null;ambiguous:boolean;unit:string|null;rangeText:string|null;sourceVerified:boolean;}
/** Order matters: the cheapest, most basic problem is reported first. A value equal to a limit counts as within the range. */
export function compareWithPrintedRange(input:RangeInput):RangeResult{
 if(!input.sourceVerified)return unable('ocr_not_verified');
 if(input.ambiguous||input.value===null)return unable('ambiguous_value');
 const value=Number(input.value);if(!Number.isFinite(value))return unable('not_numeric');
 if(!input.unit)return unable('missing_unit');
 if(!input.rangeText)return unable('missing_reference_range');
 const range=parseReferenceRange(input.rangeText);if(!range)return unable('range_not_recognised');
 if(range.low!==null&&range.high!==null&&range.low>range.high)return unable('range_invalid');
 const belowLow=range.low!==null&&(range.lowInclusive?value<range.low:value<=range.low);
 const aboveHigh=range.high!==null&&(range.highInclusive?value>range.high:value>=range.high);
 return {outcome:belowLow?'below':aboveHigh?'above':'within',reason:null,low:range.low,high:range.high};
}
