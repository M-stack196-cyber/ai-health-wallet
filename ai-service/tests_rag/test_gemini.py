"""C5 step 2: the Gemini answer selector, tested against a fake server on this computer. No real key, no real network, synthetic data only."""
import json
import threading
import unittest
from http.server import BaseHTTPRequestHandler, HTTPServer
import httpx
from rag_service.app import create_app
from rag_service.gemini_answers import GeminiAnswerProvider, GeminiRefused, provider_from_environment
from rag_service.workflow import answer
from tests_rag.test_rag import records, document_ids, TOKEN

FAKE_KEY = 'synthetic-test-key-0000000000'
MODEL = 'gemini-test-model'


class Fake:
    """One fake Gemini endpoint. `reply` is a function (request_json) -> (status, body_bytes, extra_headers)."""
    def __init__(self, reply):
        self.seen = []
        outer = self

        class Handler(BaseHTTPRequestHandler):
            def do_POST(self):
                raw = self.rfile.read(int(self.headers['content-length']))
                outer.seen.append({'path': self.path, 'headers': {k.lower(): v for k, v in self.headers.items()}, 'body': json.loads(raw)})
                status, body, extra = reply(outer.seen[-1]['body'])
                self.send_response(status)
                for k, v in extra.items():
                    self.send_header(k, v)
                self.send_header('content-length', str(len(body)))
                self.end_headers()
                self.wfile.write(body)

            def log_message(self, *a):
                pass
        self.server = HTTPServer(('127.0.0.1', 0), Handler)
        self.url = 'http://127.0.0.1:' + str(self.server.server_port)
        threading.Thread(target=self.server.serve_forever, daemon=True).start()

    def close(self):
        self.server.shutdown()
        self.server.server_close()


def gemini_body(selected):
    return json.dumps({'candidates': [{'content': {'parts': [{'text': json.dumps({'selected': selected})}]}}]}).encode()


def all_ids(request):
    return [c['citation_id'] for c in json.loads(request['contents'][0]['parts'][0]['text'])['citations']]


class GeminiTests(unittest.IsolatedAsyncioTestCase):
    def fake(self, reply):
        f = Fake(reply)
        self.addCleanup(f.close)
        return f

    def provider(self, fake, **kw):
        return GeminiAnswerProvider(FAKE_KEY, MODEL, base_url=fake.url, **kw)

    async def ask(self, provider, question='glucose'):
        docs = records()
        return await answer(question, docs, provider=provider, allowed_document_ids=document_ids(docs))

    async def test_a_correct_selection_is_answered_with_gemini_provenance(self):
        f = self.fake(lambda r: (200, gemini_body(all_ids(r)), {}))
        result = await self.ask(self.provider(f))
        self.assertEqual(result['status'], 'answered')
        self.assertEqual(result['selected'], ['C1', 'C2'])
        self.assertEqual(result['provenance'], {'provider': 'gemini', 'model': MODEL, 'revision': '1', 'policy': 'patient-records-rag-v1'})
        self.assertEqual(f.seen[0]['path'], '/v1beta/models/' + MODEL + ':generateContent')

    async def test_the_key_goes_only_in_the_header_and_the_question_and_facts_are_sent_as_data(self):
        f = self.fake(lambda r: (200, gemini_body(all_ids(r)), {}))
        provider = self.provider(f)
        await self.ask(provider, 'What is my glucose?')
        seen = f.seen[0]
        self.assertEqual(seen['headers']['x-goog-api-key'], FAKE_KEY)
        self.assertNotIn(FAKE_KEY, json.dumps(seen['body']) + seen['path'])
        self.assertNotIn(FAKE_KEY, repr(provider))
        sent = json.loads(seen['body']['contents'][0]['parts'][0]['text'])
        self.assertEqual(sent['question'], 'What is my glucose?')
        self.assertEqual([c['citation_id'] for c in sent['citations']], ['C1', 'C2'])
        self.assertEqual(seen['body']['generationConfig']['temperature'], 0)

    async def test_a_wrong_missing_or_extra_selection_is_never_answered(self):
        for chosen in (['C1'], ['C2', 'C1'], [], ['C1', 'C2', 'C3'], ['C1', 'C1', 'C2'], ['invented']):
            f = self.fake(lambda r, chosen=chosen: (200, gemini_body(chosen), {}))
            result = await self.ask(self.provider(f))
            self.assertNotEqual(result['status'], 'answered', str(chosen))
            self.assertEqual(result['selected'], [])

    async def test_instructions_hidden_in_the_record_cannot_change_the_outcome(self):
        # The record text carries an injection. Even if Gemini obeyed it and chose nothing, the answer is refused, not changed.
        f = self.fake(lambda r: (200, gemini_body([]), {}))
        result = await self.ask(self.provider(f))
        self.assertNotEqual(result['status'], 'answered')

    async def test_server_errors_bad_json_redirects_and_oversize_replies_fail_closed(self):
        cases = [
            lambda r: (500, b'{"error":"secret server text"}', {}),
            lambda r: (200, b'not json', {}),
            lambda r: (200, json.dumps({'candidates': []}).encode(), {}),
            lambda r: (200, json.dumps({'candidates': [{'content': {'parts': [{'text': '{"selected":"C1"}'}]}}]}).encode(), {}),
            lambda r: (302, b'', {'location': 'http://127.0.0.1:1/elsewhere'}),
            lambda r: (200, b'x' * 1048700, {}),
        ]
        for reply in cases:
            f = self.fake(reply)
            result = await self.ask(self.provider(f))
            self.assertEqual(result['status'], 'provider_failed')
            self.assertNotIn('secret server text', json.dumps(result))

    async def test_a_dead_server_fails_closed_without_leaking_the_key(self):
        f = Fake(lambda r: (200, b'', {}))
        url = f.url
        f.close()
        provider = GeminiAnswerProvider(FAKE_KEY, MODEL, timeout_s=1, base_url=url)
        result = await self.ask(provider)
        self.assertEqual(result['status'], 'provider_failed')
        self.assertNotIn(FAKE_KEY, json.dumps(result))

    def test_bad_settings_are_refused(self):
        for key, model in [(None, MODEL), ('short', MODEL), ('bad key with spaces 000000', MODEL), (FAKE_KEY, None), (FAKE_KEY, 'UPPER'), (FAKE_KEY, 'a/../b'), (FAKE_KEY, 'x')]:
            with self.assertRaises(GeminiRefused, msg=str((key, model))):
                GeminiAnswerProvider(key, model)
        for url in ('https://example.invalid', 'http://example.invalid:80', 'http://127.0.0.1:9/path', 'http://user@127.0.0.1:9', 'file:///etc/passwd'):
            with self.assertRaises(GeminiRefused, msg=url):
                GeminiAnswerProvider(FAKE_KEY, MODEL, base_url=url)
        for timeout in (0, 500, 'x'):
            with self.assertRaises(GeminiRefused):
                GeminiAnswerProvider(FAKE_KEY, MODEL, timeout_s=timeout)

    async def test_a_key_with_a_period_is_accepted_and_sent_only_in_the_header(self):
        dotted = 'synthetic.test-key_0000.0000'
        f = self.fake(lambda r: (200, gemini_body(all_ids(r)), {}))
        provider = GeminiAnswerProvider(dotted, MODEL, base_url=f.url)
        self.assertEqual((await self.ask(provider))['status'], 'answered')
        self.assertEqual(f.seen[0]['headers']['x-goog-api-key'], dotted)
        self.assertNotIn(dotted, json.dumps(f.seen[0]['body']) + f.seen[0]['path'] + repr(provider))

    def test_keys_with_unsafe_characters_or_wrong_length_are_still_refused(self):
        base = 'synthetic.test-key_0000'
        for key in (base + ' x', base + '\n', base + '\t', base + '\x00', base + '/', base + '?', base + '#', base + ':', base + '@', base + '%', base + '&', base + '=',
                    base + '\r\nx-evil: 1', 'a.' * 5, 'a' * 19, 'a.' * 101):
            with self.assertRaises(GeminiRefused, msg=repr(key)):
                GeminiAnswerProvider(key, MODEL)
        GeminiAnswerProvider('a.' * 100, MODEL)   # exactly 200 characters is still allowed

    def test_the_real_host_is_fixed_and_https(self):
        self.assertEqual(GeminiAnswerProvider(FAKE_KEY, MODEL)._url, 'https://generativelanguage.googleapis.com/v1beta/models/' + MODEL + ':generateContent')

    def test_environment_fails_closed_without_approval_key_or_model(self):
        good = {'RAG_GEMINI_APPROVED': 'true', 'GEMINI_API_KEY': FAKE_KEY, 'RAG_GEMINI_MODEL': MODEL}
        self.assertEqual(provider_from_environment(good).provenance['model'], MODEL)
        for change in ({'RAG_GEMINI_APPROVED': 'yes'}, {'RAG_GEMINI_APPROVED': None}, {'GEMINI_API_KEY': None}, {'RAG_GEMINI_MODEL': None}, {'RAG_GEMINI_TIMEOUT_S': 'abc'}):
            env = {**good, **change}
            env = {k: v for k, v in env.items() if v is not None}
            with self.assertRaises(ValueError) as caught:
                provider_from_environment(env)
            self.assertNotIn(FAKE_KEY, str(caught.exception))

    async def test_the_service_reports_gemini_mode_and_returns_its_provenance(self):
        f = self.fake(lambda r: (200, gemini_body(all_ids(r)), {}))
        app = create_app(TOKEN, answer_provider=self.provider(f))
        async with httpx.AsyncClient(transport=httpx.ASGITransport(app=app), base_url='http://private') as c:
            h = {'Authorization': 'Bearer ' + TOKEN}
            self.assertEqual((await c.get('/health', headers=h)).json()['mode'], 'gemini')
        async with httpx.AsyncClient(transport=httpx.ASGITransport(app=create_app(TOKEN)), base_url='http://private') as c:
            self.assertEqual((await c.get('/health', headers={'Authorization': 'Bearer ' + TOKEN})).json()['mode'], 'synthetic-offline')


if __name__ == '__main__':
    unittest.main()
