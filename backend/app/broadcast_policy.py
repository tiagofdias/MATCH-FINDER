"""Fail closed: an aggregator EPG alone cannot establish a broadcaster.

A broadcaster's own guide (DAZN, RTP) outranks the zerozero listing for its
own channels. Where that guide is unavailable, zerozero keeps today's rule.
"""
import logging
import re
from collections import Counter, defaultdict
from app.normalizer import normalize_channel_name, EPG_CHANNELS

logger = logging.getLogger(__name__)

# Channel family -> sources that are that broadcaster's own schedule.
OWN_GUIDES = {'DAZN': {'dazn'}, 'RTP': {'rtp', 'rtp_youtube'}}
# Guides that only say "on DAZN", not which numbered channel.
FAMILY_ONLY_SOURCES = {'dazn'}
LINEAR_CHANNELS = EPG_CHANNELS | {'Sporting TV', 'Porto Canal'}


def channel_family(channel):
    return next((family for family in OWN_GUIDES if (channel or '').upper().startswith(family)), None)


def _numbered(channel):
    return bool(re.search(r'\d+$', channel or ''))


def _day(value):
    return str(value)[:10] if value else None


def review_claims(matches, claims):
    fixtures = {match.id: match for match in matches}
    eligible = {key for key, match in fixtures.items() if match.kickoff_verified and match.classification_verified and match.kickoff_source_url}
    for claim in claims:
        if claim.get('channel'):
            claim['channel'] = normalize_channel_name(claim['channel'])
    accepted_claims = [claim for claim in claims if claim['status'] == 'accepted']
    listing = {(claim.get('fixture_id'), claim['channel']) for claim in accepted_claims
               if claim.get('fixture_id') in eligible and claim['source'] == 'zerozero'}
    epg = {(claim.get('fixture_id'), claim['channel']) for claim in accepted_claims if claim['source'] == 'xmltv'}
    # Days on which each broadcaster's own guide actually returned listings.
    coverage = defaultdict(set)
    for claim in claims:
        family = channel_family(claim.get('channel'))
        if family and claim['source'] in OWN_GUIDES[family]:
            coverage[family].add(_day(claim.get('broadcast_start')))
    own = defaultdict(set)  # (fixture, family) -> channels in the broadcaster's own guide
    for claim in accepted_claims:
        family = channel_family(claim['channel'])
        if family and claim['source'] in OWN_GUIDES[family] and claim.get('fixture_id') in eligible:
            own[(claim['fixture_id'], family)].add(claim['channel'])

    guide_backed = set()  # (fixture, channel) confirmed by the broadcaster's own guide
    for claim in accepted_claims:
        key = (claim.get('fixture_id'), claim['channel'])
        family = channel_family(claim['channel'])
        listed = own.get((key[0], family), set())
        if key[0] not in eligible:
            claim['status'] = 'unverified_fixture'
        elif claim['source'] == 'zerozero':
            numbered = {channel for channel in listed if _numbered(channel)}
            if claim['channel'] in listed or (listed and not numbered):
                claim['verification'] = 'confirmed'
                guide_backed.add(key)
            elif numbered:
                claim['status'] = 'superseded_by_broadcaster'
            elif key in epg:
                claim['verification'] = 'confirmed'
            elif family and _day(fixtures[key[0]].kickoff_time.isoformat()) not in coverage[family]:
                claim['verification'] = 'fixture_listing'  # Guide unavailable: today's rule.
            else:
                claim['verification'] = 'single_source'
        elif claim['source'] in FAMILY_ONLY_SOURCES and any(
                channel_family(channel) == family for fixture, channel in listing if fixture == key[0]):
            # "On DAZN" corroborates zerozero's numbered DAZN channel; it is not a second channel.
            claim['status'] = 'corroborates_listing'
        elif claim['source'] in ('dazn', 'rtp', 'rtp_youtube', 'youtube'):
            claim['verification'] = 'official_broadcaster'
            guide_backed.add(key)
        elif claim['source'] == 'xmltv' and key in listing:
            claim['verification'] = 'corroborated_epg'
        else:
            claim['status'] = 'uncorroborated_broadcast'

    # A linear TV channel cannot simultaneously carry two different fixtures.
    # Keep the one the broadcaster's own guide confirms; otherwise keep neither.
    by_channel = defaultdict(set)
    for claim in claims:
        if claim['status'] == 'accepted' and claim['channel'] in LINEAR_CHANNELS:
            by_channel[claim['channel']].add(claim['fixture_id'])
    disputed = set()
    for channel, ids in by_channel.items():
        ordered = sorted((fixtures[key] for key in ids), key=lambda match: match.kickoff_time)
        for first, second in zip(ordered, ordered[1:]):
            if abs((first.kickoff_time - second.kickoff_time).total_seconds()) < 15 * 60:
                pair = ((first.id, channel), (second.id, channel))
                backed = [key in guide_backed for key in pair]
                disputed.update(key for key, ok in zip(pair, backed) if not ok or all(backed))
    for claim in claims:
        if claim['status'] == 'accepted' and (claim.get('fixture_id'), claim['channel']) in disputed:
            claim['status'] = 'conflicting_channel_schedule'

    accepted = defaultdict(set)
    for claim in claims:
        if claim['status'] == 'accepted':
            accepted[claim['fixture_id']].add(claim['channel'])
    counts = Counter(claim.get('verification') or 'none' for claim in claims if claim['status'] == 'accepted')
    logger.info('Broadcast claims: %s', ', '.join(f'{key}={value}' for key, value in sorted(counts.items())))
    return accepted
