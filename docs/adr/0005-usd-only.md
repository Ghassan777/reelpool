# ADR 0005: USD is the only currency

Status: Accepted (Ghassan, 2026-12-11)
Date: 2026-12-11

## Decision
- The platform prices, invoices, records and pays everything in USD. No LBP anywhere: no LBP
  amounts, no LBP display, no exchange rates.
- Amounts stay `bigint` minor units (cents).
- Every money row keeps its `currency` column, fixed to USD: it defaults to `'USD'` and a SQL
  `CHECK (currency = 'USD')` rejects anything else (migration `20261211040000_usd_only`).
  `packages/core` exposes `SUPPORTED_CURRENCIES = ['USD']`, `PLATFORM_CURRENCY` and
  `assertSupportedCurrency()` for input boundaries.

## Why keep the column
Dropping it saves almost nothing, while keeping it means adding AED or SAR for UAE/KSA later is a
new migration that widens the checks plus one entry in `SUPPORTED_CURRENCIES`, with no data
reshaping and no change to the ledger's per-currency zero-sum rule.

## Adding a currency later
New ADR, new migration replacing the checks with `IN (...)`, extend `SUPPORTED_CURRENCIES`, and
decide how display and payouts handle it. Never mix currencies inside one campaign.
