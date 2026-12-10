"""C5 step 1: the local Ollama embedding adapter, tested against a fake daemon on loopback. No real Ollama, no network."""
import asyncio
import json
import math
import os
import unittest
from unittest import mock
from uuid import uuid4
import httpx
from rag_service.app import create_app
from rag_service.entry import embedder_from_environment
from rag_service.ollama_embeddings import OllamaEmbeddings,EmbeddingRefused,MODEL,DOCUMENT_PREFIX,QUERY_PREFIX
TOKEN='ab12cd34'*8

def vector(seed=1.0,size=768):return [seed*((i%7)+1)/10 for i in range(size)]

class FakeDaemon:
    """Answers one connection at a time. `mode` picks the behaviour; `seen` keeps what the adapter sent."""
    def __init__(self,mode='ok',**options):self.mode,self.options,self.seen=mode,options,[]
    async def handle(self,reader,writer):
        try:
            head=await reader.readuntil(b'\r\n\r\n');length=int([l for l in head.split(b'\r\n') if l.lower().startswith(b'content-length')][0].split(b':')[1])
            body=json.loads(await reader.readexactly(length));self.seen.append((head.split(b'\r\n')[0].decode(),body))
            if self.mode=='silent':await asyncio.sleep(5);return
            if self.mode=='redirect':writer.write(b'HTTP/1.1 307 Temporary Redirect\r\nLocation: http://example.invalid/\r\nContent-Length: 0\r\n\r\n')
            elif self.mode=='error':writer.write(b'HTTP/1.1 500 Internal Server Error\r\nContent-Type: application/json\r\nContent-Length: 2\r\n\r\n{}')
            else:
                count=len(body['input']);size=self.options.get('size',768)
                vectors=[vector(i+1,size) for i in range(count)]
                if self.mode=='zero':vectors[0]=[0.0]*size
                if self.mode=='nan':vectors[0][0]='x'
                if self.mode=='short':vectors=vectors[:-1]
                payload=json.dumps({'model':self.options.get('model','nomic-embed-text'),'embeddings':vectors}).encode()
                if self.mode=='huge':payload=b'{"model":"nomic-embed-text","embeddings":['+b'0,'*9000000+b'0]}'
                if self.mode=='plain':writer.write(b'HTTP/1.1 200 OK\r\nContent-Type: application/json\r\nContent-Length: '+str(len(payload)).encode()+b'\r\n\r\n'+payload)
                elif self.mode=='both':writer.write(b'HTTP/1.1 200 OK\r\nContent-Type: application/json\r\nTransfer-Encoding: chunked\r\nContent-Length: 5\r\n\r\n0\r\n\r\n')
                else:
                    cut=len(payload)//3;writer.write(b'HTTP/1.1 200 OK\r\nContent-Type: application/json; charset=utf-8\r\nTransfer-Encoding: chunked\r\n\r\n')
                    for part in (payload[:cut],payload[cut:]):writer.write(hex(len(part))[2:].encode()+b'\r\n'+part+b'\r\n')
                    writer.write(b'0\r\n\r\n')
            await writer.drain()
        except Exception:pass
        finally:writer.close()

class Running:
    def __init__(self,daemon):self.daemon=daemon
    async def __aenter__(self):
        self.server=await asyncio.start_server(self.daemon.handle,'127.0.0.1',0);self.port=self.server.sockets[0].getsockname()[1];return self
    async def __aexit__(self,*_):self.server.close();await self.server.wait_closed()

class OllamaEmbeddingTests(unittest.IsolatedAsyncioTestCase):
    async def test_documents_and_query_use_the_right_prefix_model_and_loopback_path(self):
        daemon=FakeDaemon()
        async with Running(daemon) as s:
            e=OllamaEmbeddings(port=s.port);docs=await e.embed_documents(['Glucose: 90 mg/dL','Hemoglobin 13']);q=await e.embed_query('glucose result')
        self.assertEqual([len(v) for v in docs+[q]],[768,768,768])
        for v in docs+[q]:self.assertAlmostEqual(math.sqrt(sum(x*x for x in v)),1.0,places=9);self.assertTrue(all(abs(x)<=1 for x in v))
        (line1,body1),(line2,body2)=daemon.seen
        self.assertEqual(line1,'POST /api/embed HTTP/1.1');self.assertEqual(body1['model'],'nomic-embed-text');self.assertIs(body1['truncate'],False)
        self.assertEqual(body1['input'],[DOCUMENT_PREFIX+'Glucose: 90 mg/dL',DOCUMENT_PREFIX+'Hemoglobin 13']);self.assertEqual(body2['input'],[QUERY_PREFIX+'glucose result'])
    async def test_content_length_framing_is_accepted_too(self):
        async with Running(FakeDaemon('plain')) as s:self.assertEqual(len((await OllamaEmbeddings(port=s.port).embed_query('x'))),768)
    async def test_bad_replies_are_refused_with_no_server_text(self):
        for mode,options in [('redirect',{}),('error',{}),('zero',{}),('nan',{}),('short',{}),('huge',{}),('both',{}),('ok',{'size':32}),('ok',{'model':'other-model'})]:
            async with Running(FakeDaemon(mode,**options)) as s:
                with self.assertRaises(EmbeddingRefused,msg=mode) as caught:await OllamaEmbeddings(port=s.port).embed_documents(['a','b'])
                self.assertEqual(str(caught.exception),'EMBEDDING_REFUSED')
    async def test_a_silent_daemon_times_out_and_a_closed_port_is_refused(self):
        async with Running(FakeDaemon('silent')) as s:
            with self.assertRaises(EmbeddingRefused):await OllamaEmbeddings(timeout_s=1,port=s.port).embed_query('x')
        with self.assertRaises(EmbeddingRefused):await OllamaEmbeddings(port=s.port).embed_query('x')
    async def test_proxies_batch_limits_and_empty_text_are_refused_before_connecting(self):
        with mock.patch.dict(os.environ,{'HTTPS_PROXY':'http://proxy.invalid'}):
            with self.assertRaises(EmbeddingRefused):await OllamaEmbeddings().embed_query('x')
        e=OllamaEmbeddings()
        for texts in ([],['x']*129,[''],[5]):
            with self.assertRaises(EmbeddingRefused):await e._embed(texts)
        with self.assertRaises(ValueError):OllamaEmbeddings(timeout_s=0)

    async def test_the_service_returns_768_dimension_chunks_and_a_query_vector_for_the_ollama_model(self):
        text='Glucose: 90 mg/dL\n\n'+('synthetic report text '*40)
        async with Running(FakeDaemon()) as s:
            app=create_app(TOKEN,OllamaEmbeddings(port=s.port),timeout_s=10)
            async with httpx.AsyncClient(transport=httpx.ASGITransport(app=app),base_url='http://private') as c:
                h={'Authorization':'Bearer '+TOKEN}
                self.assertEqual((await c.get('/health',headers=h)).json()['embedding_model'],MODEL['key'])
                out=(await c.post('/internal/v1/rag/chunks',json={'schema_version':1,'request_id':str(uuid4()),'text':text,'pages':None},headers=h)).json()
                self.assertEqual(out['model'],MODEL);self.assertEqual({len(k['embedding']) for k in out['chunks']},{768})
                q=(await c.post('/internal/v1/rag/embedding',json={'schema_version':1,'request_id':str(uuid4()),'question':'glucose'},headers=h)).json()
                self.assertEqual((q['model'],len(q['embedding'])),(MODEL,768))
    async def test_a_daemon_failure_becomes_a_plain_422_with_no_detail(self):
        async with Running(FakeDaemon('error')) as s:
            app=create_app(TOKEN,OllamaEmbeddings(port=s.port),timeout_s=10)
            async with httpx.AsyncClient(transport=httpx.ASGITransport(app=app),base_url='http://private') as c:
                r=await c.post('/internal/v1/rag/embedding',json={'schema_version':1,'request_id':str(uuid4()),'question':'glucose'},headers={'Authorization':'Bearer '+TOKEN})
                self.assertEqual((r.status_code,r.json()),(422,{'error':'INVALID_REQUEST'}))
    async def test_the_default_app_stays_synthetic_32_and_the_environment_choice_is_explicit(self):
        async with httpx.AsyncClient(transport=httpx.ASGITransport(app=create_app(TOKEN)),base_url='http://private') as c:
            h={'Authorization':'Bearer '+TOKEN};self.assertEqual((await c.get('/health',headers=h)).json()['embedding_model'],'synthetic-hash-32-v1')
            q=(await c.post('/internal/v1/rag/embedding',json={'schema_version':1,'request_id':str(uuid4()),'question':'glucose'},headers=h)).json();self.assertEqual((q['model']['dimensions'],len(q['embedding'])),(32,32))
        self.assertEqual(embedder_from_environment({}),(None,5));self.assertEqual(embedder_from_environment({'RAG_EMBEDDING_MODEL':'synthetic-hash-32-v1'}),(None,5))
        embedder,timeout=embedder_from_environment({'RAG_EMBEDDING_MODEL':'ollama-nomic-embed-text-768-v1'});self.assertEqual((embedder.model['dimensions'],timeout),(768,70))
        for bad in ('ollama','','nomic-embed-text'):
            with self.assertRaises(ValueError):embedder_from_environment({'RAG_EMBEDDING_MODEL':bad})
if __name__=='__main__':unittest.main()
