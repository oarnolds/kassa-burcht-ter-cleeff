// "Online via Mollie": the website and QR-code sales read from Mollie's export, kept per payment and totalled per month.

import type { MollieOnlineRow } from "../../shared/mollie-export";
import type { MollieOnlineMonth, MollieOnlineYear } from "../../shared/types";

/** Rows per statement: one JSON parameter each, so a whole year is a handful of statements in one batch. */
const CHUNK = 250;

/** Keeps the rows; a payment read before is replaced (a refund may have come since), so nothing counts twice. */
export async function importOnline(db: D1Database, rows: MollieOnlineRow[], now: Date): Promise<{ count: number }> {
  const statements: D1PreparedStatement[] = [];
  for (let start = 0; start < rows.length; start += CHUNK) {
    statements.push(
      db
        .prepare(
          `INSERT INTO mollie_online (id, paid_on, amount_cents, refunded_cents, kind, tickets, imported_at)
           SELECT json_extract(value, '$.id'), json_extract(value, '$.date'), json_extract(value, '$.amountCents'),
                  json_extract(value, '$.refundedCents'), json_extract(value, '$.kind'), json_extract(value, '$.tickets'), ?2
           FROM json_each(?1) WHERE true
           ON CONFLICT(id) DO UPDATE SET paid_on = excluded.paid_on, amount_cents = excluded.amount_cents,
             refunded_cents = excluded.refunded_cents, kind = excluded.kind, tickets = excluded.tickets, imported_at = excluded.imported_at`,
        )
        .bind(JSON.stringify(rows.slice(start, start + CHUNK)), now.toISOString()),
    );
  }
  statements.push(db.prepare("SELECT COUNT(*) AS n FROM mollie_online"));
  const results = await db.batch<{ n: number }>(statements);
  return { count: results.at(-1)!.results[0]!.n };
}

/** A year's online sales per month (only months with sales), net of refunds, with the number of dagkaartjes. */
export async function onlineYear(db: D1Database, year: number): Promise<MollieOnlineYear> {
  const from = `${year}-01-01`;
  const to = `${year + 1}-01-01`;
  const [byKind, summary] = await db.batch([
    db
      .prepare(
        `SELECT substr(paid_on, 1, 7) AS month, kind, SUM(amount_cents - refunded_cents) AS cents, SUM(COALESCE(tickets, 0)) AS tickets
         FROM mollie_online WHERE paid_on >= ?1 AND paid_on < ?2 GROUP BY month, kind ORDER BY month`,
      )
      .bind(from, to),
    db.prepare("SELECT COUNT(*) AS n, MAX(paid_on) AS last FROM mollie_online WHERE paid_on >= ?1 AND paid_on < ?2").bind(from, to),
  ]);
  const months = new Map<string, MollieOnlineMonth>();
  for (const row of byKind!.results as { month: string; kind: string; cents: number; tickets: number }[]) {
    const month = months.get(row.month) ?? { month: row.month, entreeCents: 0, lidmaatschapCents: 0, verhuurCents: 0, overigCents: 0, tickets: 0 };
    month[`${row.kind}Cents` as "entreeCents"] += row.cents;
    month.tickets += row.tickets;
    months.set(row.month, month);
  }
  const { n, last } = (summary!.results[0] as { n: number; last: string | null }) ?? { n: 0, last: null };
  return { year, count: n, lastDate: last, months: [...months.values()] };
}
