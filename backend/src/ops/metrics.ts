// Phase 8: one privacy-preserving log line with queue depths and ages (migration 0034). Counts and seconds only; never ids, names or text.
export interface MetricsDb {query(sql:string):Promise<{rows:Record<string,unknown>[]}>;}
export async function collectQueueMetrics(db:MetricsDb):Promise<Record<string,unknown>|null>{
 try{return (await db.query('SELECT public.ops_queue_metrics() AS m')).rows[0]?.m as Record<string,unknown>??null;}catch{return null;}   // null when migration 0034 is absent or the database is down
}
/** Alert conditions the log line makes visible. Thresholds here are engineering defaults, not clinical rules. */
export function metricsAlerts(m:Record<string,unknown>|null,limits={documentSeconds:900,summarySeconds:1800,overdueIndex:10}):string[]{
 if(!m)return ['metrics_unavailable'];const out:string[]=[];const num=(v:unknown)=>typeof v==='number'?v:0,obj=(v:unknown)=>(v&&typeof v==='object'?v:{}) as Record<string,number>;
 if(num(m.documents_processing_oldest_seconds)>limits.documentSeconds)out.push('documents_stuck_processing');
 if(num(m.summary_jobs_waiting_oldest_seconds)>limits.summarySeconds)out.push('summary_jobs_waiting_too_long');
 if(num(m.index_overdue)>limits.overdueIndex)out.push('indexing_overdue');
 if(num(obj(m.index_status).failed)>0)out.push('indexing_failed_documents');
 if(num(obj(m.summary_jobs).failed)>0)out.push('summary_jobs_failed');
 if(num(obj(m.guardian_jobs).permanent_failed)>0||num(obj(m.digest_deliveries).permanent_failed)>0)out.push('guardian_delivery_failed');
 if(num(obj(m.security_email).permanent_failed)>0)out.push('security_email_failed');
 return out;
}
