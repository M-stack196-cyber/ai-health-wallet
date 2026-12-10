"""One-off owner command: sends ONE synthetic question to Gemini and reports only pass or fail.

Run from ai-service/ with your own environment set (names only here; never paste the key into a chat or a file in git):
  RAG_GEMINI_APPROVED=true GEMINI_API_KEY=... RAG_GEMINI_MODEL=<model name> PYTHONPATH=. python tools/gemini_check.py
It sends fake text only ("Glucose: 90 mg/dL"). It prints no key, no reply text and no server message.
"""
import asyncio
import sys
from rag_service.gemini_answers import provider_from_environment
from rag_service.workflow import answer

DOC = '00000000-0000-4000-8000-000000000001'
RECORDS = [{'document_id': DOC, 'text': 'Glucose: 90 mg/dL',
            'facts': [{'citation_id': 'C1', 'topic': 'glucose', 'label': 'Glucose', 'value': '90', 'unit': 'mg/dL', 'quote': 'Glucose: 90 mg/dL', 'uncertain': False}]}]


async def main():
    try:
        provider = provider_from_environment()
    except ValueError as error:
        print('NOT STARTED:', error)
        return 2
    result = await answer('What is my glucose?', RECORDS, provider=provider, allowed_document_ids=[DOC])
    print('status:', result['status'], '| model:', provider.provenance['model'])
    return 0 if result['status'] == 'answered' else 1


if __name__ == '__main__':
    sys.exit(asyncio.run(main()))
