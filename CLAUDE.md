# CLAUDE.md

Context for Claude Code working in this repo. Keep it short; detail lives in `docs/`.
Last updated 2026-12-11 (business profile and team).

## What we are building

A performance-based creator rewards marketplace. A business funds a campaign with a fixed
budget, the platform keeps a configurable commission, and the rest (the creator pool) is split
among creators in proportion to **verified eligible views** on videos they post on their own
accounts and submit by URL.

- Launch market: Lebanon. **USD only** everywhere (no LBP, ADR 0005). Later: UAE and KSA.
- Platforms first: Instagram Reels and TikTok. Web first (EN + AR with RTL); Expo mobile later.
- One codebase, one brand. **"Reelpool" is a placeholder name**: it lives in `BRAND_NAME` (.env)
  and later one i18n key. Never hard-code the brand in UI copy; rename via find/replace on `reelpool`.
- Commission, reward cap, minimum views and most business rules are **configurable**
  (per campaign or in the `Setting` table), never constants baked into logic.
- The core asset is trustworthy view verification. If businesses can't trust views or creators
  can't trust payouts, the model fails.

## Stack (ADR 0001, approved by Ghassan 2026-12-10)

pnpm + Turborepo monorepo, strict TypeScript, Node 22+.
- `apps/web`: Next.js 16 App Router, Tailwind 4, Radix, next-intl. Landing page and auth screens built.
- `apps/api`: NestJS 12 modular monolith (API + worker from one codebase). Skeleton + auth built; no worker yet.
- PostgreSQL 16 via Prisma 7 (stay off Prisma 8 until stable). Complex ledger queries: raw SQL in `$transaction`.
- Jobs: pg-boss (Postgres-backed, no Redis). Files: S3-compatible (Cloudflare R2), presigned uploads.
- Validation: Zod schemas in a shared package. Auth: own session auth in the API (argon2id,
  httpOnly cookies, DB sessions, TOTP for admins). Details: ADR 0006.
- Business logic lives in the API and `packages/core`, **never in Next.js server actions**.
  The web app only calls the API.

## Layout

```
apps/api           NestJS API: config, Prisma, error format, health, OpenAPI at /docs, auth
apps/web           Next.js web app: tokens in src/app/globals.css, UI in src/components/ui, copy in messages/{en,ar}.json
packages/contracts Zod schemas shared by API and web (error format, response shapes)
packages/core   pure domain logic, no I/O: money, rewards, eligible views, campaign state machine
packages/db     Prisma schema + migrations; ledger invariants also enforced in SQL
docs/adr        architecture decisions (read before changing money, ledger, payments, stack)
docs/roadmap.md phase plan with done / pending / blocked
```

## Commands

```bash
cp .env.example .env
pnpm install
pnpm db:up            # Postgres 16 in Docker
pnpm db:migrate       # prisma migrate dev (includes SQL invariants)
psql "postgresql://reelpool:reelpool@localhost:5432/reelpool" -f packages/db/test/invariants.sql
pnpm test             # vitest, all packages
pnpm typecheck
pnpm db:validate      # prisma validate
pnpm --filter @reelpool/core test   # one package
pnpm db:seed          # countries, roles, permissions (idempotent; run after migrate)
pnpm db:grant-role <email> admin   # make a registered user staff (the only way to get admin)
pnpm dev:api          # API on :4000 with watch; docs at http://localhost:4000/docs
pnpm dev:web          # web app on http://localhost:3000 (/en and /ar)
                      # emails (verification links) are printed to the API log in development
RUN_DB_TESTS=1 pnpm test   # also run API tests against the real DB (always on in CI)
```

## API conventions

- Every non-2xx response is `{ error: { code, message, details?, requestId } }` (`ErrorResponseSchema`
  in `packages/contracts`). Throw `AppError(code, message, details?)`; anything else becomes a
  500 `INTERNAL` with details hidden and the stack logged with the request id.
- Validate input with `ZodValidationPipe(schema)` using schemas from `packages/contracts`.
- Routes live under `/v1`; `/health` (liveness) and `/health/ready` (DB check) are unprefixed.
- Config is parsed once by `loadConfig` and injected with `@Inject(APP_CONFIG)`; never read
  `process.env` elsewhere. Add new env vars to the schema and `.env.example`.
- **Every route needs a session unless marked `@Public()`.** Authorise with
  `@RequirePermissions('campaign.approve')` (permission keys, never role names). Roles and
  permissions live in `packages/core/src/access.ts`; change them there and run `pnpm db:seed`.
  Get the caller with `@CurrentAuth()`. Staff (admin, super_admin) must pass TOTP per session.
- Write security-relevant and money-relevant actions to `AuditService` inside the same transaction.
- Inside a business, authorise with `canInBusiness(role, action)` from `packages/core`
  (`business-access.ts`); non-members get 404, not 403. Validate route ids with `UuidParamPipe`.

## Web conventions

- All copy lives in `apps/web/messages/en.json` and `ar.json` (same keys, same placeholders; a test
  enforces it). The brand appears only in `common.brand`; pass it as `{brand}`.
- Layout uses logical utilities (`ms-`, `pe-`, `start-`, `text-start`) so Arabic mirrors; flip
  directional icons with `rtl:-scale-x-100`. Use semantic colour tokens, never raw colours.
- Call the API only through `api()` in `src/lib/api.ts` (cookie included, errors become `ApiError`);
  translate by `error.code`, never show the API's English message. The web server can't see the
  session (cookie is on the API host), so signed-in screens are client components.
- Show money with `<Usd minor={cents} />` (same "$1,500" in both languages). The web app never
  computes money or rewards; it displays what the API returns.
- **The current visual design is temporary** (Ghassan doesn't like it). Build screens
  functionally with tokens + `components/ui` only; no visual polish. A restyle should touch
  `globals.css` and `components/ui`, not pages.
- Arabic copy is a first draft by Claude: needs a native review before launch (Phase 5).

CI (`.github/workflows/ci.yml`) runs validate, migrate deploy, the SQL invariants, typecheck and tests.

## Money and rewards (non-negotiable)

See `docs/adr/0002-money-and-rewards.md`, `docs/adr/0003-ledger-invariants-in-sql.md` and
`docs/adr/0005-usd-only.md`.
- Money is `bigint` minor units (cents) + currency code, which is always `USD` (default + SQL CHECK;
  `SUPPORTED_CURRENCIES` in `packages/core`). Percentages are integer basis points. **No floats, ever.**
- Commission = floor(budget × bps / 10000); the fractional unit goes to the creator pool.
- Reward algorithm `pro-rata-capped-v1` in `packages/core/src/rewards.ts` is the **only** place
  reward maths lives: min-views filter, water-filling cap at `maxShareBps`, largest-remainder
  rounding (ties by views then id), unallocated pool reported, never revenue. Each run stores the
  algorithm version and a SHA-256 of its canonical input so it can be replayed.
- Revenue is recognised when rewards are finalised, not on funding.
- Clients never send view counts, balances, commission or reward amounts. The server computes them.
- Ledger: double-entry, every transaction sums to zero per currency (deferred trigger), has an
  idempotency key, and posted entries are never edited (UPDATE/DELETE rejected). Corrections are
  reversing entries. One FINAL reward calculation per campaign (partial unique index).
  Ledger, view snapshots and audit log are append-only.
- Changing the reward algorithm means a new version string, not editing v1.

## Views and verification

- Eligible views = views at measurement end minus a baseline snapshot taken at submission, on
  approved submissions from connected accounts, minus views removed by fraud review. Neither API
  gives per-day or per-country views, so we snapshot on a schedule and store raw API responses.
- "Verified" only if both boundary snapshots came from a platform API. Manual evidence is labelled
  "Manually reviewed", never "Verified".
- Instagram: insights only for professional (Creator/Business) accounts connected via OAuth;
  data can lag up to 48h. Creators must switch to a free Creator account.
- TikTok: Login Kit + Display API `video.list` (gives `view_count`); requires TikTok app review.
- Each platform sits behind a `SocialProvider` adapter. Meta and TikTok app reviews are blocked
  on a company privacy policy URL and a working OAuth demo.
- Audience geography can't be verified for MVP: it's a brief for creators, not a measured filter.

## Payments (ADR 0004, proposed, pending lawyer + accountant)

- Stripe doesn't onboard Lebanese entities (and Lebanon isn't a Global Payouts country); Tap isn't
  taking new Lebanese merchants. BDL Basic Decision 13790 (Jan 2026) requires an EPSP licence
  for wallets and non-bank payment processing.
- Pilot plan: **no stored-value wallet or withdrawable balance.** Invoice the business for a
  marketing service (bank transfer, local acquirer, Whish or OMT); pay creators service fees by
  bank transfer, Whish or OMT. The ledger records obligations owed, not deposits.
- `PaymentProvider` / `PayoutProvider` interfaces with a `manual` adapter (admin confirms with
  reference and proof). Card adapters sandbox only. `PAYMENTS_LIVE_ENABLED=false` stays false
  until legal sign-off.

## Status and next steps

Done: monorepo + CI, `packages/core` (money, rewards, eligible views, state machine, access
catalogue; tests passing), `packages/db` schema + migrations with SQL invariants + reference seed,
`packages/contracts`, `apps/api` skeleton and auth (register, verify email, login, sessions,
RBAC guard, admin TOTP; tested against a real database), `apps/web` landing page and auth
screens in EN/AR (sign up, verify email, log in with TOTP, account), business profile and team
(invitations, Owner/Manager/Viewer roles, last owner can't leave) in API and web.

Next (Phase 2, see `docs/roadmap.md`): campaign wizard with budget breakdown, then admin
approval and manual funding (first ledger postings), creator discovery.

Not built yet in auth (ADR 0006): password reset, recovery codes, a real email provider
(production refuses to start with the `log` adapter), breached-password check. Until there is
one, `AUTH_SKIP_EMAIL_VERIFICATION=true` (dev only, refused in production) skips email verification.

Blocked: Meta + TikTok app review; payments structure (lawyer/accountant); email provider
(deferred for budget, 2026-12-11) before any deployed environment.

## Open questions (configurable defaults, not final)

- Campaign defaults are decided (ADR 0002, 2026-12-11): commission 20%, cap 30%, min 1,000 views,
  business chooses refund or roll-over, commission on unspent refunded. Stored in `Setting`.
- Creators 18+ for MVP (legal to confirm). Content reuse by businesses: per-campaign toggle, off by default.
- Creator deletes a video mid-campaign: eligible views freeze at last snapshot, submission flagged.

## MVP scope guard

The original spec lists 150+ features. Hold to the roadmap phases. Not in MVP: referrals,
agencies, sales commissions, mobile app. Anything else is a phase-2 decision; ask first.

## Working with Ghassan

- Ghassan is a software engineer and the founder. Act as a technical cofounder: challenge weak
  decisions, give a recommendation rather than a menu, and move to implementation fast. No
  endless planning.
- **Ask before** consequential payment, security, legal, irreversible DB (destructive migrations,
  data deletes) or major architecture decisions. Record accepted decisions as a new ADR.
- Nothing is mocked: if something isn't listed as implemented, it doesn't exist yet. Don't claim
  features that aren't built. Update `docs/roadmap.md` and this file when status changes.
- Keep `packages/core` pure (no I/O) and fully tested; any money or ledger change needs tests,
  and ledger rules must hold in SQL as well as in code.
- Timezone: Asia/Beirut.
