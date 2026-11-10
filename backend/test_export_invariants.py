"""Export gate: a schedule that breaks these never replaces the published one.

CI: `python backend/scrape_and_export.py --pending-only`, then
`EXPORT_PATH=frontend/public/matches.json.pending python -m unittest discover -s backend -p test_export_invariants.py`.
"""
import json
import os
import unittest
from collections import defaultdict
from datetime import datetime

from app.broadcast_policy import LINEAR_CHANNELS
from app.normalizer import clean_team_name_for_matching, is_generic_placeholder_team, is_unresolved_team


def find_violations(payload):
    matches = [m for group in payload.get('groups', []) for m in group.get('matches', [])]
    problems = []
    by_url, by_identity, by_channel = defaultdict(list), defaultdict(list), defaultdict(list)
    for m in matches:
        label = f"{m.get('home_team')} x {m.get('away_team')} {m.get('kickoff_time')}"
        if any(is_unresolved_team(m.get(k) or '') or is_generic_placeholder_team(m.get(k) or '') for k in ('home_team', 'away_team')):
            problems.append(f'placeholder team: {label}')
        if m.get('kickoff_source_url'):
            by_url[m['kickoff_source_url']].append(label)
        teams = tuple(sorted(clean_team_name_for_matching(m.get(k) or '') for k in ('home_team', 'away_team')))
        by_identity[(teams, m.get('sport'), m.get('gender'), m.get('squad'), str(m.get('kickoff_time'))[:10])].append(label)
        for channel in m.get('channels', []):
            if channel in LINEAR_CHANNELS:
                by_channel[channel].append((datetime.fromisoformat(m['kickoff_time']), label))
    problems += [f'shared fixture page {url}: {labels}' for url, labels in by_url.items() if len(labels) > 1]
    problems += [f'indistinguishable fixtures: {labels}' for labels in by_identity.values() if len(labels) > 1]
    # Same window broadcast_policy enforces: one linear channel, one fixture per kickoff slot.
    for channel, rows in by_channel.items():
        rows.sort(key=lambda row: row[0])
        problems += [f'{channel} overlaps: {a[1]} / {b[1]}' for a, b in zip(rows, rows[1:])
                     if (b[0] - a[0]).total_seconds() < 15 * 60]
    return problems


def row(home='Shakhtar Donetsk', away='Sporting', time='2026-11-03T17:45:00+00:00', **extra):
    return {**dict(home_team=home, away_team=away, kickoff_time=time, sport='Futebol', gender='Masculino', squad=None,
                   channels=['SPORT TV 5'], kickoff_source_url=f'https://www.zerozero.pt/jogo/x/{home}{time}'), **extra}


class ExportInvariantTests(unittest.TestCase):
    def check(self, *matches):
        return find_violations({'groups': [{'date': '2026-11-03', 'matches': list(matches)}]})

    def test_youth_and_senior_fixtures_of_the_same_clubs_pass(self):
        youth = row(time='2026-11-03T12:00:00+00:00', channels=['DAZN 1'])
        youth['squad'] = 'Sub-19'
        self.assertEqual(self.check(youth, row()), [])

    def test_each_invariant_is_enforced(self):
        same_page = row(channels=['DAZN 1'])
        self.assertTrue(any('shared fixture page' in p for p in self.check(row(), same_page)))
        twin = row(time='2026-11-03T12:00:00+00:00', channels=['DAZN 1'])
        self.assertTrue(any('indistinguishable' in p for p in self.check(row(), twin)))
        clash = row('Benfica', 'Alverca')
        self.assertTrue(any('SPORT TV 5 overlaps' in p for p in self.check(row(), clash)))
        self.assertTrue(any('placeholder' in p for p in self.check(row('W45', 'W46'))))

    def test_pending_export(self):
        path = os.environ.get('EXPORT_PATH')
        if not path:
            self.skipTest('EXPORT_PATH not set')
        with open(path, encoding='utf-8') as handle:
            self.assertEqual(find_violations(json.load(handle)), [])


if __name__ == '__main__':
    unittest.main()
