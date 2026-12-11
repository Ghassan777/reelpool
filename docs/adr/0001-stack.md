# ADR 0001: TypeScript modular monolith

Status: Accepted (founder sign-off 2026-12-10)
Date: 2026-12-10

## Decision
pnpm + Turborepo monorepo. Next.js 16 for all web surfaces, NestJS 12 API and worker from one
codebase, PostgreSQL 16 via Prisma 7, pg-boss for jobs (no Redis), S3-compatible storage (R2),
React Native/Expo for mobile later.

## Why
One language end to end lets the reward maths, validation schemas and API types be shared by web,
API and mobile. A modular monolith keeps operations to two processes and one database for a solo
founder. Postgres-backed jobs stay transactional with the data they change.

## Consequences
- Business logic must live in the API (and `packages/core`), never in Next.js server actions.
- Prisma 8 is in release candidate; stay on 7 until it is stable.
- Revisit Redis/BullMQ only if job volume exceeds what pg-boss handles comfortably.
- Flutter (suggested in the spec) rejected for mobile because it duplicates types and validation.
