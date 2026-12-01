-- Mollie's payout of 2 November 2026 (05665564.2611.01), booked by e-Boekhouden as revenue on ING, held the payments
-- of 1 November. The app began Mollie on 1 November and booked them again, in "Mollie overig 1-11-2026": twice.
-- MOLLIE_START is now 2 November. The app never deletes an entry (the numbers run on), so a manual correction entry
-- on the same day books that entry back, line by line, and the payments of 1 November are no longer kept, as for any
-- day before MOLLIE_START. Only where that entry exists, in an open 2026, and only once.
INSERT INTO ledger_entries (id, year, number, date, description, source, source_ref, created_at, updated_at)
SELECT 'c0ffee16-1d0b-4c2e-9e57-202611010001', 2026,
  (SELECT COALESCE(MAX(number), 0) + 1 FROM ledger_entries WHERE year = 2026),
  '2026-11-01',
  'Correctie Mollie overig 1-11-2026: deze betalingen zaten al in de uitbetaling van Mollie van 2-11-2026, die e-Boekhouden als omzet heeft geboekt',
  'manual', NULL, strftime('%Y-%m-%dT%H:%M:%fZ', 'now'), strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
WHERE EXISTS (SELECT 1 FROM ledger_entries WHERE source = 'mollie_other' AND source_ref = '2026-11-01')
  AND EXISTS (SELECT 1 FROM ledger_years WHERE year = 2026 AND status = 'open')
  AND NOT EXISTS (SELECT 1 FROM ledger_entries WHERE id = 'c0ffee16-1d0b-4c2e-9e57-202611010001');

INSERT INTO ledger_lines (entry_id, account_code, amount_cents, note, asset_id)
SELECT 'c0ffee16-1d0b-4c2e-9e57-202611010001', l.account_code, -l.amount_cents, NULL, NULL
FROM ledger_lines l JOIN ledger_entries e ON e.id = l.entry_id
WHERE e.source = 'mollie_other' AND e.source_ref = '2026-11-01'
  AND EXISTS (SELECT 1 FROM ledger_entries WHERE id = 'c0ffee16-1d0b-4c2e-9e57-202611010001')
  AND NOT EXISTS (SELECT 1 FROM ledger_lines WHERE entry_id = 'c0ffee16-1d0b-4c2e-9e57-202611010001')
ORDER BY l.id;

DELETE FROM mollie_payments WHERE paid_date < '2026-11-02';
