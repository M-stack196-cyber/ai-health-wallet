import os
import uvicorn
from .app import create_app

def embedder_from_environment(env=None):
    """Default is the synthetic 32-dimension embedding. Real local embeddings must be asked for by name (C5, CFG-02 owner demo choice)."""
    env=os.environ if env is None else env
    choice=env.get('RAG_EMBEDDING_MODEL','synthetic-hash-32-v1')
    if choice=='synthetic-hash-32-v1':return None,5
    if choice=='ollama-nomic-embed-text-768-v1':
        from .ollama_embeddings import OllamaEmbeddings
        return OllamaEmbeddings(timeout_s=60),70
    raise ValueError('INVALID_RAG_CONFIGURATION')

def generator_from_environment(env=None):
    """Phase 6, evaluation only. Off unless BOTH variables are set; the model is local Ollama and nothing is sent outside this computer."""
    env=os.environ if env is None else env
    if env.get('RAG_GENERATION_EVAL')!='true' or not env.get('RAG_GENERATION_MODEL'):return None
    from .ollama_generation import OllamaGenerator
    return OllamaGenerator(env['RAG_GENERATION_MODEL'],timeout_s=int(env.get('RAG_GENERATION_TIMEOUT_S','120')))

def main():
    choice=os.environ.get('RAG_PROVIDER')
    if choice not in ('synthetic-offline','gemini'):raise ValueError('RAG_PROVIDER_NOT_APPROVED')
    answer_provider=None
    if choice=='gemini':
        from .gemini_answers import provider_from_environment
        answer_provider=provider_from_environment()   # fails closed without RAG_GEMINI_APPROVED=true, a model name and a key
    port=int(os.environ.get('RAG_SERVICE_PORT','8013'))
    if not 1024<=port<=65535:raise ValueError('INVALID_RAG_CONFIGURATION')
    embedder,timeout_s=embedder_from_environment()
    generator=generator_from_environment()
    if generator is not None:timeout_s=max(timeout_s,generator.timeout_s+5)
    # Phase 8: optional bounded queue (default 0 = refuse a second request at once, as before) and a warm-up call at start for real local models.
    queue_depth=int(os.environ.get('RAG_QUEUE_DEPTH','0'));queue_wait_s=float(os.environ.get('RAG_QUEUE_WAIT_S','30'))
    warmup=(embedder is not None or generator is not None) and os.environ.get('RAG_WARMUP','true')=='true'
    uvicorn.run(create_app(os.environ.get('RAG_SERVICE_TOKEN'),embedder,timeout_s,answer_provider,generator,queue_depth,queue_wait_s,warmup),host='127.0.0.1',port=port,access_log=False,log_level='critical')
if __name__=='__main__':main()
