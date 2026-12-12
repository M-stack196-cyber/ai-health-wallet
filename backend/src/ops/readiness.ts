import {readdir} from 'node:fs/promises';
// Phase 8 (operational observability). Readiness answers one question for a load balancer: can this API serve requests right now?
// Nothing here reveals versions, hostnames, counts of patients or error text. The AI service is reported but never takes the API out of rotation.
export interface ReadinessDb {query(sql:string):Promise<{rows:Record<string,unknown>[]}>;}
export interface ReadinessResult {ready:boolean;database:'connected'|'unavailable';schema:'current'|'behind'|'unknown';ai:'ready'|'warming'|'unavailable'|'not_configured';}
const migrationsDir=new URL('../../migrations/',import.meta.url);
export async function shippedMigrationCount(dir:URL=migrationsDir):Promise<number|null>{try{return (await readdir(dir)).filter(f=>/^[0-9]{4}_.+\.sql$/.test(f)).length;}catch{return null;}}
export async function checkReadiness(db:ReadinessDb,env:NodeJS.ProcessEnv=process.env,fetcher:typeof fetch=fetch,shipped:()=>Promise<number|null>=shippedMigrationCount):Promise<ReadinessResult>{
 let database:ReadinessResult['database']='unavailable',schema:ReadinessResult['schema']='unknown';
 try{
  await db.query('SELECT 1');database='connected';
  // the application role cannot read the ledger table; the reviewed admin function (migration 0019) returns it
  const h=(await db.query("SELECT (public.admin_migration_history()->>'present')::boolean AS present, jsonb_array_length(public.admin_migration_history()->'rows')::int AS n")).rows[0],files=await shipped();
  schema=!h?.present||files===null?'unknown':Number(h.n)>=files?'current':'behind';
 }catch{/* driver detail stays private */}
 let ai:ReadinessResult['ai']='not_configured';
 if(env.RAG_SERVICE_URL){
  try{const origin=new URL(env.RAG_SERVICE_URL).origin,r=await fetcher(origin+'/health',{headers:{authorization:'Bearer '+(env.RAG_SERVICE_TOKEN??'')},signal:AbortSignal.timeout(1500),redirect:'error'});if(!r.ok)ai='unavailable';else{const b=await r.json().catch(()=>({})) as {warm?:string};ai=b.warm==='pending'?'warming':b.warm==='failed'?'unavailable':'ready';}/* 'warming' = the model is still loading (Python service /health, Phase 8) */}catch{ai='unavailable';}
 }
 return {ready:database==='connected'&&schema!=='behind',database,schema,ai};
}
