import { env } from "cloudflare:workers";
import { beforeEach, expect, it } from "vitest";
import type { MollieOnlineRow } from "../shared/mollie-export";
import type { MollieOnlineYear } from "../shared/types";
import { exportAll } from "../worker/db/maintenance";
import { api, asAdmin, resetData } from "./helpers";

const base = "/api/admin/mollie-online";
let cookie: string;

beforeEach(async () => {
  await resetData();
  cookie = (await asAdmin()).cookie;
});

const rows: MollieOnlineRow[] = [
  { id: "tr_a1", date: "2026-01-05", amountCents: 540, refundedCents: 0, kind: "entree", tickets: null },
  { id: "tr_a2", date: "2026-03-10", amountCents: 16000, refundedCents: 8000, kind: "verhuur", tickets: null },
  { id: "tr_a3", date: "2026-03-12", amountCents: 4800, refundedCents: 0, kind: "lidmaatschap", tickets: null },
  { id: "tr_a4", date: "2026-07-04", amountCents: 180, refundedCents: 0, kind: "entree", tickets: 3 },
  { id: "tr_a5", date: "2026-07-05", amountCents: 120, refundedCents: 0, kind: "entree", tickets: 2 },
  { id: "tr_a6", date: "2026-07-06", amountCents: 1250, refundedCents: 0, kind: "overig", tickets: null },
  { id: "tr_old", date: "2025-12-30", amountCents: 999, refundedCents: 0, kind: "entree", tickets: 1 },
];

const year = async (y: number) => (await api(`${base}?year=${y}`, { cookie })).json<MollieOnlineYear>();

it("keeps the online sales and gives them per month and kind, net of refunds", async () => {
  const answer = await api(`${base}/import`, { method: "POST", cookie, json: { rows } });
  expect(answer.status).toBe(200);
  expect(await answer.json()).toEqual({ count: 7 });
  expect(await year(2026)).toEqual({
    year: 2026,
    count: 6,
    lastDate: "2026-07-06",
    months: [
      { month: "2026-01", entreeCents: 540, lidmaatschapCents: 0, verhuurCents: 0, overigCents: 0, tickets: 0 },
      { month: "2026-03", entreeCents: 0, lidmaatschapCents: 4800, verhuurCents: 8000, overigCents: 0, tickets: 0 },
      { month: "2026-07", entreeCents: 300, lidmaatschapCents: 0, verhuurCents: 0, overigCents: 1250, tickets: 5 },
    ],
  });
});

it("reads the same file again without counting anything twice, and takes a changed refund", async () => {
  await api(`${base}/import`, { method: "POST", cookie, json: { rows } });
  const changed = rows.map((row) => (row.id === "tr_a4" ? { ...row, refundedCents: 180 } : row));
  expect(await (await api(`${base}/import`, { method: "POST", cookie, json: { rows: changed } })).json()).toEqual({ count: 7 });
  const july = (await year(2026)).months.find((month) => month.month === "2026-07")!;
  expect(july.entreeCents).toBe(120);
});

it("says nothing is read yet for a year without online sales", async () => {
  expect(await year(2026)).toEqual({ year: 2026, count: 0, lastDate: null, months: [] });
});

it("refuses rows that are not what the page sends, and anything with a name in it", async () => {
  const bad = [
    [{ ...rows[0], kind: "snoep" }],
    [{ ...rows[0], id: "Jan Jansen" }],
    [{ ...rows[0], refundedCents: 9999 }],
    [{ ...rows[0], name: "A. Jansen" }],
  ];
  for (const one of bad) expect((await api(`${base}/import`, { method: "POST", cookie, json: { rows: one } })).status).toBe(400);
});

it("is behind the beheer login, and goes into the weekly copy", async () => {
  expect((await api(`${base}?year=2026`)).status).toBe(401);
  await api(`${base}/import`, { method: "POST", cookie, json: { rows } });
  const copy = await exportAll(env.DB, new Date());
  expect(copy.ledger.mollie_online).toHaveLength(7);
});
