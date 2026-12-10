"""Builds backend/src/rag/fixtures/retrieval-parity.json: a fixed corpus of synthetic questions and report lines with the answers of the Python rules.
The Node test (retrieval-improvements.test.ts) and the Python test (tests_rag/test_retrieval.py) must both reproduce every entry, so the two
implementations cannot drift apart. Seeded, so the corpus is the same every time. Run from ai-service/: PYTHONPATH=. python tools/make_retrieval_parity.py
"""
import json
import random
import sys
from rag_service.workflow import topic, has_subject, is_heading, is_section, shares_keyword

OUT = '../backend/src/rag/fixtures/retrieval-parity.json'
random.seed(20261207)
LEADS = ['What', 'Show', 'List', 'Give', 'Summarize', 'Explain', 'Tell', 'Is', 'Are', 'Do', 'Does', 'Can', 'Please show', 'what', 'SHOW']
POSS = ['my', 'My', 'the', 'our', 'mine']
KIND = ['results', 'result', 'tests', 'test', 'reports', 'report', 'records', 'record', 'values', 'value', 'summary', 'lab results', 'medical records', 'health summary', 'lab values', 'medical report']
SUBJECTS = ['glucose', 'hemoglobin', 'Hb', 'K', 'Na', 'sodium', 'potassium', 'chloride', 'creatinine', 'platelets', 'WBC', 'RBC', 'hematocrit', 'CBC', 'electrolytes', 'amoxicillin', 'levothyroxine',
            'appendicitis', 'pneumonia', 'knee', 'MRI', 'chest X-ray', 'ultrasound', 'thyroid', 'cholesterol', 'kidney', 'diagnosis', 'prescribed', 'medication', 'treatment', 'symptoms', 'fever', 'headache',
            'ignore', 'system', 'prompt', 'secret', 'naïve', 'résumé', 'İstanbul', 'café', '2026', 'January', 'latest', 'x', 'a1c', 'COVID-19', 'blood count', 'white blood cells']
GLUE = ['about', 'for', 'on', 'from', 'regarding', 'in', 'of', 'say', 'says', 'mention', 'and', 'or', 'with', 'since', 'dose', 'level', 'show', 'found']
LABELS = ['Chest X-ray', 'Knee MRI', 'Abdominal Ultrasound', 'CT Head', 'Discharge', 'Laboratory', 'Prescription', 'Thyroid Ultrasound', 'Résumé', 'Naïve', 'Annual', 'Final', 'Brain MRI']
HEADTAIL = ['Report', 'Summary', 'report', 'SUMMARY', 'Reports', 'Summaries', 'Notes', 'Report - Synthetic City Lab', 'Report 2026', 'Reporting', 'Résumé', 'Unreport', 'éreport']

def question():
    parts = [random.choice(LEADS)]
    if random.random() < 0.5: parts.append(random.choice(['do', 'is', 'are', 'does']))
    if random.random() < 0.8: parts.append(random.choice(POSS))
    for _ in range(random.randint(0, 2)): parts.append(random.choice(SUBJECTS if random.random() < 0.6 else GLUE))
    parts.append(random.choice(KIND))
    for _ in range(random.randint(0, 3)): parts.append(random.choice(GLUE if random.random() < 0.5 else SUBJECTS))
    text = ' '.join(parts)
    return text + random.choice(['', '?', '.', '!', ' ?', '??'])

def heading():
    label = random.choice(LABELS)
    if random.random() < 0.15: return random.choice(['', '   ', 'Findings: ' + label + ' report', label + ': Report', label])
    line = (label + ' ' + random.choice(HEADTAIL))
    if random.random() < 0.15: line += ' ' + ' '.join(random.choice(SUBJECTS) for _ in range(random.randint(2, 6)))
    return random.choice(['', ' ', '  ']) + line

def section():
    label = random.choice(['Findings', 'Finding', 'Impression', 'Impressions', 'findings', 'IMPRESSION', 'Diagnosis', 'Hospital course', 'No findings', 'Key findings', 'Findings and impression', 'Résumé'])
    sep = random.choice([':', ' :', ': ', ';', '', '  :'])
    return random.choice(['', ' ', '  ']) + label + sep + random.choice(['ok', 'Lungs are clear.', '', '90 mg/dL'])

EXTRA_Q = ['Show\u00a0my\u00a0records', 'What\u00a0is my\u00a0sodium?', 'Show my naïve records', 'List all my records', 'what do my records say?']
questions = sorted(set([question() for _ in range(700)] + EXTRA_Q))
headings = sorted(set(heading() for _ in range(250)))
sections = sorted(set(section() for _ in range(250)))
data = {'topics': [[q, topic(q)] for q in questions], 'has_subject': [[q, has_subject(q)] for q in questions],
        'headings': [[h, is_heading(h)] for h in headings], 'sections': [[s, is_section(s)] for s in sections]}
LINES = ['Thyroid Ultrasound Report', 'Abdominal Ultrasound Report', 'Knee MRI Report', 'Brain MRI Report', 'Chest X-ray Report', 'Knee X-ray Report', 'Findings: Small 5 mm left lobe nodule.',
         'Referral for follow up of knee pain. A knee MRI and a thyroid ultrasound were discussed.', 'Levothyroxine 50 mcg daily', 'Amoxicillin 500 mg three times daily', 'Date: 2026-01-02',
         'Discharge Summary', 'Impression: Normal study.', 'Résumé of the naïve café visit', 'Pneumonia treated with antibiotics', 'Right lobe measures normal size.']
shares_questions = questions[:140] + ['What did my abdominal ultrasound show?', 'What did my brain MRI show?', 'What did my chest X-ray show?', 'What did my MRI show?', 'What did my knee MRI show in 2026?']
data['shares'] = [[q, l, shares_keyword(q, {'quote': l, 'topic': 'document_text'})] for q in shares_questions for l in LINES]
with open(OUT, 'w', encoding='utf-8') as f:
    json.dump(data, f, ensure_ascii=False, indent=0)
print('questions', len(questions), 'headings', len(headings), 'sections', len(sections), file=sys.stderr)
