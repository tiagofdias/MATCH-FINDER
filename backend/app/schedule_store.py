"""Persistent, transactional schedule snapshots and source evidence."""
import json
from datetime import datetime, timezone
from app.accounts import connect


def schema(db):
    db.executescript('''
      CREATE TABLE IF NOT EXISTS schedule_snapshots (
        id INTEGER PRIMARY KEY, created_at TEXT NOT NULL, matches TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS broadcast_claims (
        id INTEGER PRIMARY KEY, snapshot_id INTEGER NOT NULL, evidence TEXT NOT NULL);
    ''')


def publish(matches, claims):
    rows = [m.to_dict() for m in matches if m.kickoff_verified and m.classification_verified and m.kickoff_source_url and m.channels]
    with connect() as db:
        schema(db)
        cursor = db.execute('INSERT INTO schedule_snapshots(created_at,matches) VALUES(?,?)',
                            (datetime.now(timezone.utc).isoformat(), json.dumps(rows, ensure_ascii=False)))
        db.executemany('INSERT INTO broadcast_claims(snapshot_id,evidence) VALUES(?,?)',
                       [(cursor.lastrowid, json.dumps(claim, ensure_ascii=False, default=str)) for claim in claims])
        # Keep thirty snapshots with their complete evidence; no unbounded disk growth.
        db.execute('DELETE FROM schedule_snapshots WHERE id NOT IN (SELECT id FROM schedule_snapshots ORDER BY id DESC LIMIT 30)')
        db.execute('DELETE FROM broadcast_claims WHERE snapshot_id NOT IN (SELECT id FROM schedule_snapshots)')


def restore():
    from app.models import MATCHES, Match
    with connect() as db:
        schema(db)
        row = db.execute('SELECT matches,created_at FROM schedule_snapshots ORDER BY id DESC LIMIT 1').fetchone()
    if not row:
        return 0
    from app import models
    models.LAST_UPDATE = datetime.fromisoformat(row['created_at'])
    for item in json.loads(row['matches']):
        match = Match(**{key: value for key, value in item.items() if key not in ('id', 'broadcast_evidence', 'kickoff_time')},
                      kickoff_time=datetime.fromisoformat(item['kickoff_time']).astimezone(timezone.utc).replace(tzinfo=None))
        match.id = item['id']
        match.broadcast_evidence = item.get('broadcast_evidence', [])
        match.match_hash = f"persisted-{match.id}"
        MATCHES[match.match_hash] = match
    return len(MATCHES)
