"""C5 / CFG-02: local Ollama embeddings (OWNER-DECIDED demo choice, NOT an approved selection).

Loopback only: fixed host 127.0.0.1, fixed path /api/embed, no proxy, no redirects, no credentials, no SDK.
Nothing here runs at import time. Output is unit-normalised so the backend vector check (|x|<=1, not all zero) holds.
"""
import asyncio
import json
import math
import os

HOST = '127.0.0.1'
PORT = 11434
PATH = '/api/embed'
MODEL = {'key': 'ollama-nomic-embed-text-768-v1', 'provider': 'ollama-local', 'model': 'nomic-embed-text', 'revision': '1', 'dimensions': 768}
# nomic-embed-text is trained with these task prefixes; without them the search quality drops.
DOCUMENT_PREFIX = 'search_document: '
QUERY_PREFIX = 'search_query: '
MAX_BATCH = 128
MAX_REQUEST_BYTES = 1048576
MAX_REPLY_BYTES = 8388608   # 128 vectors x 768 numbers as text is well under this


class EmbeddingRefused(Exception):
    """Carries no server text, so nothing from the daemon can leak into a response or log."""
    def __init__(self):
        super().__init__('EMBEDDING_REFUSED')


def _refuse_proxies(env=None):
    env = os.environ if env is None else env
    if any(env.get(k) for k in ('http_proxy', 'https_proxy', 'all_proxy', 'HTTP_PROXY', 'HTTPS_PROXY', 'ALL_PROXY')):
        raise EmbeddingRefused()


async def _read_chunked(reader, limit):
    body = bytearray()
    while True:
        size_line = await reader.readuntil(b'\r\n')
        size = int(size_line.split(b';')[0].strip(), 16)
        if size < 0 or len(body) + size > limit:
            raise EmbeddingRefused()
        if size == 0:
            await reader.readuntil(b'\r\n')   # end of trailers (Ollama sends none)
            return bytes(body)
        body.extend(await reader.readexactly(size))
        if await reader.readexactly(2) != b'\r\n':
            raise EmbeddingRefused()


async def _post(payload, timeout_s, port=PORT, path=PATH):
    """One POST, one connection, bounded in time and size. `port` is only for tests with a local fake server."""
    _refuse_proxies()
    raw = json.dumps(payload, ensure_ascii=False, separators=(',', ':'), allow_nan=False).encode()
    if len(raw) > MAX_REQUEST_BYTES:
        raise EmbeddingRefused()
    writer = None
    try:
        async with asyncio.timeout(timeout_s):
            reader, writer = await asyncio.wait_for(asyncio.open_connection(HOST, port, limit=65536), min(2, timeout_s))
            writer.write((f'POST {path} HTTP/1.1\r\nHost: {HOST}:{port}\r\nConnection: close\r\n'
                          f'Content-Type: application/json\r\nContent-Length: {len(raw)}\r\n\r\n').encode('ascii') + raw)
            await writer.drain()
            head = await reader.readuntil(b'\r\n\r\n')
            if len(head) > 16384:
                raise EmbeddingRefused()
            lines = head[:-4].split(b'\r\n')
            status = lines[0].split(b' ')
            if len(status) < 2 or status[0] != b'HTTP/1.1' or status[1] != b'200':
                raise EmbeddingRefused()   # every redirect and error status is refused, never followed
            fields = {}
            for line in lines[1:]:
                key, value = line.split(b':', 1)
                key = key.strip().lower()
                if key in fields:
                    raise EmbeddingRefused()
                fields[key] = value.strip().lower()
            if fields.get(b'content-type', b'').split(b';')[0] != b'application/json' or b'content-encoding' in fields:
                raise EmbeddingRefused()
            if fields.get(b'transfer-encoding') == b'chunked' and b'content-length' not in fields:
                body = await _read_chunked(reader, MAX_REPLY_BYTES)
            elif b'transfer-encoding' not in fields and b'content-length' in fields:
                length = int(fields[b'content-length'])
                if not 0 < length <= MAX_REPLY_BYTES:
                    raise EmbeddingRefused()
                body = await reader.readexactly(length)
            else:
                raise EmbeddingRefused()
            return json.loads(body)
    except asyncio.CancelledError:
        raise
    except Exception:
        raise EmbeddingRefused() from None
    finally:
        if writer is not None:
            writer.close()
            try:
                await asyncio.wait_for(writer.wait_closed(), .2)
            except (Exception, asyncio.CancelledError):
                pass


def _normalised(vector):
    if (not isinstance(vector, list) or len(vector) != MODEL['dimensions']
            or any(type(v) not in (int, float) or not math.isfinite(v) for v in vector)):
        raise EmbeddingRefused()
    norm = math.sqrt(sum(v * v for v in vector))
    if not norm > 0:
        raise EmbeddingRefused()
    return [v / norm for v in vector]


class OllamaEmbeddings:
    """Async embedder. Same shape as the synthetic one, but its methods are coroutines because they call the daemon."""
    model = MODEL

    def __init__(self, *, timeout_s=60, port=PORT):
        if not 1 <= timeout_s <= 180:
            raise ValueError('INVALID_RAG_CONFIGURATION')
        self.timeout_s, self.port = timeout_s, port

    async def _embed(self, texts):
        if not texts or len(texts) > MAX_BATCH or any(not isinstance(t, str) or not t for t in texts):
            raise EmbeddingRefused()
        reply = await _post({'model': MODEL['model'], 'input': texts, 'truncate': False}, self.timeout_s, self.port)
        vectors = reply.get('embeddings') if isinstance(reply, dict) else None
        if not isinstance(reply, dict) or reply.get('model') != MODEL['model'] or not isinstance(vectors, list) or len(vectors) != len(texts):
            raise EmbeddingRefused()
        return [_normalised(v) for v in vectors]

    async def embed_documents(self, texts):
        return await self._embed([DOCUMENT_PREFIX + t for t in texts])

    async def embed_query(self, text):
        return (await self._embed([QUERY_PREFIX + text]))[0]
