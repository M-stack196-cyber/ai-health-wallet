// Disposable Unix-socket-only PostgreSQL. Never reads application .env or existing DBs.
import {mkdtemp,mkdir,chmod,writeFile,copyFile,realpath} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {spawnSync,spawn} from 'node:child_process';
import {createWriteStream} from 'node:fs';
import {fileURLToPath} from 'node:url';
const args=process.argv.slice(2);
const phase8=args[1]==='--phase8',phase9=args[1]==='--phase9',r2=args[1]==='--r2',r4=args[1]==='--r4',r5=args[1]==='--r5',r7=args[1]==='--r7',r9=args[1]==='--r9',c9=args[1]==='--c9',c5=args[1]==='--c5'||args[1]==='--c5g'||args[1]==='--c5e'||args[1]==='--c5r'||args[1]==='--c6e',c6e=args[1]==='--c6e',c5r=args[1]==='--c5r',c5g=args[1]==='--c5g'||args[1]==='--c5e',c5e=args[1]==='--c5e';
const phase2=args[1]==='--phase2',m03=args[1]==='--m03-only',phase3=args[1]==='--phase3',phase4=args[1]==='--phase4',phase5=args[1]==='--phase5',phase6=args[1]==='--phase6',phase7=args[1]==='--phase7',core7=args[1]==='--core7'||args[1]==='--prod8',prod8=args[1]==='--prod8';
if(args[0]!=='--execute-isolated'||(args.length!==1&&!((phase2||m03||phase3||phase4||phase5||phase6||phase7||core7||phase8||phase9||r2||r4||r5||r7||r9||c9||c5)&&args.length===2)&&!(args.length===3&&args[1]==='--development-schema')))throw Error('Explicit --execute-isolated required.');
const dir=await mkdtemp(join(tmpdir(),'hw-phase1-pg-'));await chmod(dir,0o700);
const root=fileURLToPath(new URL('../../',import.meta.url)),bin=(phase5||phase6||phase7||core7||phase8||r2||r4||r5||r7||r9||c9||c5||process.env.IDENTITY_TEST_PGVECTOR_PREFIX==='/tmp/hw-phase5-pg')?'/tmp/hw-phase5-pg/usr/lib/postgresql/16/bin/':'/usr/lib/postgresql/16/bin/';
if((phase5||phase6||phase7||core7||phase8||r2||r4||r5||r7||r9||c9||c5||process.env.IDENTITY_TEST_PGVECTOR_PREFIX==='/tmp/hw-phase5-pg')&&await (await import('node:fs/promises')).readFile('/tmp/hw-phase5-pg/phase5-owned','utf8')!=='phase5-owned-disposable-postgres\n')throw Error('Owned Phase 5 PostgreSQL prefix required.');
const env={PATH:process.env.PATH,LANG:'C.UTF-8',IDENTITY_TEST_SOCKET:dir};
if(c6e){env.C6_REAL_EVAL='1';for(const k of ['C6_MODEL','C6_LABEL','C6_EMBEDDING','C6_LIMIT','C6_SKIP_QA'])if(process.env[k])env[k]=process.env[k];}
if(c5g)env.GEMINI_E2E_REAL='1';if(c5e)env.GEMINI_EVAL='1';if(c5r&&process.env.RETRIEVAL_EVAL_LABEL)env.RETRIEVAL_EVAL_LABEL=process.env.RETRIEVAL_EVAL_LABEL;if(c5r&&process.env.RETRIEVAL_EVAL_EMBEDDING)env.RETRIEVAL_EVAL_EMBEDDING=process.env.RETRIEVAL_EVAL_EMBEDDING;if(c5r&&process.env.RETRIEVAL_EVAL_DATASET)env.RETRIEVAL_EVAL_DATASET=process.env.RETRIEVAL_EVAL_DATASET;for(const k of ['RETRIEVAL_EVAL_DEBUG','RETRIEVAL_EVAL_PATIENTS'])if(c5r&&process.env[k])env[k]=process.env[k];   // c5r: deterministic retrieval evaluation, no Gemini, no key   // only this mode may call real Gemini (synthetic data); the test reads the key itself from ai-service/.env
if(core7&&process.env.C7_EMBEDDING)env.C7_EMBEDDING=process.env.C7_EMBEDDING;
if(phase3||phase4||phase5||phase6||core7||r9||c5){env.XDG_CACHE_HOME=join(dir,'font-cache');await mkdir(env.XDG_CACHE_HOME,{mode:0o700});if(!process.env.PHASE3_PYTHON?.startsWith('/'))throw Error('Explicit absolute PHASE3_PYTHON interpreter required.');env.PHASE3_PYTHON=process.env.PHASE3_PYTHON;}
if(args[2]){const schema=await realpath(args[2]);if(!schema.startsWith(root+'.private-evidence/prd-v2-phase1b-development-'))throw Error('Only the owned development schema checkpoint is allowed.');await copyFile(schema,join(dir,'development-schema.dump'));await chmod(join(dir,'development-schema.dump'),0o600);env.IDENTITY_TEST_SCHEMA_FILE=join(dir,'development-schema.dump');const parent=schema.slice(0,schema.lastIndexOf('/'));for(const name of ['before.dump','checkpoint.json']){await copyFile(join(parent,name),join(dir,'development-'+name));await chmod(join(dir,'development-'+name),0o600);}}
let started=false;
function command(exe,args){const r=spawnSync(exe,args,{cwd:join(root,'backend'),env,encoding:'utf8',timeout:r7?3600000:phase3||phase4||phase5||phase6||phase7||core7||c5?(c5r||c6e||prod8?3500000:c5e?1700000:300000):phase8||r9?600000:180000,maxBuffer:4*1024*1024});return r;}
try{
 const init=command(bin+'initdb',['-D',join(dir,'data'),'--auth=trust','--no-locale','--encoding=UTF8']);
 await writeFile(join(dir,'init.log'),(init.stdout??'')+(init.stderr??''),{mode:0o600});if(init.status!==0)throw Error('Disposable initdb failed.');
 await writeFile(join(dir,'phase1-owned'),'identity-security-v1\n',{mode:0o600});
 const start=command(bin+'pg_ctl',['-D',join(dir,'data'),'-l',join(dir,'postgres.log'),'-o',"-c listen_addresses='' -k "+dir+" -p 55481 -c unix_socket_permissions=0700 -c log_statement=none -c log_min_error_statement=panic",'-w','start']);
 if(start.status!==0)throw Error('Disposable PostgreSQL start failed.');started=true;
 const testArgs=['--import','tsx','--test','--test-concurrency=1',...(c6e?['src/phase6/real-model-eval.test.ts']:c5r?['src/rag/retrieval-eval.test.ts']:c5g?['src/rag/gemini-e2e.test.ts']:c5?['src/rag/embedding-model.test.ts']:c9?['src/digests/digests.test.ts']:r9?['src/r9/r9.test.ts']:r7?['src/r7/r7.test.ts']:r5?['src/r5/r5.test.ts']:r4?['src/r4/r4.test.ts']:r2?['src/deletion/deletion.test.ts']:phase9?['src/phase9/phase9.test.ts']:phase8?['../frontend/tests/backend.contract.ts']:phase7?['src/phase7/phase7.test.ts']:prod8?['src/prod8/prod8.test.ts']:core7?['src/core7/core7.test.ts']:phase6?['src/phase6/phase6.test.ts']:phase5?['src/phase5/phase5.test.ts']:phase4?['src/phase4/phase4.test.ts','src/phase4/catalogue.test.ts','src/summary-checks/contracts.check.ts','src/summary-checks/executor.unit.ts']:phase3?['src/phase3/phase3.test.ts','src/documents/storage.test.ts']:m03?['src/documents/closure.test.ts','src/documents/storage.test.ts']:phase2?['src/guardians/phase2.test.ts','src/documents/storage.test.ts']:['src/auth/identity-security.test.ts'])];
 const sink=createWriteStream(join(dir,'focused.tap'),{mode:0o600});
 const child=spawn(process.execPath,testArgs,{cwd:join(root,'backend'),env,stdio:['ignore','pipe','pipe']});
 child.stdout.on('data',b=>{sink.write(b);process.stdout.write(b);});child.stderr.on('data',b=>{sink.write(b);process.stderr.write(b);});
 const timer=setTimeout(()=>child.kill('SIGTERM'),r7?3600000:phase3||phase4||phase5||phase6||phase7||core7||c5?(c5r||c6e||prod8?3500000:c5e?1700000:300000):phase8||r9?600000:180000);
 const status=await new Promise((resolve,reject)=>{child.once('error',reject);child.once('close',resolve);});clearTimeout(timer);await new Promise(r=>sink.end(r));
 const run={status};
 if(run.status!==0)process.exitCode=1;
}catch(e){console.error(e.message);process.exitCode=1;}
finally{
 if(started){const stop=command(bin+'pg_ctl',['-D',join(dir,'data'),'-m','fast','-w','stop']);if(stop.status!==0)process.exitCode=1;}
 console.log(JSON.stringify({evidenceDirectory:dir,disposablePostgresStopped:started,network:'unix-socket-only',developmentDatabaseAccessed:false}));
}
