"""Start a refresh from the live schedule when it is newer than the committed one.

usage: python backend/use_published_schedule.py <downloaded matches.json> <committed matches.json>
A missing, broken or older download leaves the committed file untouched, so a schedule
committed by hand still wins over what the site was showing before it.
"""
import json
import shutil
import sys
from datetime import datetime


def updated_at(path):
    """When a schedule was built, or None if the file is not a schedule with games."""
    try:
        with open(path, encoding='utf-8') as handle:
            data = json.load(handle)
        if not any(group['matches'] for group in data['groups']):
            return None
        stamp = datetime.fromisoformat(data['last_update'].replace('Z', '+00:00'))
        return stamp if stamp.tzinfo else None
    except (OSError, ValueError, KeyError, TypeError, AttributeError):
        return None


def use_published(published, committed):
    live, local = updated_at(published), updated_at(committed)
    if live is None or (local is not None and live <= local):
        return False
    shutil.copyfile(published, committed)
    return True


if __name__ == '__main__':
    print('Starting from the', 'published' if use_published(*sys.argv[1:3]) else 'committed', 'matches.json')
