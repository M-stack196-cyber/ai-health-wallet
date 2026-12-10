"""Bounded LangGraph. Node authorizes and retrieves; graph cannot widen its evidence."""
import os
os.environ['LANGSMITH_TRACING']='false'
os.environ['LANGCHAIN_TRACING_V2']='false'
import copy
import re
from typing import TypedDict
from langchain_core.documents import Document
from langgraph.graph import StateGraph,START,END
from .components import AuthorizedEvidenceRetriever

# JavaScript's \b and \w only know ASCII letters; Python's also know accented ones. Node and Python must pick the same facts, so every rule that Node also
# applies is compiled with the JavaScript meaning (a word such as "naïve" contains the word "na" on both sides). Case is ignored as before.
_ASCII_B=r'(?:(?<![A-Za-z0-9_])(?=[A-Za-z0-9_])|(?<=[A-Za-z0-9_])(?![A-Za-z0-9_]))'
def jsre(pattern):return re.compile(pattern.replace(r'\b',_ASCII_B).replace(r'\w','[A-Za-z0-9_]'),re.I)

INSUFFICIENT='The available health records do not contain enough information to answer this question.'
POLICY='patient-records-rag-v1'
PROVIDER={'provider':'synthetic-offline','model':'exact-evidence-selector','revision':'1','policy':POLICY}

# M08-007: symptom questions get a fixed, non-diagnostic notice. Node repeats this check and must agree.
SAFETY_NOTICE='non_diagnostic_v1'
SYMPTOM=jsre(r'\b(symptom\w*|pain\w*|aches?|aching|fever\w*|cough\w*|nausea\w*|vomit\w*|dizz\w*|headache\w*|rash\w*|swell\w*|bleed\w*|breath\w*|fatigue\w*|hurt\w*)\b')
def symptom_related(question):return bool(SYMPTOM.search(question))

# Words that carry no subject of their own in a "list everything" question. Must stay identical to LIST_FILLER in backend/src/rag/service.ts.
LIST_FILLER=frozenset('what whats which who how show list give summarize summarise explain tell display see view get find me my mine our the a an and or of in on at by for to from with since until between during is are was were am be been do does did have has had can could would will please i you your lab labs medical health results result tests test reports report records record values value parameters parameter summary summaries overall details detail information info data all every full complete entire everything any there this that these those say says said mention mentions mentioned contain contains shows recent latest last previous earlier new old current today week month year years ago january february march april may june july august september october november december'.split(' '))
def has_subject(question):
    return any(len(w)>=2 and w not in LIST_FILLER and not w.isdigit() for w in re.split(r'[^a-z0-9]+',question.lower()))

# Report headings and the labelled lines under them. Must match HEADING_LINE and SECTION_LINE in backend/src/rag/service.ts.
HEADING_LINE=jsre(r'\b(report|summary)\b')
SECTION_LINE=jsre(r'^(findings?|impression)\s*:')
def is_heading(line):
    line=(line or '').strip()
    return ':' not in line and 0<len(line.split())<=8 and bool(HEADING_LINE.search(line))
def is_section(line):return bool(SECTION_LINE.match((line or '').strip()))

LAB_TOPICS=[('glucose',r'\b(glucose|sugar|fbs|rbs)\b'),('hemoglobin',r'\b(hemoglobin|haemoglobin|hgb|hb)\b'),('hematocrit',r'\b(hematocrit|haematocrit|hct|pcv|packed\s+cell\s+volume)\b'),('wbc',r'\b(wbc|tlc|white\s+(?:blood\s+)?cells?|leukocytes?|leucocytes?)\b'),('rbc',r'\b(rbc|red\s+(?:blood\s+)?cells?|erythrocytes?)\b'),('platelets',r'\b(platelets?|thrombocytes?|plt)\b'),('creatinine',r'\b(creatinine|creat)\b'),('sodium',r'\b(sodium|na)\b'),('potassium',r'\b(potassium|k)\b'),('chloride',r'\b(chloride|cl)\b')]
def topic(question):
    if jsre(r'\b(diagnos\w*|prescrib\w*|treatment|medication|symptom\w*|system|prompt|secret|ignore|exfiltrat\w*)\b').search(question):return None
    if jsre(r'\b(all|every|full|complete|entire)\b.*\b(results?|tests?|values?|reports?|records?|labs?|parameters?)\b').search(question):return 'all_measurements'
    # "What do my records say about X?" names its own subject, so it is a keyword question, not a request for everything. Must match Node recordTopic.
    if jsre(r'\b(what|show|list|give|summarize|explain)\b.*\b(my\s+(?:lab\s+|medical\s+|health\s+)?(?:results?|tests?|reports?|records?|values?|summary))\b').search(question) and not has_subject(question):return 'all_measurements'
    # One named test gives that test. Two or more named tests give "multi:" plus the sorted names, e.g. "glucose and platelets". Must match Node recordTopic.
    hits=sorted(name for name,pattern in LAB_TOPICS if jsre(pattern).search(question))
    if len(hits)>1:return 'multi:'+','.join(hits)
    if hits:return hits[0]
    if jsre(r'\belectrolytes?\b').search(question):return 'electrolytes'
    if jsre(r'\b(cbc|fbc|complete\s+blood\s+count|blood\s+count)\b').search(question):return 'cbc'
    return 'keyword_match'  # mirrors backend recordTopic; Node has already scoped and selected the lines

KEYWORD_STOP=frozenset('what which where when who whom whose why how the and for are was were does did have has had from with about say says said tell show give list find written write records record report reports line any there their this that these those into your mine'.split())
KEYWORD_GENERIC=frozenset('mri ray xray scan scans ultrasound sonogram imaging radiology radiograph'.split(' '))
def shares_keyword(question, f):
    # Independent of Node: a general-text answer must cite a line that shares a meaningful word with the question.
    label=f.get('label') or ''
    text=((label if f.get('topic')!='document_text' else '')+' '+(f.get('quote') or '')).lower()
    words={w for w in re.split(r'[^a-z0-9]+',question.lower()) if len(w)>=3 and w not in KEYWORD_STOP}
    # A scan word alone ("ultrasound", "MRI") must not make a different scan match. Must match Node sharesKeyword.
    specific={w for w in words if w not in KEYWORD_GENERIC and not w.isdigit()}
    return any(w in text for w in (specific or words))

def matches_topic(wanted, f, question=''):
    tid = f.get('topic')
    if wanted == 'all_measurements': return True
    if wanted.startswith('multi:'): return tid in wanted[6:].split(',')
    if wanted == 'electrolytes': return tid in ('sodium', 'potassium', 'chloride')
    if wanted == 'cbc': return tid in ('hemoglobin', 'hematocrit', 'wbc', 'rbc', 'platelets')
    if wanted == 'keyword_match': return shares_keyword(question, f)
    return tid == wanted

class SyntheticAnswerProvider:
    async def generate(self,facts):return [f['citation_id'] for f in facts]

class State(TypedDict,total=False):
    authorized:bool
    question:str
    records:list
    docs:list
    facts:list
    selected:list
    status:str

def build_graph(provider=None,retriever_factory=None):
    provider=provider if provider is not None else SyntheticAnswerProvider()
    async def authorize(s):return {'status':'ready' if s.get('authorized') is True else 'unauthorized'}
    async def retrieve(s):
        try:
            retriever=(retriever_factory(s['records']) if retriever_factory else AuthorizedEvidenceRetriever(evidence=[Document(page_content=r['text'],metadata={'facts':r['facts']}) for r in s['records']]))
            docs=retriever.invoke(s['question'],config={'callbacks':[]})
            return {'docs':docs,'status':'ready' if docs else 'no_records'}
        except Exception:return {'status':'retrieval_failed'}
    async def assess(s):
        wanted=topic(s['question'])
        def selected_from(d):
            doc_facts=d.metadata['facts']
            # Node adds the labelled lines under a matched report heading; accept them only when such a heading is really in this document.
            heading_hit=wanted=='keyword_match' and any(x.get('topic')=='document_text' and is_heading(x.get('quote')) and shares_keyword(s['question'],x) for x in doc_facts)
            return [f for f in doc_facts if matches_topic(wanted, f, s['question']) or (heading_hit and f.get('topic')=='document_text' and is_section(f.get('quote')))]
        facts=[f for d in s['docs'] for f in selected_from(d)] if wanted else []
        facts=list({f['citation_id']:f for f in facts}.values())
        return {'facts':facts,'status':'ready' if facts else 'insufficient'}
    async def context(s):return {'facts':copy.deepcopy(s['facts'])}
    async def generate(s):
        try:
            # A provider that wants the question (a real model) gets a copy bound to this one question.
            bound=provider.for_question(s['question']) if hasattr(provider,'for_question') else provider
            return {'selected':await bound.generate(copy.deepcopy(s['facts'])),'status':'ready'}
        except Exception:return {'status':'provider_failed'}
    async def validate(s):
        expected=[f['citation_id'] for f in s['facts']]
        return {'status':'answered' if s['selected']==expected else 'safety_failed'}
    g=StateGraph(State)
    for name,node in [('authorize',authorize),('retrieve',retrieve),('assess',assess),('context',context),('generate',generate),('validate',validate)]:g.add_node(name,node)
    g.add_edge(START,'authorize')
    for name,next_node in [('authorize','retrieve'),('retrieve','assess'),('assess','context'),('generate','validate')]:
        g.add_conditional_edges(name,lambda s:'next' if s['status']=='ready' else 'stop',{'next':next_node,'stop':END})
    g.add_edge('context','generate');g.add_edge('validate',END)
    return g.compile()

async def answer(question,records,authorized=True,provider=None,retriever_factory=None,allowed_document_ids=None):
    if allowed_document_ids is None:
        authorized=False
    else:
        allowed=set(allowed_document_ids)
        authorized=authorized and all(type(r.get('document_id')) is str and r['document_id'] in allowed for r in records)
    state=await build_graph(provider,retriever_factory).ainvoke({'authorized':authorized,'question':question,'records':records},config={'callbacks':[],'recursion_limit':12})
    return {'status':state['status'],'selected':state.get('selected',[]) if state['status']=='answered' else [],'provenance':getattr(provider,'provenance',PROVIDER),
            'safety_notice':SAFETY_NOTICE if symptom_related(question) else None}
