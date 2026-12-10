-- C5 step 1 / CFG-02: register a local Ollama embedding model (nomic-embed-text, 768 numbers per vector).
-- OWNER-DECIDED DEMO CHOICE, NOT AN APPROVED SELECTION: approval_state stays 'candidate' (a CHECK allows nothing else).
-- The synthetic 32-dimension model from migration 0010 stays the default. Nothing is re-indexed here: a document is
-- re-embedded under the active model the next time it is asked about. rag_chunk_embeddings.embedding is an untyped vector,
-- and its foreign key and dimension CHECK already tie each row to its registered model, so no table change is needed.
INSERT INTO public.rag_embedding_models(model_key,provider,model,revision,dimensions,approval_state)
VALUES('ollama-nomic-embed-text-768-v1','ollama-local','nomic-embed-text','1',768,'candidate');
