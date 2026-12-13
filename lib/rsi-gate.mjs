// Offline rubric coverage gate applied to a recorded replay criteria snapshot.
import assert from 'node:assert/strict';

export function coverageGate(replay) {
  const criteria = replay?.criteria;
  assert(Array.isArray(criteria) && criteria.length > 0, 'Replay criteria required');
  const verified = criteria.filter(c => c.status === 'verified').map(c => c.criterion_id);
  const unverified = criteria.filter(c => c.status !== 'verified').map(c => c.criterion_id);
  const failed = criteria.filter(c => c.status === 'verified' && typeof c.score === 'number' && c.score < 1).map(c => c.criterion_id);
  return {
    total: criteria.length,
    verifiedCount: verified.length,
    unverifiedCount: unverified.length,
    verified,
    unverified,
    failed,
    legacyStatus: replay.status ?? null,
    legacyScore: replay.score ?? null,
    // Proposed gate: all required criteria must be exercised and pass; unverified items block auto-pass.
    pass: unverified.length === 0 && failed.length === 0,
    verdict: unverified.length > 0 ? 'BLOCKED_UNVERIFIED' : failed.length > 0 ? 'REJECT' : 'PASS'
  };
}
