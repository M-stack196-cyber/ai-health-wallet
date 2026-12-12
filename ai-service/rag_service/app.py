"""Private bounded factory; accepts only Node-scoped data, not patient credentials."""
import asyncio
import contextlib
import hashlib
import hmac
import json
import re
from uuid import UUID
from fastapi import FastAPI,Request
from starlette.responses import JSONResponse
from .components import chunks,split_chunks,with_embeddings,SyntheticEmbeddings,MODEL
from .workflow import answer

def is_uuid(value):
    if not isinstance(value,str):return False
    try:return str(UUID(value))==value
    except ValueError:return False

def create_app(token,embedder=None,timeout_s=5,answer_provider=None,generator=None,queue_depth=0,queue_wait_s=30,warmup=False):
    if not isinstance(token,str) or not re.fullmatch('[a-f0-9]{64}',token):raise ValueError('INVALID_RAG_CONFIGURATION')
    # embedder=None keeps the default synthetic 32-dimension embedding. A real embedder is an explicit opt-in (C5).
    model=embedder.model if embedder else MODEL
    # Phase 8: one request runs at a time (a local model is not safe to share). queue_depth=0 keeps the earlier behaviour: a second request is refused at once with 503 BUSY.
    # With queue_depth>0 up to that many requests WAIT (at most queue_wait_s seconds) instead of being refused; more than that, or a longer wait, is still 503 BUSY.
    if type(queue_depth) is not int or not 0<=queue_depth<=16 or type(queue_wait_s) not in (int,float) or not 1<=queue_wait_s<=300:raise ValueError('INVALID_RAG_CONFIGURATION')
    gate=asyncio.Lock();waiting=0
    warm={'state':'ready' if not warmup else 'pending'}
    async def warm_up():
        # One tiny real call so the first patient request does not pay the model load. Failure is reported in /health and never stops the service.
        async with gate:
            try:
                async with asyncio.timeout(timeout_s):
                    if embedder is not None:await embedder.embed_query('warm up')
                    if generator is not None:await generator.explain('warm up',[{'id':'C1','quote':'Warm-up line.'}])
                warm['state']='ready'
            except Exception:warm['state']='failed'
    @contextlib.asynccontextmanager
    async def lifespan(_app):
        task=asyncio.create_task(warm_up()) if warmup else None
        try:yield
        finally:
            if task is not None:task.cancel()
    app=FastAPI(docs_url=None,redoc_url=None,openapi_url=None,debug=False,lifespan=lifespan)
    def reply(value,status=200):return JSONResponse(value,status_code=status,headers={'Cache-Control':'no-store'})
    @app.middleware('http')
    async def authorize(request,call_next):
        auth=request.headers.get('authorization','')
        if len(auth)>256 or not hmac.compare_digest(hashlib.sha256(auth.encode()).digest(),hashlib.sha256(('Bearer '+token).encode()).digest()):return reply({'error':'UNAUTHORIZED'},401)
        if request.url.query:return reply({'error':'INVALID_REQUEST'},400)
        return await call_next(request)
    @app.get('/health')
    async def health():return reply({'schema_version':1,'ready':True,'mode':'gemini' if answer_provider is not None else 'synthetic-offline','generation':generator.model if generator is not None else None,'embedding_model':model['key'],'busy':gate.locked(),'queued':waiting,'queue_depth':queue_depth,'warm':warm['state']})
    @app.post('/internal/v1/rag/{operation}')
    async def process(operation:str,request:Request):
        nonlocal waiting
        if gate.locked():
            # while the start-up warm-up holds the gate, callers wait for it (bounded) instead of being refused: the service is not busy with a patient request
            if waiting>=queue_depth and warm['state']!='pending':return reply({'error':'BUSY'},503)
            waiting+=1
            try:await asyncio.wait_for(gate.acquire(),queue_wait_s)
            except (TimeoutError,asyncio.TimeoutError):return reply({'error':'BUSY'},503)
            finally:waiting-=1
        else:await gate.acquire()
        try:
            async with asyncio.timeout(timeout_s):
                body=bytearray()
                async for part in request.stream():
                    body.extend(part)
                    if len(body)>262144:raise ValueError()
                data=json.loads(body)
                if type(data) is not dict or data.get('schema_version')!=1 or type(data.get('schema_version')) is not int or not is_uuid(data.get('request_id')):raise ValueError()
                if operation=='chunks' and set(data)=={'schema_version','request_id','text','pages'}:
                    if embedder:planned=split_chunks(data['text'],data['pages']);result=with_embeddings(data['text'],planned,await embedder.embed_documents([c['text'] for c in planned]),model)
                    else:result=chunks(data['text'],data['pages'])
                elif operation=='embedding' and set(data)=={'schema_version','request_id','question'} and isinstance(data['question'],str) and 0<len(data['question'].encode())<=1000:result={'model':model,'embedding':await embedder.embed_query(data['question']) if embedder else SyntheticEmbeddings().embed_query(data['question'])}
                elif operation=='answers' and set(data)=={'schema_version','request_id','question','context_json','context_sha256','allowed_document_ids'}:
                    if not isinstance(data['question'],str) or not 0<len(data['question'].encode())<=1000 or not isinstance(data['context_json'],str) or hashlib.sha256(data['context_json'].encode()).hexdigest()!=data['context_sha256']:raise ValueError()
                    records=json.loads(data['context_json'])
                    if type(records) is not list or len(records)>20:raise ValueError()
                    allowed=data['allowed_document_ids']
                    if type(allowed) is not list or len(allowed)>20 or not all(is_uuid(i) for i in allowed) or len(set(allowed))!=len(allowed):raise ValueError()
                    if not allowed and records:raise ValueError()
                    result=await answer(data['question'],records,provider=answer_provider,allowed_document_ids=allowed)
                    if result['status']=='unauthorized':return reply({'error':'OUT_OF_SCOPE'},403)
                    result['context_sha256']=data['context_sha256']
                elif operation=='explain' and generator is not None and set(data)=={'schema_version','request_id','question','citations'}:
                    # Evaluation-only free-text path. The model only ever sees the question and the authorised quotes Node sends.
                    result={'sentences':await generator.explain(data['question'],data['citations']),'provenance':generator.provenance}
                else:raise ValueError()
                return reply({'schema_version':1,'request_id':data['request_id'],**result})
        except TimeoutError:return reply({'error':'TIMEOUT'},504)
        except Exception:return reply({'error':'INVALID_REQUEST'},422)
        finally:gate.release()
    return app
