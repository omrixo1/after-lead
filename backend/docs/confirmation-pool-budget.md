# Confirmation queue — DB connection budget (40 agents)

## Topology

| Role | URL | Notes |
|------|-----|--------|
| Runtime API | `DATABASE_URL` transaction pooler `:6543` + `pgbouncer=true` | Short queries / interactive TXs |
| Migrations / scripts | `DIRECT_URL` session pooler `:5432` | Never for hot path |
| Local `npm run dev:api` | Session pooler, `connection_limit=3` ([`dev-api.cjs`](../scripts/dev-api.cjs)) | Caps local Prisma pool; set `DEV_API_CONNECTION_LIMIT=10` for the 40-agent load gate (hard-capped at 12 — Supabase session `pool_size≈15`, overage → `EMAXCONNSESSION` 5xx) |

Prod example (`.env.example`): `connection_limit=10` per API instance.

## What 40 agents cost

- **SSE**: one long-lived HTTP connection per agent (and optionally one supervisor stream). These are **not** Prisma connections.
- **Heartbeat**: 1 POST / 60 s while an order is on screen → brief pool checkout.
- **Claim / outcome**: interactive TX (SKIP LOCKED + lock writes; status + attempt). Peak Prisma ≈ `min(connection_limit, concurrent_HTTP_handlers)`.

At 40 agents with staggered clicks, expect:

| Resource | Typical | Peak burst |
|----------|---------|------------|
| Prisma (per API instance, `connection_limit=10`) | 2–4 | ≤ 10 |
| SSE sockets | 40 | 40 + supervisors |
| PgBouncer client slots (shared Supabase) | low | claim storms still SKIP LOCKED safe |

## Design rules that protect the pool

1. No session-level `pg_advisory_lock` outside a TX (unsafe with transaction pooler).
2. Soft leases (`expiresAt`, 2 min) + heartbeat renew; cron sweep every ~20 s.
3. Outcome side effects (points, assignments, prepare) run **after** commit.
4. Client polls `/next` only when SSE is down (fallback), not as the primary loop.

## Load test

```bash
DEV_API_CONNECTION_LIMIT=10 npm run dev:api   # separate terminal
API_BASE=http://127.0.0.1:5001 npx ts-node -r tsconfig-paths/register scripts/confirmation-load-40.ts
```

Runs on **wms-demo** (falls back to `wms-demo-test` on prod Supabase). Reports claim/outcome/promote p95, dual-claim / mutation / 5xx / phone-split gates, and `pg_stat_activity` peak.

Latency budgets: plan targets **200 / 300 / 300 ms** on local Postgres. Against remote Supabase the script RTT-scales budgets (wall-clock includes many pooler round-trips per claim TX) and still prints `planBudgets` for comparison. Re-run after confirmation-module changes.
