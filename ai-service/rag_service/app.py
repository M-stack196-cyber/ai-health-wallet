"""Private bounded factory; accepts only Node-scoped data, not patient credentials."""
import asyncio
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

def create_app(token,embedder=None,timeout_s=5,answer_provider=None,generator=None):
    if not isinstance(token,str) or not re.fullmatch('[a-f0-9]{64}',token):raise ValueError('INVALID_RAG_CONFIGURATION')
    # embedder=None keeps the default synthetic 32-dimension embedding. A real embedder is an explicit opt-in (C5).
    model=embedder.model if embedder else MODEL
    app=FastAPI(docs_url=None,redoc_url=None,openapi_url=None,debug=False)
    active=0
    def reply(value,status=200):return JSONResponse(value,status_code=status,headers={'Cache-Control':'no-store'})
    @app.middleware('http')
    async def authorize(request,call_next):
        auth=request.headers.get('authorization','')
        if len(auth)>256 or not hmac.compare_digest(hashlib.sha256(auth.encode()).digest(),hashlib.sha256(('Bearer '+token).encode()).digest()):return reply({'error':'UNAUTHORIZED'},401)
        if request.url.query:return reply({'error':'INVALID_REQUEST'},400)
        return await call_next(request)
    @app.get('/health')
    async def health():return reply({'schema_version':1,'ready':True,'mode':'gemini' if answer_provider is not None else 'synthetic-offline','generation':generator.model if generator is not None else None,'embedding_model':model['key']})
    @app.post('/internal/v1/rag/{operation}')
    async def process(operation:str,request:Request):
        nonlocal active
        if active:return reply({'error':'BUSY'},503)
        active+=1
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
        finally:active-=1
    return app
