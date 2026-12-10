"""C5 step 1 / CFG-02: small SYNTHETIC retrieval benchmark, synthetic-hash-32 versus local Ollama nomic-embed-text.

Run from ai-service/ with an Ollama daemon on 127.0.0.1:11434:  venv/bin/python -m tools.embedding_benchmark
It reads no database, no real document and no credential, and it sends nothing outside this computer.
It reports measured numbers only. CFG-10 has no numeric targets, so nothing here is judged pass or fail.
The set is tiny (12 documents, 24 questions): treat every figure as a rough signal, not a quality claim.
"""
import asyncio
import json
import math
import statistics
import sys
import time
from rag_service.components import SyntheticEmbeddings, split_chunks
from rag_service.ollama_embeddings import OllamaEmbeddings, MODEL as OLLAMA_MODEL

DOCUMENTS = {
 'lab-glucose': 'Laboratory report. Fasting Glucose: 92 mg/dL (reference 70 - 99 mg/dL). HbA1c: 5.4 % (reference 4.0 - 5.6 %). Collected in the morning after an overnight fast.',
 'lab-lipids': 'Lipid panel. Total Cholesterol: 214 mg/dL (reference below 200 mg/dL). LDL: 138 mg/dL (reference below 100 mg/dL). HDL: 52 mg/dL (reference above 40 mg/dL). Triglycerides: 120 mg/dL (reference below 150 mg/dL).',
 'lab-kidney': 'Renal function. Creatinine: 0.9 mg/dL (reference 0.6 - 1.2 mg/dL). Blood urea nitrogen: 14 mg/dL (reference 7 - 20 mg/dL). Estimated filtration rate: 98 mL/min.',
 'lab-blood-count': 'Complete blood count. Hemoglobin: 13.1 g/dL (reference 12.0 - 15.5 g/dL). White blood cells: 6.2 thousand per microliter. Platelets: 250 thousand per microliter.',
 'lab-thyroid': 'Thyroid tests. TSH: 2.1 mIU/L (reference 0.4 - 4.0 mIU/L). Free T4: 1.2 ng/dL (reference 0.8 - 1.8 ng/dL).',
 'rx-antibiotic': 'Prescription. Amoxicillin 500 mg capsule, take one capsule three times a day for seven days. Finish the whole course even if you feel better. Take with food.',
 'rx-bp': 'Prescription. Amlodipine 5 mg tablet, take one tablet every morning. Check blood pressure at home each week and bring the log to the next visit.',
 'rx-inhaler': 'Prescription. Salbutamol inhaler, two puffs when breathless or wheezy, up to four times a day. Rinse the mouth afterwards.',
 'discharge-appendix': 'Discharge summary. Admitted for acute appendicitis. Laparoscopic appendectomy performed without complication. Discharged on day two. Keep the wounds clean and dry. Review in the surgical clinic after two weeks.',
 'discharge-fracture': 'Discharge summary. Admitted after a fall with a fractured left wrist. The wrist was set and a cast applied. Keep the cast dry and the arm raised. Fracture clinic follow up in six weeks.',
 'radiology-chest': 'Chest X-ray report. The lungs are clear. The heart size is normal. No pleural effusion. Impression: no acute cardiopulmonary abnormality.',
 'radiology-knee': 'Knee MRI report. Small joint effusion. Mild degenerative change of the medial meniscus. The cruciate ligaments are intact. Impression: mild meniscal wear.',
}
# (question, expected document, kind). "shared" questions reuse a word from the document; "paraphrase" ones deliberately do not.
QUESTIONS = [
 ('What was my fasting glucose?', 'lab-glucose', 'shared'), ('What is my HbA1c?', 'lab-glucose', 'shared'),
 ('What was my LDL?', 'lab-lipids', 'shared'), ('What are my triglycerides?', 'lab-lipids', 'shared'),
 ('What was my creatinine?', 'lab-kidney', 'shared'), ('What is my hemoglobin?', 'lab-blood-count', 'shared'),
 ('What was my TSH?', 'lab-thyroid', 'shared'), ('How often do I take amoxicillin?', 'rx-antibiotic', 'shared'),
 ('What dose of amlodipine do I take?', 'rx-bp', 'shared'), ('How many puffs of salbutamol?', 'rx-inhaler', 'shared'),
 ('What did the chest X-ray impression say?', 'radiology-chest', 'shared'), ('What did the knee MRI show?', 'radiology-knee', 'shared'),
 ('What was my blood sugar after fasting?', 'lab-glucose', 'paraphrase'), ('How is my cholesterol?', 'lab-lipids', 'paraphrase'),
 ('How well are my kidneys working?', 'lab-kidney', 'paraphrase'), ('Do I have enough red blood cells?', 'lab-blood-count', 'paraphrase'),
 ('Is my thyroid gland working normally?', 'lab-thyroid', 'paraphrase'), ('Which medicine fights infection?', 'rx-antibiotic', 'paraphrase'),
 ('What tablet is for my blood pressure?', 'rx-bp', 'paraphrase'), ('What do I use when I wheeze?', 'rx-inhaler', 'paraphrase'),
 ('When do I see the surgeon after my operation?', 'discharge-appendix', 'paraphrase'), ('How long must my arm stay in plaster?', 'discharge-fracture', 'paraphrase'),
 ('Were my lungs normal on the scan?', 'radiology-chest', 'paraphrase'), ('Is there wear in my joint?', 'radiology-knee', 'paraphrase'),
]

def cosine(a, b):
    return sum(x * y for x, y in zip(a, b))   # both sides are unit vectors

async def rank(embed_docs, embed_query, seconds):
    """Document-level ranking: a document's score is its best chunk. Returns rank (1 is best) of the expected document per question."""
    chunks = [(name, c['text']) for name, text in DOCUMENTS.items() for c in split_chunks(text, None)]
    start = time.perf_counter()
    vectors = await embed_docs([t for _, t in chunks])
    seconds['index_all_s'] = round(time.perf_counter() - start, 3)
    seconds['query_ms'] = []
    ranks = []
    for question, expected, kind in QUESTIONS:
        start = time.perf_counter()
        q = await embed_query(question)
        seconds['query_ms'].append((time.perf_counter() - start) * 1000)
        best = {}
        for (name, _), v in zip(chunks, vectors):
            best[name] = max(best.get(name, -2), cosine(q, v))
        order = sorted(best, key=lambda n: (-best[n], n))
        ranks.append((kind, order.index(expected) + 1))
    return ranks, len(chunks), len(vectors[0])

def summarise(ranks, kind=None):
    r = [x for k, x in ranks if kind in (None, k)]
    return {'questions': len(r), 'hit_at_1': round(sum(x == 1 for x in r) / len(r), 3), 'hit_at_3': round(sum(x <= 3 for x in r) / len(r), 3),
            'mean_reciprocal_rank': round(sum(1 / x for x in r) / len(r), 3)}

async def main():
    synthetic = SyntheticEmbeddings()
    async def s_docs(texts): return synthetic.embed_documents(texts)
    async def s_query(text): return synthetic.embed_query(text)
    report = {'documents': len(DOCUMENTS), 'questions': len(QUESTIONS), 'embedding_note': 'cosine, best chunk per document, chunker lc-recursive-600-80-v1'}
    ollama = OllamaEmbeddings(timeout_s=120)
    # Ollama loads the model on first use. One warm-up call, reported separately, so load time is not mixed into the per-query figures.
    start = time.perf_counter(); await ollama.embed_query('warm up'); warm = round(time.perf_counter() - start, 3)
    for label, docs, query in (('synthetic-hash-32-v1', s_docs, s_query), (OLLAMA_MODEL['key'], ollama.embed_documents, ollama.embed_query)):
        timing = {}
        ranks, chunk_count, dims = await rank(docs, query, timing)
        q = timing.pop('query_ms')
        report[label] = {'dimensions': dims, 'chunks': chunk_count, 'overall': summarise(ranks), 'shared_word_questions': summarise(ranks, 'shared'),
                         'paraphrase_questions': summarise(ranks, 'paraphrase'), 'index_all_chunks_s': timing['index_all_s'],
                         'query_ms_median': round(statistics.median(q), 1), 'query_ms_max': round(max(q), 1)}
    report[OLLAMA_MODEL['key']]['first_call_warmup_s'] = warm
    print(json.dumps(report, indent=1))

if __name__ == '__main__':
    asyncio.run(main())
