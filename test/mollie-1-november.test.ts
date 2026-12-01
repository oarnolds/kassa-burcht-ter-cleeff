import { env } from "cloudflare:workers";
import { beforeEach, expect, it } from "vitest";
import { createEntry, getEntry } from "../worker/db/ledger";
import { resetData } from "./helpers";

// Migration 0016: Mollie's payout of 2 November 2026, booked by e-Boekhouden as revenue on ING, held the payments of
// 1 November, which the app booked again as "Mollie overig 1-11-2026". The migration books that entry back with a
// correction entry of the same day and no longer keeps the payments of 1 November.

const NAME = "0016_mollie_1_november.sql";
const migration = () => {
  const found = env.TEST_MIGRATIONS.find((one) => one.name === NAME);
  if (!found) throw new Error(`migration ${NAME} not found`);
  return env.DB.batch(found.queries.map((query) => env.DB.prepare(query)));
};
const NOW = new Date("2026-11-26T03:00:00.000Z");
const line = (accountCode: string, amountCents: number) => ({ accountCode, amountCents, note: null, assetId: null });
const corrections = () =>
  env.DB.prepare("SELECT id, number, date, source, description FROM ledger_entries WHERE description LIKE 'Correctie Mollie overig 1-11-2026%'").all<{
    id: string;
    number: number;
    date: string;
    source: string;
    description: string;
  }>();
const mollieOn = async (date: string) =>
  (
    await env.DB.prepare("SELECT COALESCE(SUM(l.amount_cents), 0) AS cents FROM ledger_lines l JOIN ledger_entries e ON e.id = l.entry_id WHERE l.account_code = '1030' AND e.date = ?")
      .bind(date)
      .first<{ cents: number }>()
  )!.cents;
const payment = (id: string, date: string) =>
  env.DB.prepare("INSERT INTO mollie_payments (id, method, amount_cents, description, paid_date, kind, account_code, booked) VALUES (?, 'ideal', 120, 'Dagkaartje', ?, 'rule', '8012', 1)").bind(id, date);

beforeEach(async () => {
  await resetData();
});

it("books the entry of 1 November back on that day, once, and forgets the payments of that day", async () => {
  await createEntry(
    env.DB,
    { date: "2026-11-01", description: "Mollie overig 1-11-2026", source: "mollie_other", sourceRef: "2026-11-01", lines: [line("1030", 2580), line("8000", -2100), line("8012", -480)] },
    NOW,
  );
  const later = await createEntry(env.DB, { date: "2026-11-02", description: "Mollie overig 2-11-2026", source: "mollie_other", sourceRef: "2026-11-02", lines: [line("1030", 240), line("8012", -240)] }, NOW);
  await env.DB.batch([payment("tr_1nov", "2026-11-01"), payment("tr_2nov", "2026-11-02")]);

  await migration();
  const found = (await corrections()).results;
  expect(found).toHaveLength(1);
  const correction = found[0]!;
  // A manual entry the penningmeester sees, may read and may change; the next number, as the app gives one.
  expect(correction).toMatchObject({ number: later.number + 1, date: "2026-11-01", source: "manual" });
  expect(correction.description).toContain("uitbetaling van Mollie van 2-11-2026");
  const entry = (await getEntry(env.DB, correction.id))!;
  expect(entry.lines.map((one) => [one.accountCode, one.amountCents])).toEqual([
    ["1030", -2580],
    ["8000", 2100],
    ["8012", 480],
  ]);
  expect(entry.editable).toBe(true);
  // 1 November nets to nothing on 1030; 2 November is untouched.
  expect(await mollieOn("2026-11-01")).toBe(0);
  expect(await mollieOn("2026-11-02")).toBe(240);
  const kept = await env.DB.prepare("SELECT id FROM mollie_payments ORDER BY id").all<{ id: string }>();
  expect(kept.results.map((row) => row.id)).toEqual(["tr_2nov"]);

  // Run again (a second apply, a copy restored): nothing more.
  await migration();
  expect((await corrections()).results).toHaveLength(1);
  expect(await mollieOn("2026-11-01")).toBe(0);
});

it("does nothing where there is no entry of 1 November", async () => {
  await createEntry(env.DB, { date: "2026-11-02", description: "Mollie overig 2-11-2026", source: "mollie_other", sourceRef: "2026-11-02", lines: [line("1030", 240), line("8012", -240)] }, NOW);
  await migration();
  expect((await corrections()).results).toHaveLength(0);
  expect(await env.DB.prepare("SELECT COUNT(*) AS n FROM ledger_entries").first<{ n: number }>()).toEqual({ n: 1 });
});
