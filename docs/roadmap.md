# Roadmap

Legend: [x] done · [ ] pending · [!] blocked (reason given)

## Phase 0–1: Foundations (weeks 1–2)
- [x] Monorepo (pnpm, Turborepo, strict TypeScript), CI workflow
- [x] Reward engine: proportional, capped, minimum views, deterministic rounding, input hash (`packages/core`)
- [x] Eligible-views rule from timestamped snapshots, verification levels
- [x] Campaign state machine
- [x] Database schema + first migration; ledger zero-sum, append-only and one-final-run rules in SQL
- [x] Stack sign-off (ADR 0001) and GitHub repo
- [x] USD only: currency fixed to USD in core and SQL (ADR 0005)
- [x] NestJS API skeleton: Zod config, Prisma module, error format (shared in `packages/contracts`), `/health` + `/health/ready`, OpenAPI at `/docs`
- [x] Auth: register, verify email, login, sessions, RBAC guards, admin TOTP (ADR 0006, proposed)
- [ ] Auth follow-ups: password reset, admin recovery codes, breached-password check
- [ ] Next.js web skeleton: design tokens, primitives, EN/AR with RTL, landing page
- [x] Seed data: countries (LB active; AE, SA inactive), roles, permissions (`pnpm db:seed`)
- [ ] Seed data: demo campaign
- [!] Meta app review — needs company privacy policy URL and a working OAuth demo
- [!] TikTok app review — same
- [!] Payments structure — needs Lebanese lawyer and accountant (ADR 0004)
- [!] Email provider — needs a choice (e.g. Postmark, Resend, SES); production won't start without one

## Phase 2: Campaign core (weeks 3–5)
- [ ] Business profile and team, campaign wizard with budget breakdown and preview
- [ ] Admin campaign approval; manual funding confirmation posts ledger entries
- [ ] Creator discovery, filters, join

## Phase 3: Verification (weeks 5–7)
- [ ] Instagram and TikTok OAuth adapters (`SocialProvider`)
- [ ] URL submission with ownership check, snapshot worker (pg-boss), fraud flags, review queue
- [ ] Manual evidence path, labelled "Manually reviewed"

## Phase 4: Rewards and money (weeks 7–9)
- [ ] Estimate and final reward runs wired to ledger
- [ ] Payout batches (manual provider), creator earnings views, business report CSV, notifications

## Phase 5: Pilot (weeks 10–12)
- [ ] Security review (OWASP ASVS L2 checklist), Arabic pass, pilot with 3–5 businesses

## Decision log

Newest first. Dates are Asia/Beirut. Major decisions also get an ADR in `docs/adr`;
still-open defaults are listed under "Open questions" in `CLAUDE.md`.

- 2026-12-11: USD only (ADR 0005): no LBP amounts, display or exchange rates; `currency` fixed to USD by a SQL check.
- 2026-12-10: Stack approved (ADR 0001): pnpm + Turborepo, NestJS API, Next.js web, Postgres 16 + Prisma 7, pg-boss, R2.
