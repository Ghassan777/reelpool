-- Run against a migrated dev DB: psql "$DATABASE_URL" -v ON_ERROR_STOP=0 -f test/invariants.sql
-- Each block is expected to FAIL except the balanced one.
\echo '1. balanced transaction (expect COMMIT)'
BEGIN;
INSERT INTO "LedgerAccount"(id,type,currency) VALUES ('00000000-0000-7000-8000-000000000001','CASH_CLEARING','USD'),('00000000-0000-7000-8000-000000000002','CAMPAIGN_POOL','USD');
INSERT INTO "LedgerTransaction"(id,"idempotencyKey",kind) VALUES ('00000000-0000-7000-8000-0000000000a1','t-ok','campaign_funded');
INSERT INTO "LedgerEntry"(id,"transactionId","accountId","amountMinor",currency) VALUES
 ('00000000-0000-7000-8000-0000000000e1','00000000-0000-7000-8000-0000000000a1','00000000-0000-7000-8000-000000000001',80000,'USD'),
 ('00000000-0000-7000-8000-0000000000e2','00000000-0000-7000-8000-0000000000a1','00000000-0000-7000-8000-000000000002',-80000,'USD');
COMMIT;
\echo '2. unbalanced transaction (expect ERROR at COMMIT)'
BEGIN;
INSERT INTO "LedgerTransaction"(id,"idempotencyKey",kind) VALUES ('00000000-0000-7000-8000-0000000000a2','t-bad','campaign_funded');
INSERT INTO "LedgerEntry"(id,"transactionId","accountId","amountMinor",currency) VALUES
 ('00000000-0000-7000-8000-0000000000e3','00000000-0000-7000-8000-0000000000a2','00000000-0000-7000-8000-000000000001',100,'USD');
COMMIT;
\echo '3. duplicate idempotency key (expect ERROR)'
INSERT INTO "LedgerTransaction"(id,"idempotencyKey",kind) VALUES ('00000000-0000-7000-8000-0000000000a3','t-ok','campaign_funded');
\echo '4. editing a posted entry (expect ERROR)'
UPDATE "LedgerEntry" SET "amountMinor" = 1 WHERE id = '00000000-0000-7000-8000-0000000000e1';
\echo '5. deleting a posted transaction (expect ERROR)'
DELETE FROM "LedgerTransaction" WHERE id = '00000000-0000-7000-8000-0000000000a1';
\echo '6. non-USD ledger entry (expect ERROR: USD only)'
BEGIN;
INSERT INTO "LedgerTransaction"(id,"idempotencyKey",kind) VALUES ('00000000-0000-7000-8000-0000000000a6','t-lbp','campaign_funded');
INSERT INTO "LedgerEntry"(id,"transactionId","accountId","amountMinor",currency) VALUES
 ('00000000-0000-7000-8000-0000000000e6','00000000-0000-7000-8000-0000000000a6','00000000-0000-7000-8000-000000000001',100,'LBP');
ROLLBACK;
\echo '7. non-USD ledger account (expect ERROR: USD only)'
INSERT INTO "LedgerAccount"(id,type,currency) VALUES ('00000000-0000-7000-8000-000000000007','CASH_CLEARING','LBP');
