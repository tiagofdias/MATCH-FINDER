import json
import tempfile
import unittest
from pathlib import Path

from use_published_schedule import use_published


class PublishedScheduleTests(unittest.TestCase):
    def run_with(self, published):
        def schedule(day):
            return json.dumps({'last_update': f'2026-12-{day}T10:00:00+00:00', 'groups': [{'matches': [{'id': day}]}]})
        with tempfile.TemporaryDirectory() as folder:
            live, local = Path(folder, 'live.json'), Path(folder, 'local.json')
            local.write_text(schedule(20))
            if published is not None:
                live.write_text(schedule(published) if isinstance(published, int) else published)
            return use_published(live, local), json.loads(local.read_text())['groups'][0]['matches'][0]['id']

    def test_only_a_newer_valid_schedule_replaces_the_committed_one(self):
        self.assertEqual(self.run_with(23), (True, 23))
        self.assertEqual(self.run_with(11), (False, 20))
        empty = '{"last_update": "2026-12-24T10:00:00+00:00", "groups": []}'
        for broken in (None, '<html>404</html>', '[]', empty):
            self.assertEqual(self.run_with(broken), (False, 20))


if __name__ == '__main__':
    unittest.main()
