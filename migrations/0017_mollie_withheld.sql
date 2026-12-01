-- With Mollie's balance the costs Mollie has already withheld from it since its last payout (the open payout's
-- costs, gross): the app books those only with the payout, so 1030 lies that much above the balance until then.
-- Null for a bank, and for a night Mollie did not say.
ALTER TABLE bank_balances ADD COLUMN withheld_cents INTEGER;
