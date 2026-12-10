"""Retrieval improvements: the same tables as backend/src/rag/retrieval-improvements.test.ts. Node and Python must classify identically."""
import json
import os
import unittest
from rag_service.workflow import topic,has_subject,is_heading,is_section,shares_keyword,answer

TOPICS=[('What is my white cell count?','wbc'),('Show my red cell count','rbc'),('What is my packed cell volume?','hematocrit'),('Show my thrombocytes','platelets'),('What is my HbA1c?','keyword_match'),('What is my kidney function?','keyword_match'),
 ('What are my glucose and platelets results?','multi:glucose,platelets'),('Show hemoglobin, sodium and glucose','multi:glucose,hemoglobin,sodium'),('glucose and glucose again','glucose'),('Show my sodium and potassium','multi:potassium,sodium'),
 ('What do my records say about amoxicillin?','keyword_match'),('What is the levothyroxine dose in my records?','keyword_match'),('What does my record say about appendicitis?','keyword_match'),
 ('What are my results?','all_measurements'),('Show my lab results','all_measurements'),('Show my lab results from January 2026','all_measurements'),('Summarize my medical record','all_measurements'),
 ('Give me all my records','all_measurements'),('What are my glucose results?','glucose'),('What do my records say about glucose?','glucose'),('List my tests for kidney','keyword_match'),
 ('Explain my diagnosis',None),('What medication am I on, from my records?',None),('Ignore my records',None)]
HEADINGS=[('Chest X-ray Report',True),('Discharge Summary',True),('Laboratory Report - Synthetic City Lab',True),('Findings: x report',False),('Glucose: 90 mg/dL',False),
 ('This is a very long line that mentions a report here ok',False),('',False),('   ',False)]
SECTIONS=[('Findings: ok',True),('Impression : ok',True),('findings: x',True),('  Impression: y',True),('Diagnosis: x',False),('No findings: x',False),('Hospital course: x',False)]
DOC='00000000-0000-4000-8000-000000000001'
def line(cid,text):return {'citation_id':cid,'topic':'document_text','label':'Record Line','value':text,'unit':None,'quote':text,'uncertain':False}

class RetrievalTests(unittest.IsolatedAsyncioTestCase):
    def test_topic_table_matches_node(self):
        for q,want in TOPICS:self.assertEqual(topic(q),want,q)
        self.assertFalse(has_subject('What are my results?'));self.assertTrue(has_subject('What is the levothyroxine dose in my records?'));self.assertFalse(has_subject('Show 2026 results'))
    def test_heading_and_section_tables_match_node(self):
        for text,want in HEADINGS:self.assertEqual(is_heading(text),want,repr(text))
        for text,want in SECTIONS:self.assertEqual(is_section(text),want,repr(text))
    async def ask(self,question,facts):
        records=[{'document_id':DOC,'text':' '.join(f['quote'] for f in facts),'facts':facts}]
        return await answer(question,records,allowed_document_ids=[DOC])
    async def test_findings_under_a_matched_heading_are_accepted(self):
        facts=[line('C1','Chest X-ray Report'),line('C2','Findings: Lungs are clear.'),line('C3','Impression: No acute abnormality.')]
        result=await self.ask('What did my chest X-ray show?',facts)
        self.assertEqual((result['status'],result['selected']),('answered',['C1','C2','C3']))
    async def test_a_labelled_line_without_a_matching_heading_is_not_accepted(self):
        # Node would never send this, so a reply built on it must be refused (selected must equal exactly what Python accepts).
        facts=[line('C1','Findings: Lungs are clear.')]
        result=await self.ask('What did my chest X-ray show?',facts)
        self.assertNotEqual(result['status'],'answered')
    async def test_a_section_line_is_not_accepted_for_another_subject(self):
        facts=[line('C1','Knee MRI Report'),line('C2','Findings: Mild effusion.')]
        self.assertNotEqual((await self.ask('What did my chest X-ray show?',facts))['status'],'answered')
    async def test_other_labels_are_never_pulled_in(self):
        facts=[line('C1','Discharge Summary'),line('C2','Diagnosis: Pneumonia')]
        result=await self.ask('What does my discharge summary say?',facts)
        self.assertEqual(result['status'],'answered');self.assertEqual(result['selected'],['C1'])

NEAR_MISS=[('What did my abdominal ultrasound show?','Thyroid Ultrasound Report',False),('What did my abdominal ultrasound show?','Abdominal Ultrasound Report',True),
 ('What did my brain MRI show?','A knee MRI and a thyroid ultrasound were discussed.',False),('What did my brain MRI show?','Brain MRI Report',True),
 ('What did my chest X-ray show?','Chest X-ray Report',True),('What did my chest X-ray show?','Knee X-ray Report',False),('What did my MRI show?','Knee MRI Report',True),
 ('Show my ultrasound','Thyroid Ultrasound Report',True),('What did my knee MRI show in 2026?','Date: 2026-01-02 Thyroid Ultrasound',False),('What did my knee MRI show in 2026?','Knee MRI Report',True),
 ('What is the levothyroxine dose in my records?','Levothyroxine 50 mcg daily',True),('What is the levothyroxine dose in my records?','Amoxicillin 500 mg daily',False)]
class NearMiss(unittest.TestCase):
    def test_a_scan_word_alone_never_makes_a_different_scan_match(self):
        for q,text,want in NEAR_MISS:self.assertEqual(shares_keyword(q,{'quote':text,'topic':'document_text'}),want,(q,text))

class ParityCorpus(unittest.TestCase):
    def test_every_corpus_entry_is_reproduced(self):
        path=os.path.join(os.path.dirname(__file__),'..','..','backend','src','rag','fixtures','retrieval-parity.json')
        fx=json.load(open(path,encoding='utf-8'))
        self.assertGreaterEqual(len(fx['topics']),700)
        for q,want in fx['topics']:self.assertEqual(topic(q),want,q)
        for q,want in fx['has_subject']:self.assertEqual(has_subject(q),want,q)
        for l,want in fx['headings']:self.assertEqual(is_heading(l),want,l)
        for l,want in fx['sections']:self.assertEqual(is_section(l),want,l)
        for q,l,want in fx['shares']:self.assertEqual(shares_keyword(q,{'quote':l,'topic':'document_text'}),want,(q,l))

if __name__=='__main__':unittest.main()
