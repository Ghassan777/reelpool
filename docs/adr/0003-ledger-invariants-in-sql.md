# ADR 0003: Enforce ledger invariants in the database

Status: Accepted
Date: 2026-12-10

## Decision
The application posts double-entry transactions, and PostgreSQL also refuses bad ones:
- A deferred constraint trigger rejects any transaction whose entries do not sum to zero per currency.
- `LedgerTransaction.idempotencyKey`, `Payout.idempotencyKey`, `(Payment.provider, providerRef)` and
  `(WebhookEvent.provider, eventId)` are unique, so retries cannot double-post.
- A partial unique index allows one FINAL reward calculation per campaign.
- Ledger, view snapshots and audit log reject UPDATE and DELETE. Corrections are reversing entries.

Verified by `packages/db/test/invariants.sql`, which CI runs after migrating.
