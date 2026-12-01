import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { expect, it } from "vitest";
import { businessDate, monthOf } from "../../shared/time";
import type { MollieOnlineYear, MonthReport } from "../../shared/types";
import { calls, mockApi, mockLoggedIn, renderAt, rowIn, user } from "../test-utils";

const statiegeld = { qty: 40, cashCents: 600, pinCents: 0, totalCents: 600 };
const month: MonthReport = {
  month: "2026-07",
  totals: { cashCents: 660, pinCents: 0, totalCents: 660, saleCount: 3 },
  days: [
    { date: "2026-07-30", cashCents: 960, pinCents: 0, totalCents: 960, saleCount: 2 },
    { date: "2026-07-31", cashCents: -300, pinCents: 0, totalCents: -300, saleCount: 1 },
  ],
  byCategory: [{ categoryId: "statiegeld", categoryName: "Statiegeld", ...statiegeld }],
  byProduct: [{ productId: "statiegeld", name: "Statiegeld", categoryName: "Statiegeld", ...statiegeld }],
};

it("shows a month, with the pin total per day and both downloads", async () => {
  mockLoggedIn();
  mockApi({ "/api/admin/reports/month": month });
  renderAt("/beheer/rapporten?maand=2026-07");
  expect(await screen.findByRole("row", { name: /30-07-2026.*9,60.*0,00.*9,60.*2/ })).toBeInTheDocument();
  expect(screen.getByRole("row", { name: /31-07-2026.*-€\s3,00/ })).toBeInTheDocument();
  expect(calls("GET").some((c) => c.url === "/api/admin/reports/month?month=2026-07")).toBe(true);
  expect(screen.getByRole("link", { name: "Download dagtotalen (CSV)" })).toHaveAttribute("href", "/api/admin/reports/month.csv?month=2026-07&kind=days");
  expect(screen.getByRole("link", { name: "Download losse verkopen (CSV)" })).toHaveAttribute("href", "/api/admin/reports/month.csv?month=2026-07&kind=sales");
  expect(screen.getByRole("link", { name: "30-07-2026" })).toHaveAttribute("href", "/beheer/rapporten?dag=2026-07-30");
  expect(rowIn("Per dag", "Hele maand").getAllByText("€ 6,60")).toHaveLength(2); // contant and total
  expect(rowIn("Per categorie", "Statiegeld").getByText("40")).toBeInTheDocument();
  expect(rowIn("Per product", "Statiegeld").getAllByText("€ 6,00")).toHaveLength(2);
});

it("shows one day per category and per product, split into contant and pin", async () => {
  mockLoggedIn();
  mockApi({ "/api/admin/reports/day": { date: "2026-07-30", totals: month.days[0], byCategory: month.byCategory, byProduct: month.byProduct } });
  renderAt("/beheer/rapporten?dag=2026-07-30");
  expect(await screen.findByRole("heading", { name: "30-07-2026" })).toBeInTheDocument();
  expect(await screen.findAllByRole("row", { name: /Statiegeld.*40.*6,00.*0,00.*6,00/ })).toHaveLength(2); // one category row, one product row
  expect(calls("GET").some((c) => c.url === "/api/admin/reports/day?date=2026-07-30")).toBe(true);
  expect(screen.getByRole("link", { name: "Bekijk de verkopen van deze dag" })).toHaveAttribute("href", "/beheer/verkopen?datum=2026-07-30");
  expect(screen.getByRole("link", { name: "Terug naar de maand" })).toHaveAttribute("href", "/beheer/rapporten?maand=2026-07");
});

it("opens on the current month", async () => {
  const now = monthOf(businessDate(new Date().toISOString()));
  mockLoggedIn();
  mockApi({ "/api/admin/reports/month": { ...month, month: now } });
  renderAt("/beheer/rapporten");
  await waitFor(() => expect(calls("GET").some((c) => c.url === `/api/admin/reports/month?month=${now}`)).toBe(true));
});

it("goes to another month with the month field", async () => {
  mockLoggedIn();
  mockApi({ "/api/admin/reports/month": month });
  renderAt("/beheer/rapporten?maand=2026-07");
  fireEvent.change(await screen.findByLabelText("Maand"), { target: { value: "2026-06" } });
  await waitFor(() => expect(calls("GET").some((c) => c.url === "/api/admin/reports/month?month=2026-06")).toBe(true));
});

it("says so when a month has no sales", async () => {
  mockLoggedIn();
  mockApi({ "/api/admin/reports/month": { month: "2026-01", totals: { cashCents: 0, pinCents: 0, totalCents: 0, saleCount: 0 }, days: [], byCategory: [], byProduct: [] } });
  renderAt("/beheer/rapporten?maand=2026-01");
  expect(await screen.findByText("Geen verkopen in deze maand.")).toBeInTheDocument();
});

const online: MollieOnlineYear = {
  year: 2026,
  count: 5,
  lastDate: "2026-11-26",
  months: [
    { month: "2026-03", entreeCents: 2615, lidmaatschapCents: 77450, verhuurCents: 108000, overigCents: 0, tickets: 0 },
    { month: "2026-07", entreeCents: 67640, lidmaatschapCents: 0, verhuurCents: 0, overigCents: 1250, tickets: 1127 },
  ],
};
const nothing: MollieOnlineYear = { year: 2026, count: 0, lastDate: null, months: [] };

it("shows the online sales through Mollie of the month's year, per month and kind, with a total", async () => {
  mockLoggedIn();
  mockApi({ "/api/admin/reports/month": month, "/api/admin/mollie-online": online });
  renderAt("/beheer/rapporten?maand=2026-07");
  const region = within(await screen.findByRole("region", { name: "Online via Mollie 2026" }));
  expect(await region.findByText("5 betalingen ingelezen, tot en met 26-11-2026.")).toBeInTheDocument();
  expect(region.getByRole("row", { name: /maart.*€\s26,15.*€\s774,50.*€\s1\.080,00.*€\s0,00.*€\s1\.880,65/ })).toBeInTheDocument();
  expect(region.getByRole("row", { name: /juli.*€\s676,40.*1127.*€\s12,50.*€\s688,90/ })).toBeInTheDocument();
  expect(region.getByRole("row", { name: /Heel 2026.*€\s702,55.*1127.*€\s774,50.*€\s1\.080,00.*€\s12,50.*€\s2\.569,55/ })).toBeInTheDocument();
  expect(calls("GET").some((c) => c.url === "/api/admin/mollie-online?year=2026")).toBe(true);
});

it("reads Mollie's export in the browser and sends no names, accounts or BICs", async () => {
  mockLoggedIn();
  let read = false;
  mockApi({
    "/api/admin/reports/month": month,
    "/api/admin/mollie-online": () => (read ? online : nothing),
    "POST /api/admin/mollie-online/import": () => {
      read = true;
      return { count: 1 };
    },
  });
  renderAt("/beheer/rapporten?maand=2026-07");
  const region = within(await screen.findByRole("region", { name: "Online via Mollie 2026" }));
  expect(await region.findByText("Nog niets ingelezen voor 2026.")).toBeInTheDocument();
  const csv = [
    "Datum,Betaalmethode,Valuta,Bedrag,Status,ID,Omschrijving,Naam consument,Rekening consument,BIC consument",
    "2026-07-04 10:12:00,ideal,EUR,1.80,paidout,tr_aaa111,Burcht ter Cleeff - 3x Dagkaartje,A. Jansen,NL00BANK0123456789,BANKNL2A",
  ].join("\n");
  await user().upload(region.getByLabelText("Mollie-export inlezen (CSV)"), new File([csv], "mollie.csv", { type: "text/csv" }));
  await waitFor(() => expect(calls("POST").filter((c) => c.url === "/api/admin/mollie-online/import")).toHaveLength(1));
  const body = calls("POST").find((c) => c.url === "/api/admin/mollie-online/import")!.body;
  expect(body).toEqual({ rows: [{ id: "tr_aaa111", date: "2026-07-04", amountCents: 180, refundedCents: 0, kind: "entree", tickets: 3 }] });
  expect(JSON.stringify(body)).not.toMatch(/Jansen|NL00BANK|BANKNL2A/);
  expect(await region.findByText("5 betalingen ingelezen, tot en met 26-11-2026.")).toBeInTheDocument();
});

it("says so when a file is not Mollie's export of payments", async () => {
  mockLoggedIn();
  mockApi({ "/api/admin/reports/month": month, "/api/admin/mollie-online": nothing });
  renderAt("/beheer/rapporten?maand=2026-07");
  const region = within(await screen.findByRole("region", { name: "Online via Mollie 2026" }));
  await region.findByText("Nog niets ingelezen voor 2026.");
  await user().upload(region.getByLabelText("Mollie-export inlezen (CSV)"), new File(["Datum;Bedrag\n2026-01-01;1,00"], "iets.csv", { type: "text/csv" }));
  expect(await region.findByText("Dit is geen export van betalingen uit Mollie. Download in Mollie bij Betalingen de export (CSV).")).toBeInTheDocument();
  expect(calls("POST")).toHaveLength(0);
});
