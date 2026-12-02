"""Explicit, checksum-bound acceptance of reviewed source recovery, never resource failures."""

from datetime import datetime
import hashlib
import json
from pathlib import Path
import re


def manifest():
    return json.loads(Path(__file__).with_name('calendar-reviews.json').read_text(encoding='utf-8'))


def report_sha(report):
    # Status downloads append worker state; the underlying completed report is unchanged.
    original = {key: value for key, value in report.items() if key != 'observer_status'}
    return hashlib.sha256(json.dumps(original, ensure_ascii=False, indent=2).encode()).hexdigest()


def nbs_recovery(report, raw_report_sha):
    """Return the receipt digest only for a reviewed timeout followed by a successful sync."""
    entry = manifest().get(report['id'], {})
    if entry.get('decision') != 'accepted_after_nbs_recovery':
        return None
    receipt = entry.get('receipt')
    expected_sha = entry.get('report_sha256')
    if not isinstance(receipt, dict) or report_sha(report) != expected_sha:
        return None
    if raw_report_sha is not None and raw_report_sha != expected_sha:
        return None
    # The collector wrote json.dumps with default separators, field order and no final newline.
    digest = hashlib.sha256(json.dumps(receipt).encode()).hexdigest()
    if (digest != entry.get('review_sha256') or receipt.get('release_id') != report['id']
            or receipt.get('original_report_sha256') != entry['report_sha256']
            or receipt.get('running_release_matches') is not True):
        return None
    source, events = receipt['nbs'], receipt['events']
    inspected = datetime.fromisoformat(receipt['inspected_at'])
    if (report['calendar']['nbs']['latest'].get('error') == '读取官方日程超时'
            and source['id'] == 'nbs' and source['error'] == ''
            and datetime.fromisoformat(report['finished_at']).timestamp()
            < source['last_success'] == source['last_attempt'] <= inspected.timestamp()
            and source['count'] == events['rows'] > 0
            and source['coverage_end'] == events['coverage_end'] >= inspected.date().isoformat()):
        return digest
    return None


def followup_accepted(entry, review, started, finished, inspected):
    scope = entry.get('followup_scope', 'all_after_observation')
    snapshots = review.get('original_trendradar', {}).get('expected_by_cycle')
    dynamic = snapshots is not None
    if scope == 'all_after_observation' and not dynamic:
        return review.get('followup_cycles', 0) >= 2 and review.get('followup_source_failures') == []
    if scope not in ('first_two_after_observation', 'all_after_observation'):
        return False

    # Opt-in per reviewed release; older approvals keep their original scope.
    expected = entry.get('expected_sources', [])
    if not dynamic and (len(expected) != 9 or not all(isinstance(s, str) and s for s in expected)
            or len(set(expected)) != 9 or set(review.get('source_latest', {})) != set(expected)):
        return False
    cycles = review.get('cycles', [])
    if not cycles or any(not isinstance(c, dict) or type(c.get('at')) is not int
                         or not started <= c['at'] <= inspected for c in cycles):
        return False
    cycles = sorted(cycles, key=lambda c: c['at'])
    if len({c['at'] for c in cycles}) != len(cycles):
        return False
    observed = [c for c in cycles if c['at'] <= finished]
    followup = [c for c in cycles if c['at'] > finished]
    if (len(observed) != review.get('observation_cycles')
            or len(followup) != review.get('followup_cycles') or len(followup) < 2):
        return False
    window = followup[:2] if scope == 'first_two_after_observation' else followup
    for cycle in observed + window:
        if dynamic:
            expected = cycle.get('expected_sources')
            if not isinstance(expected, list) or len(set(expected)) != len(expected):
                return False
            if cycle['at'] <= finished and expected != snapshots.get(str(cycle['at'])):
                return False
        sources = cycle.get('sources', [])
        if (len(sources) != len(expected) or any(not isinstance(s, dict) for s in sources)
                or {s.get('platform_id') for s in sources} != set(expected)
                or any(s.get('status') not in ('success', 'failed') for s in sources)):
            return False
    # Later failures stay in the checksum-bound diagnostic and operational tracking.
    return all(s['status'] == 'success' for c in window for s in c['sources'])


def accepted(report, raw):
    if not raw:
        return False
    entry = manifest().get(report.get('id'), {})
    if (entry.get('decision') != 'accepted_with_recovered_source_failures'
            or report_sha(report) != entry.get('report_sha256')
            or hashlib.sha256(raw).hexdigest() != entry.get('review_sha256')):
        return False
    review = json.loads(raw)
    failures = review.get('observation_source_failures', [])
    latest = review.get('source_latest', {})
    trend = report.get('trendradar', {})
    if trend.get('missing_databases') or trend.get('incomplete_databases'):
        return False
    started = datetime.fromisoformat(report['observation_started']).timestamp()
    finished = datetime.fromisoformat(report['finished_at']).timestamp()
    inspected = datetime.fromisoformat(review['inspected_at']).timestamp()
    if 'expected_by_cycle' in trend:
        if review.get('original_trendradar') != trend or not review.get('cycles'):
            return False
        last = max(review['cycles'], key=lambda c: c['at'])
        ids = last.get('expected_sources')
        if not isinstance(ids, list) or sorted(s['platform_id'] for s in last['sources']) != sorted(ids):
            return False
        latest = {s: latest[s] for s in ids if s in latest}
        latest_complete = len(latest) == len(ids)
    else:
        latest_complete = len(latest) == 9  # Previously signed reports used the fixed nine-source baseline.
    return (review.get('id') == entry.get('review_id') and review.get('release_id') == report['id']
            and review.get('original_report_sha256') == entry['report_sha256']
            and review.get('status') == 'completed_for_review' and not review.get('failure')
            and review.get('active_release') == review.get('observed_release') == report['deployment']['release']
            and review.get('missing_databases') == [] and review.get('original_counts_match') is True
            and review.get('observation_cycles') == trend.get('cycles')
            and review.get('observation_cycles_with_incomplete_sources') == []
            and 0 < len(failures) == trend.get('source_failures')
            and all(f.get('latest_success') is True and (f.get('first_later_success') or {}).get('status') == 'success'
                    and 0 < f['first_later_success']['at']-f['at'] <= 1800 for f in failures)
            and followup_accepted(entry, review, started, finished, inspected)
            and latest_complete and all(s.get('status') == 'success' and finished < s.get('at', 0) <= inspected
                                       and inspected-s['at'] <= 3600 for s in latest.values())
            and trend.get('polls', 0) > 0 and trend.get('poll_failures') == 0
            and 0 <= finished-trend.get('last_import', 0) <= 180
            and trend.get('html_mtime', 0) >= max((c['at'] for c in review.get('cycles', [])
                                                 if c['at'] <= finished), default=finished))


def load(report, backups):
    entry = manifest().get(report.get('id'))
    if entry is None or entry.get('decision') == 'accepted_after_nbs_recovery':
        return None
    review_id = entry['review_id']
    if not re.fullmatch(r'calendar-observation-review-\d{8}T\d{6}Z-[a-f0-9]{8}', review_id):
        raise RuntimeError('Invalid source review identity')
    raw = (backups/review_id/'report.json').read_bytes()
    if not accepted(report, raw):
        raise RuntimeError('Reviewed source evidence no longer matches the accepted records')
    return raw
