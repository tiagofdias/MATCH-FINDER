import os
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch

from fastapi import FastAPI
from fastapi.testclient import TestClient
from app.accounts import router, connect


class AccountsTest(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.env = patch.dict(os.environ, {"MATCH_FINDER_DB": str(Path(self.temp.name) / 'accounts.sqlite3')})
        self.env.start()
        app = FastAPI()
        app.include_router(router)
        self.client = TestClient(app)
        self.credentials = {"email": "test@example.com", "password": "a-secure-password", "name": "Teste"}

    def tearDown(self):
        self.client.close()
        self.env.stop()
        self.temp.cleanup()

    def test_persistence_privacy_and_logout(self):
        self.assertEqual(self.client.put('/api/account/preferences', json={}).status_code, 401)
        result = self.client.post('/api/account/register', json=self.credentials)
        self.assertEqual(result.status_code, 200)
        self.assertIn('HttpOnly', result.headers['set-cookie'])
        prefs = {"favoriteTeams": ["Benfica"], "hiddenSports": ["Andebol"], "hiddenCompetitions": ["Liga BPI"]}
        self.assertEqual(self.client.put('/api/account/preferences', json=prefs).status_code, 200)
        self.assertEqual(self.client.get('/api/account/me').json()['preferences'], prefs)
        outsider = TestClient(self.client.app)
        self.assertIsNone(outsider.get('/api/account/me').json()['user'])
        outsider.close()
        self.client.delete('/api/account/session')
        self.assertIsNone(self.client.get('/api/account/me').json()['user'])
        self.assertEqual(self.client.post('/api/account/login', json=self.credentials).status_code, 200)
        self.assertEqual(self.client.get('/api/account/me').json()['preferences'], prefs)
        with connect() as db:
            self.assertNotEqual(db.execute('SELECT password FROM users').fetchone()[0], self.credentials['password'])
            self.assertNotIn(self.client.cookies.get('matchfinder_session'), db.execute('SELECT token FROM sessions').fetchone()[0])

    def test_bad_credentials_csrf_and_rate_limit(self):
        self.assertEqual(self.client.post('/api/account/register', json=self.credentials, headers={'Origin': 'https://attacker.example'}).status_code, 403)
        self.client.post('/api/account/register', json=self.credentials)
        self.assertEqual(self.client.put('/api/account/preferences', json={}, headers={'Origin': 'https://attacker.example'}).status_code, 403)
        self.assertEqual(self.client.post('/api/account/register', json=self.credentials).status_code, 409)
        wrong = {**self.credentials, 'password': 'wrong-password'}
        for _ in range(10):
            self.assertEqual(self.client.post('/api/account/login', json=wrong).status_code, 401)
        self.assertEqual(self.client.post('/api/account/login', json=wrong).status_code, 429)

    def test_schedule_survives_restart_with_broadcast_evidence(self):
        from datetime import datetime
        from app.models import MATCHES, Match
        from app.schedule_store import publish, restore
        previous = dict(MATCHES)
        try:
            match = Match('Benfica', 'Alverca', datetime(2026, 11, 2, 20, 15), ['Benfica TV'],
                          competition='Liga Portugal', kickoff_verified=True, classification_verified=True,
                          kickoff_source_url='https://example.test/fixture/1')
            match.broadcast_evidence = [{'source_url': 'https://example.test/btv', 'channel': 'Benfica TV', 'status': 'accepted'}]
            publish([match], match.broadcast_evidence + [{'channel': 'V+ TVI', 'status': 'rejected_programme'}])
            MATCHES.clear()
            self.assertEqual(restore(), 1)
            recovered = next(iter(MATCHES.values()))
            self.assertEqual(recovered.id, match.id)
            self.assertEqual(recovered.kickoff_time, match.kickoff_time)
            self.assertEqual(recovered.broadcast_evidence, match.broadcast_evidence)
            with connect() as db:
                self.assertEqual(db.execute('SELECT COUNT(*) FROM broadcast_claims').fetchone()[0], 2)
        finally:
            MATCHES.clear()
            MATCHES.update(previous)

if __name__ == '__main__':
    unittest.main()
