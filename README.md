# Reelpool (placeholder name)

Performance-based creator rewards marketplace. Businesses fund a campaign, creators post
Instagram Reels and TikTok videos on their own accounts, and the creator pool is split in
proportion to verified eligible views. Launching in Lebanon.

> "Reelpool" is a placeholder. The brand lives in `BRAND_NAME` (.env) and, once the web app
> exists, in one i18n key. Rename the packages with a find-and-replace on `reelpool`.

## Status

| Area | State |
| --- | --- |
| `packages/core`: money, reward engine, eligible views, campaign state machine | Implemented, tests passing |
| `packages/db`: PostgreSQL schema, migrations, ledger invariants in SQL | Implemented, migrations applied and invariants tested |
| `packages/contracts`: shared Zod schemas (error format, health) | Implemented, tests passing |
| `apps/api` (NestJS): config, Prisma, error format, health checks, OpenAPI | Skeleton implemented, tests passing. No auth or business endpoints yet |
| `apps/web` (Next.js) | Not started: Phase 1 next step |
| Payments | Manual provider only; live processing disabled (`PAYMENTS_LIVE_ENABLED=false`) |

Nothing in this repo is mocked. Anything not listed above as implemented does not exist yet.

## Requirements

Node 22+, pnpm 10+ (or `corepack pnpm`), Docker (for local Postgres).

## Getting started

```bash
cp .env.example .env
pnpm install
pnpm db:up                 # Postgres 16 in Docker
pnpm db:migrate            # applies prisma/migrations, including SQL invariants
psql "postgresql://reelpool:reelpool@localhost:5432/reelpool" -f packages/db/test/invariants.sql
pnpm test                  # unit tests
pnpm typecheck
pnpm dev:api               # API on http://localhost:4000, docs at /docs
```

## Layout

```
apps/api         NestJS API (skeleton)
apps/web         Next.js web app (not started)
packages/contracts  Zod schemas shared by API and web
packages/core    pure domain logic, no I/O; the only place reward maths lives
packages/db      Prisma schema + migrations; ledger rules enforced in SQL too
docs/adr         architecture decision records
docs/roadmap.md  phase plan with done / pending / blocked
```

## Rules that are not negotiable

- Money is `bigint` minor units (cents), USD only. Percentages are basis points. No floats.
- Clients never send view counts, balances, commission or reward amounts. The server computes them.
- Every ledger transaction balances to zero and has an idempotency key; posted entries are never edited.
- A metric is shown as "Verified" only if both boundary snapshots came from a platform API.
