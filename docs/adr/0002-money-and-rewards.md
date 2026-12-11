# ADR 0002: Money representation and reward algorithm

Status: Accepted (algorithm parameters configurable per campaign)
Date: 2026-12-10

## Decision
- Amounts are `bigint` minor units with a currency code (USD only, see ADR 0005); percentages are
  integer basis points.
- Commission = floor(budget × bps / 10000); the fractional cent goes to the creator pool.
- Rewards (`pro-rata-capped-v1`): entries below `minEligibleViews` get nothing; water-filling caps
  any entry at `maxShareBps` of the pool and re-splits the rest; remaining units use
  largest-remainder rounding with ties broken by views then id.
- Pool not allocated (zero views, or all entries capped) is reported as `unallocatedMinor` and is
  refunded or rolled over. It never becomes revenue.
- Every calculation stores the algorithm version and a SHA-256 of its canonical input so it can be
  replayed and compared.

## Defaults (accepted by Ghassan 2026-12-11; stored as Setting rows, admins can change them)
- Commission 20% (`campaign.defaultCommissionBps` = 2000).
- Per-creator cap 30% of the pool (`campaign.defaultMaxShareBps` = 3000).
- Minimum 1,000 eligible views to earn (`campaign.defaultMinEligibleViews`).
- Unspent pool: the business chooses refund or roll-over (`campaign.unspentPoolPolicy` =
  `business_choice`); the commission on the unspent part is refunded too
  (`campaign.refundCommissionOnUnspent` = true).
A campaign snapshots these values; changing a setting never alters an existing campaign.
