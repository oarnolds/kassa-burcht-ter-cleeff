import { screen, waitFor, within } from "@testing-library/react";
import { expect, it } from "vitest";
import { calls, mockApi, mockLoggedIn, renderAt, rowIn, tap, user } from "../../test-utils";
import { base } from "./ledger-test-data";

/** As formatEuro writes it: a non-breaking space after the euro sign. */
const eur = (text: string) => text.replaceAll("€ ", "€\u00a0");
const cellsOf = (section: string, row: string) =>
  rowIn(section, row)
    .getAllByRole("cell")
    .map((cell: HTMLElement) => cell.textContent);
const before = String(new Date().getFullYear() - 1);
const emptyBalance = { date: "2027-03-31", rows: [], assetsCents: 0, liabilitiesAndEquityCents: 0, resultCents: 0, resultByYear: [] };
/** A balance with 2.500 in the bank, 500 owed and a result of 2.000 on top of equity of 0, as the Worker sends it. */
const balance = (extra: Record<string, unknown> = {}) => ({
  date: "2027-03-31",
  rows: [
    { code: "1010", name: "ING betaalrekening", kind: "asset", cents: 250000 },
    { code: "0135", name: "Afschrijving", kind: "asset", cents: -10000 },
    { code: "1400", name: "Eigen vermogen", kind: "equity", cents: 10000 },
    { code: "1700", name: "Nog te betalen", kind: "liability", cents: 50000 },
  ],
  assetsCents: 240000,
  liabilitiesAndEquityCents: 60000,
  resultCents: 180000,
  resultByYear: [{ year: 2026, cents: 180000 }],
  ...extra,
});

const result = {
  from: "2027-01-01",
  to: "2027-03-31",
  rows: [
    { code: "4501", name: "Inkoop kiosk", kind: "expense", cents: 41280, previousCents: 30000 },
    { code: "8020", name: "Subsidie gemeente", kind: "income", cents: 609147, previousCents: null },
  ],
  resultCents: 567867,
  previousResultCents: null,
};

it("opens an account's lines from the result", async () => {
  mockLoggedIn();
  mockApi({
    [`${base}/reports/result`]: result,
    [`${base}/reports/balance`]: emptyBalance,
    [`${base}/reports/account/4501`]: {
      code: "4501",
      openingCents: 0,
      lines: [{ entryId: "e1", number: 7, date: "2027-01-04", description: "Factuur Goodoo", amountCents: 41280, runningCents: 41280 }],
    },
  });
  renderAt("/beheer/boekhouding/rapporten");
  await tap("Winst en verlies");
  await user().click(await screen.findByRole("button", { name: /4501 Inkoop kiosk/ }));
  const line = await screen.findByRole("link", { name: /Factuur Goodoo/ });
  expect(line).toHaveAttribute("href", "/beheer/boekhouding/boekingen/e1");
  await waitFor(() => expect(calls("GET").some((c) => c.url.startsWith(`${base}/reports/account/4501?from=`))).toBe(true));
  expect(calls("GET").find((c) => c.url.startsWith(`${base}/reports/account/4501`))!.url).toMatch(/from=\d{4}-01-01&to=\d{4}-\d{2}-\d{2}/);
});

it("shows the year before next to the result, with empty cells where there is none", async () => {
  mockLoggedIn();
  mockApi({ [`${base}/reports/result`]: result });
  renderAt("/beheer/boekhouding/rapporten");
  await tap("Winst en verlies");
  const costs = within(await screen.findByRole("region", { name: "Kosten" }));
  expect(costs.getByRole("columnheader", { name: "Dit jaar" })).toBeInTheDocument();
  expect(costs.getByRole("columnheader", { name: before })).toBeInTheDocument();
  expect(screen.getByRole("button", { name: /4501 Inkoop kiosk/ }).closest("tr")).toHaveTextContent("€ 300,00");
  expect(screen.getByRole("button", { name: /8020 Subsidie gemeente/ }).closest("tr")).not.toHaveTextContent("€ 0,00");
});

it("lays the result out in two columns: Kosten on the left, Opbrengsten on the right, each with its total", async () => {
  mockLoggedIn();
  mockApi({
    [`${base}/reports/result`]: {
      ...result,
      rows: [
        { ...result.rows[0]!, previousCents: 30000 },
        { code: "4514", name: "Onderhoud", kind: "expense", cents: 1000, previousCents: 0 },
        { ...result.rows[1]!, previousCents: 0 },
      ],
      previousResultCents: -30000,
    },
  });
  renderAt("/beheer/boekhouding/rapporten");
  await tap("Winst en verlies");
  const costs = await screen.findByRole("region", { name: "Kosten" });
  const income = screen.getByRole("region", { name: "Opbrengsten" });
  expect(costs.compareDocumentPosition(income) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  expect(costs.parentElement).toBe(income.parentElement);
  // Side by side from a tablet up and always on paper, stacked on a phone.
  expect(costs.parentElement).toHaveClass("md:grid-cols-2", "print:grid-cols-2");
  expect(within(costs).getByRole("heading", { name: "Kosten" })).toBeInTheDocument();
  expect(within(income).getByRole("heading", { name: "Opbrengsten" })).toBeInTheDocument();
  // Each account is in its own column.
  expect(within(costs).getByRole("button", { name: /4501 Inkoop kiosk/ })).toBeInTheDocument();
  expect(within(costs).queryByRole("button", { name: /8020/ })).not.toBeInTheDocument();
  expect(within(income).getByRole("button", { name: /8020 Subsidie gemeente/ })).toBeInTheDocument();
  expect(within(income).queryByRole("button", { name: /4501/ })).not.toBeInTheDocument();
  // And its own total.
  expect(cellsOf("Kosten", "Totaal kosten")).toEqual(["Totaal kosten", eur("€ 422,80"), eur("€ 300,00")]);
  expect(cellsOf("Opbrengsten", "Totaal opbrengsten")).toEqual(["Totaal opbrengsten", eur("€ 6.091,47"), eur("€ 0,00")]);
});

it("says winst or verlies under the two columns, without a minus", async () => {
  mockLoggedIn();
  mockApi({ [`${base}/reports/result`]: result });
  renderAt("/beheer/boekhouding/rapporten");
  await tap("Winst en verlies");
  expect(await screen.findByText("Resultaat: winst € 5.678,67")).toBeInTheDocument();
  // No previous year: no second line.
  expect(screen.queryByText(new RegExp(`^Resultaat ${before}`))).not.toBeInTheDocument();
});

it("says verlies with the amount unsigned, and the result of the year before on a second line", async () => {
  mockLoggedIn();
  mockApi({
    [`${base}/reports/result`]: {
      ...result,
      rows: [{ code: "4501", name: "Inkoop kiosk", kind: "expense", cents: 5000, previousCents: 0 }],
      resultCents: -5000,
      previousResultCents: 8000,
    },
  });
  renderAt("/beheer/boekhouding/rapporten");
  await tap("Winst en verlies");
  expect(await screen.findByText("Resultaat: verlies € 50,00")).toBeInTheDocument();
  expect(screen.getByText(`Resultaat ${before}: winst € 80,00`)).toBeInTheDocument();
  expect(screen.queryByText(/-€/)).not.toBeInTheDocument();
});

it("says only the amount when the result is exactly nothing", async () => {
  mockLoggedIn();
  mockApi({ [`${base}/reports/result`]: { ...result, rows: [], resultCents: 0, previousResultCents: -300 } });
  renderAt("/beheer/boekhouding/rapporten");
  await tap("Winst en verlies");
  expect(await screen.findByText("Resultaat: € 0,00")).toBeInTheDocument();
  expect(screen.getByText(`Resultaat ${before}: verlies € 3,00`)).toBeInTheDocument();
});

it("shows the balance on a date in two columns: Bezittingen, and Eigen vermogen en schulden with the result", async () => {
  mockLoggedIn();
  mockApi({ [`${base}/reports/balance`]: balance() });
  renderAt("/beheer/boekhouding/rapporten");
  const assets = await screen.findByRole("region", { name: "Bezittingen" });
  const right = screen.getByRole("region", { name: "Eigen vermogen en schulden" });
  expect(assets.compareDocumentPosition(right) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  expect(assets.parentElement).toBe(right.parentElement);
  expect(assets.parentElement).toHaveClass("md:grid-cols-2", "print:grid-cols-2");
  expect(within(assets).getByRole("button", { name: /1010 ING betaalrekening/ })).toBeInTheDocument();
  expect(cellsOf("Bezittingen", "0135")).toEqual(["0135 Afschrijving", eur("-€ 100,00")]);
  expect(cellsOf("Bezittingen", "Totaal bezittingen")).toEqual(["Totaal bezittingen", eur("€ 2.400,00")]);
  expect(within(assets).queryByRole("button", { name: /1700/ })).not.toBeInTheDocument();
  // Right: Eigen vermogen, the result of the year, then Schulden, then the total.
  const order = within(right)
    .getAllByRole("row")
    .map((row) => row.firstElementChild!.textContent);
  expect(order).toEqual(["Eigen vermogen", "1400 Eigen vermogen", "Winst 2026", "Schulden", "1700 Nog te betalen", "Totaal eigen vermogen en schulden"]);
  expect(cellsOf("Eigen vermogen en schulden", "Winst 2026")).toEqual(["Winst 2026", eur("€ 1.800,00")]);
  expect(cellsOf("Eigen vermogen en schulden", "Totaal eigen vermogen en schulden")).toEqual(["Totaal eigen vermogen en schulden", eur("€ 2.400,00")]);
  expect(screen.queryByText("Resultaat nog niet geboekt")).not.toBeInTheDocument();
});

it("shows a loss on the balance with a minus, a line per open year, and leaves the closed ones out", async () => {
  mockLoggedIn();
  mockApi({
    [`${base}/reports/balance`]: balance({
      assetsCents: 240000,
      liabilitiesAndEquityCents: 60000,
      resultCents: 180000,
      resultByYear: [
        { year: 2026, cents: 200000 },
        { year: 2027, cents: -20000 },
      ],
    }),
  });
  renderAt("/beheer/boekhouding/rapporten");
  await screen.findByRole("region", { name: "Eigen vermogen en schulden" });
  expect(cellsOf("Eigen vermogen en schulden", "Winst 2026")).toEqual(["Winst 2026", eur("€ 2.000,00")]);
  expect(cellsOf("Eigen vermogen en schulden", "Verlies 2027")).toEqual(["Verlies 2027", eur("-€ 200,00")]);
  // The column adds up visibly, and equals the total on the left.
  expect(cellsOf("Eigen vermogen en schulden", "Totaal eigen vermogen en schulden")[1]).toBe(eur("€ 2.400,00"));
  expect(cellsOf("Bezittingen", "Totaal bezittingen")[1]).toBe(eur("€ 2.400,00"));
});

it("has no result line on the balance when nothing is unbooked", async () => {
  mockLoggedIn();
  mockApi({ [`${base}/reports/balance`]: balance({ liabilitiesAndEquityCents: 240000, resultCents: 0, resultByYear: [] }) });
  renderAt("/beheer/boekhouding/rapporten");
  const right = await screen.findByRole("region", { name: "Eigen vermogen en schulden" });
  expect(within(right).queryByText(/^(Winst|Verlies) \d{4}$/)).not.toBeInTheDocument();
  expect(cellsOf("Eigen vermogen en schulden", "Totaal eigen vermogen en schulden")[1]).toBe(eur("€ 2.400,00"));
});

it("lays the years next to each other in the Meerjarenoverzicht, the earlier years marked as from e-Boekhouden", async () => {
  mockLoggedIn();
  mockApi({
    [`${base}/reports/years`]: {
      years: [2024, 2025, 2027],
      rows: [
        { code: "4301", name: "Huur", kind: "expense", cents: [120000, null, 130000] },
        { code: "8010", name: "Verhuur", kind: "income", cents: [50000, 60000, 70000] },
      ],
      results: [-70000, 60000, -60000],
    },
  });
  renderAt("/beheer/boekhouding/rapporten");
  await tap("Meerjarenoverzicht");
  expect(await screen.findByRole("columnheader", { name: "2024 uit e-Boekhouden" })).toBeInTheDocument();
  expect(screen.getByRole("columnheader", { name: "2025 uit e-Boekhouden" })).toBeInTheDocument();
  expect(screen.getByRole("columnheader", { name: "2027" })).toBeInTheDocument();
  const cells = (row: string) =>
    rowIn("Winst en verlies per jaar", row)
      .getAllByRole("cell")
      .map((cell: HTMLElement) => cell.textContent!.replace(/\s+/g, " "));
  expect(cells("4301 Huur")).toEqual(["4301 Huur", "€ 1.200,00", "", "€ 1.300,00"]);
  expect(cells("8010 Verhuur")).toEqual(["8010 Verhuur", "€ 500,00", "€ 600,00", "€ 700,00"]);
  expect(cells("Resultaat")).toEqual(["Resultaat", "-€ 700,00", "€ 600,00", "-€ 600,00"]);
  // Income first, then costs, as in the result.
  const rows = within(screen.getByRole("region", { name: "Winst en verlies per jaar" }))
    .getAllByRole("row")
    .map((row) => row.firstElementChild!.textContent);
  expect(rows.slice(1)).toEqual(["Opbrengsten", "8010 Verhuur", "Kosten", "4301 Huur", "Resultaat"]);
});
