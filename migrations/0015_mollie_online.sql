-- The online sales through Mollie (website and QR code), read from the export of Mollie's dashboard for the overview
-- "Online via Mollie" at Rapporten. Never a customer's name, account or BIC: the page reads those past. Not in the
-- boekhouding: 2026 is there from e-Boekhouden. The kassa's own pin payments are not in it (they are sales).
CREATE TABLE mollie_online (
  id TEXT PRIMARY KEY,
  paid_on TEXT NOT NULL,
  amount_cents INTEGER NOT NULL CHECK (amount_cents >= 0),
  refunded_cents INTEGER NOT NULL DEFAULT 0 CHECK (refunded_cents >= 0 AND refunded_cents <= amount_cents),
  kind TEXT NOT NULL CHECK (kind IN ('entree', 'lidmaatschap', 'verhuur', 'overig')),
  tickets INTEGER,
  imported_at TEXT NOT NULL
);

CREATE INDEX mollie_online_by_day ON mollie_online(paid_on);
