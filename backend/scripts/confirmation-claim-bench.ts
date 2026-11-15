/**
 * Optional claim latency bench — superseded by the 40-agent load gate.
 *
 * Run:
 *   API_BASE=http://127.0.0.1:5001 npx ts-node -r tsconfig-paths/register scripts/confirmation-load-40.ts
 *
 * See also: docs/confirmation-pool-budget.md
 */
console.log(
  [
    'confirmation-claim-bench → use confirmation-load-40.ts',
    'Pass gates: dual-claim / lost outcomes / mutation dedupe / 5xx / p95 / phone affinity',
    'Tenant: wms-demo only',
  ].join('\n'),
)
process.exit(0)
