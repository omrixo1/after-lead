# Confirmation queue — DB connection budget (40 agents)

## Topology

| Role | URL | Notes |
|------|-----|--------|
| Runtime API | `DATABASE_URL` transaction pooler `:6543` + `pgbouncer=true` | Hot path queries + single-statement claim CTE |
| Interactive multi-statement TX | `DIRECT_URL` session pooler `:5432` via `$interactiveTransaction` | Outcome batch writes only; keep TX short |
| Migrations / backups | `DIRECT_URL` `:5432` | Never for hot path |
| Local `npm run dev:api` | Forces `:6543` runtime + `PRISMA_USE_DIRECT_URL=0` ([`dev-api.cjs`](../scripts/dev-api.cjs)) | `DEV_API_CONNECTION_LIMIT` caps Prisma pool on txn pooler (default 10) |

## Why p50 looked like ~9 s with only ~7 queries × 440 ms RTT

Remote (Supabase) anatomy of that queue:

| Factor | Effect |
|--------|--------|
| Prisma `connection_limit` ≈ 10–20 | 40 concurrent `/next`+`/outcome` → most requests wait for a free client |
| RTT ≈ 440 ms per query | 7 queries × 440 ms ≈ 3 s of DB time alone |
| Pool wait (`X-Non-Db-Ms` / `X-Db-Pool-Wait-Ms`) | Remaining wall while checked-out slots are busy — often **dominates** p50 |
| Long interactive TX / work while holding a connection | Amplifies wait for everyone else |

So p50 ≈ 9 s was **pool queueing + RTT**, not “slow SQL”. Headers: `X-Db-Pool-Limit`, `X-Db-Pool-Wait-Ms`, `X-Non-Db-Ms`.

**Fix:** claim is one CTE on the **transaction** pooler (`:6543`) — no long-held session connection. Outcome lean path is one write CTE + freeze background work. Raise Prisma `connection_limit` (via `DEV_API_CONNECTION_LIMIT`) toward concurrent agent count. Never hold a pool connection across think-time / HTTP / non-DB work.

## What 40 agents cost

- **SSE**: one long-lived HTTP connection per agent (not Prisma).
- **Heartbeat**: 1 POST / 60 s while an order is on screen → brief pool checkout.
- **Claim**: 1 SQL statement on `:6543` + lean order card (target ≤3 DB RTTs).
- **Outcome**: batched writes (target ≤4 DB RTTs); history/stats/notifications/prefetch after response.

| Resource | Typical | Peak burst |
|----------|---------|------------|
| Prisma txn pooler (`connection_limit≈10–20`) | 2–6 | ≤ connection_limit |
| Session pooler (interactive outcome only) | 0–4 | short-lived |
| SSE sockets | 40 | 40 + supervisors |

## Design rules that protect the pool

1. No session-level `pg_advisory_lock` outside a TX (unsafe with transaction pooler). Use `pg_advisory_xact_lock` only inside RULES interactive TX if needed.
2. Soft leases (`expiresAt`, 2 min) + heartbeat renew; cron sweep every ~20 s — not on every `/next`.
3. Outcome side effects (points, assignments, prepare, prefetch) run **after** the response.
4. Client polls `/next` only when SSE is down (fallback), not as the primary loop.

## Load test

```bash
DEV_API_CONNECTION_LIMIT=20 npm run dev:api   # separate terminal
API_BASE=http://127.0.0.1:5001 npx ts-node -r tsconfig-paths/register scripts/confirmation-load-40.ts
```

Runs on **wms-demo** (falls back to `wms-demo-test` on prod Supabase). Reports:

- server-side p50/p95 for claim and outcome (`X-Server-Duration-Ms`) vs hard **200 / 300 ms**
- wall-clock (includes network RTT) separately
- avg / p95 DB queries per request (`X-Db-Queries`)
- dual-shown, double-confirmed, errors must be **0**

Do **not** invent a remote latency budget — targets stay 200/300 ms server-side.
