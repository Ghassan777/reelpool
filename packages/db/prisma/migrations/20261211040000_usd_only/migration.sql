-- USD only (ADR 0005). Every currency column defaults to USD and rejects any other code.
-- To add a currency later, replace these CHECK constraints with an IN (...) list in a new migration.

ALTER TABLE "Country"       ALTER COLUMN "currency" SET DEFAULT 'USD',
  ADD CONSTRAINT "Country_currency_usd_only"       CHECK ("currency" = 'USD');
ALTER TABLE "Campaign"      ALTER COLUMN "currency" SET DEFAULT 'USD',
  ADD CONSTRAINT "Campaign_currency_usd_only"      CHECK ("currency" = 'USD');
ALTER TABLE "LedgerAccount" ALTER COLUMN "currency" SET DEFAULT 'USD',
  ADD CONSTRAINT "LedgerAccount_currency_usd_only" CHECK ("currency" = 'USD');
ALTER TABLE "LedgerEntry"   ALTER COLUMN "currency" SET DEFAULT 'USD',
  ADD CONSTRAINT "LedgerEntry_currency_usd_only"   CHECK ("currency" = 'USD');
ALTER TABLE "Payment"       ALTER COLUMN "currency" SET DEFAULT 'USD',
  ADD CONSTRAINT "Payment_currency_usd_only"       CHECK ("currency" = 'USD');
ALTER TABLE "Payout"        ALTER COLUMN "currency" SET DEFAULT 'USD',
  ADD CONSTRAINT "Payout_currency_usd_only"        CHECK ("currency" = 'USD');
