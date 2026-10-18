/**
 * Optional load bench: p95 /confirmation/next with many pending orders.
 * Usage (manual): DATABASE_URL=... npx ts-node scripts/confirmation-claim-bench.ts
 * Not run in CI by default.
 */
console.log(
  [
    'confirmation-claim-bench',
    'Seed 10k PENDING COD orders + 20 agent sessions, then hammer GET /confirmation/next.',
    'Target: p95 < 100ms (warm DB, SKIP LOCKED path).',
    'Implement against a staging DB when validating multi-agent scale.',
  ].join('\n'),
)
process.exit(0)
