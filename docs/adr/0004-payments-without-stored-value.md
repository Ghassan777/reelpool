# ADR 0004: Pilot payments without a stored-value wallet

Status: Proposed — requires legal and accounting confirmation before any real campaign
Date: 2026-12-10

## Context
Stripe does not onboard Lebanese-registered entities and does not list Lebanon as a Global Payouts
recipient country. Tap Payments is not accepting new Lebanese merchants. BDL Basic Decision 13790
(Jan 2026) puts wallet issuance and non-bank payment processing under an EPSP licence.

## Decision (proposed)
- No user-facing wallet or withdrawable balance that behaves like stored value.
- The company invoices a business for a marketing service and is paid by bank transfer (or a
  licensed local acquirer, Whish or OMT). Creators are paid service fees by bank transfer, Whish or OMT.
- The ledger records obligations ("finalised earnings owed"), not deposits.
- `PaymentProvider` / `PayoutProvider` interfaces with a `manual` adapter (admin confirms with
  reference and proof). Card adapters run in sandbox only; `PAYMENTS_LIVE_ENABLED=false`.

## Needs professional advice
Whether this structure avoids EPSP licensing; VAT on the commission vs the full budget; how creator
fees are taxed and documented; minimum creator age; contract terms for content rights.
