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
    uvicorn.run(create_app(os.environ.get('RAG_SERVICE_TOKEN'),embedder,timeout_s,answer_provider),host='127.0.0.1',port=port,access_log=False,log_level='critical')
if __name__=='__main__':main()
