import { screen, waitFor, within } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { mockApi, mockLoggedIn, renderAt, rowIn, user } from "../../test-utils";
import { base, yearData } from "./ledger-test-data";

const page = "/beheer/boekhouding/jaar/2027/afdruk";
/** As formatEuro writes it: a non-breaking space after the euro sign. */
const eur = (text: string) => text.replaceAll("€ ", "€\u00a0");
/** The texts of the cells of the one row with `row` in it, in the region `section`. */
const cellsOf = (section: string, row: string) =>
  rowIn(section, row)
    .getAllByRole("cell")
    .map((cell: HTMLElement) => cell.textContent);

afterEach(() => {
  vi.restoreAllMocks();
});

it("prints the balance and the result", async () => {
  const print = vi.spyOn(window, "print").mockImplementation(() => {});
  mockLoggedIn();
  mockApi({ [`${base}/year/2027/export`]: yearData() });
  renderAt(page);
  expect(await screen.findByRole("heading", { name: "Jaaroverzicht 2027" })).toBeInTheDocument();
  expect(await screen.findByText("Afgesloten op 4-2-2028")).toBeInTheDocument();
  expect(screen.queryByText("Voorlopig")).not.toBeInTheDocument();

  // The balance in two columns, side by side on paper: Bezittingen left, Eigen vermogen en schulden right.
  const assets = screen.getByRole("region", { name: "Bezittingen" });
  const right = screen.getByRole("region", { name: "Eigen vermogen en schulden" });
  expect(assets.compareDocumentPosition(right) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  expect(assets.parentElement).toBe(right.parentElement);
  expect(assets.parentElement).toHaveClass("md:grid-cols-2", "print:grid-cols-2");
  // Each side keeps the begin and the end of the year.
  for (const side of [assets, right]) {
    expect(within(side).getByRole("columnheader", { name: "1-1-2027" })).toBeInTheDocument();
    expect(within(side).getByRole("columnheader", { name: "31-12-2027" })).toBeInTheDocument();
  }
  expect(cellsOf("Bezittingen", "1010 ING betaalrekening")).toEqual(["1010 ING betaalrekening", eur("€ 5.000,00"), eur("€ 5.098,00")]);
  expect(cellsOf("Bezittingen", "0135")).toEqual(["0135 Afschrijving speeltoestellen en inventaris", eur("-€ 9.021,20"), eur("-€ 9.221,20")]);
  expect(cellsOf("Bezittingen", "Totaal bezittingen")).toEqual(["Totaal bezittingen", eur("€ 5.474,80"), eur("€ 5.372,80")]);
  expect(within(assets).queryByText(/1700/)).not.toBeInTheDocument();
  expect(cellsOf("Eigen vermogen en schulden", "1700 Nog te betalen")).toEqual(["1700 Nog te betalen", eur("€ 300,00"), eur("€ 300,00")]);
  // The result not yet booked: a year with no line at the begin has an empty cell there; a loss has its minus.
  expect(cellsOf("Eigen vermogen en schulden", "Verlies 2027")).toEqual(["Verlies 2027", "", eur("-€ 102,00")]);
  expect(cellsOf("Eigen vermogen en schulden", "Totaal eigen vermogen en schulden")).toEqual([
    "Totaal eigen vermogen en schulden",
    eur("€ 5.474,80"),
    eur("€ 5.372,80"),
  ]);
  expect(screen.queryByText("Resultaat nog niet geboekt")).not.toBeInTheDocument();

  // The result in two columns, Kosten left and Opbrengsten right, next to the year before.
  const costs = screen.getByRole("region", { name: "Kosten" });
  const income = screen.getByRole("region", { name: "Opbrengsten" });
  expect(costs.compareDocumentPosition(income) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  expect(costs.parentElement).toHaveClass("md:grid-cols-2", "print:grid-cols-2");
  for (const side of [costs, income]) {
    expect(within(side).getByRole("columnheader", { name: "2027" })).toBeInTheDocument();
    expect(within(side).getByRole("columnheader", { name: "2026" })).toBeInTheDocument();
  }
  expect(within(costs).queryByText(/8012/)).not.toBeInTheDocument();
  expect(cellsOf("Opbrengsten", "8012 Entree")).toEqual(["8012 Entree", eur("€ 120,00"), eur("€ 110,00")]);
  expect(cellsOf("Kosten", "4514 Diversen")).toEqual(["4514 Diversen", eur("€ 25,00"), eur("€ 18,00")]);
  expect(cellsOf("Kosten", "Totaal kosten")).toEqual(["Totaal kosten", eur("€ 225,00"), eur("€ 218,00")]);
  expect(cellsOf("Opbrengsten", "Totaal opbrengsten")).toEqual(["Totaal opbrengsten", eur("€ 123,00"), eur("€ 110,00")]);
  // Under both, the result in words, the amount without a minus.
  expect(screen.getByText("Resultaat: verlies € 102,00")).toBeInTheDocument();
  expect(screen.getByText("Resultaat 2026: verlies € 108,00")).toBeInTheDocument();

  // On paper only the overview: the menus and the button stay off.
  expect(screen.getByRole("navigation", { name: "Beheer" })).toHaveClass("print:hidden");
  expect(screen.getByRole("navigation", { name: "Boekhouding" })).toHaveClass("print:hidden");
  const button = screen.getByRole("button", { name: "Afdrukken" });
  expect(button).toHaveClass("print:hidden");
  // Opened without ?print=1 it waits for the button.
  expect(print).not.toHaveBeenCalled();
  await user().click(button);
  expect(print).toHaveBeenCalledTimes(1);
});

it("prints an open year as Voorlopig, right away when the PDF button opened it", async () => {
  const print = vi.spyOn(window, "print").mockImplementation(() => {});
  mockLoggedIn();
  mockApi({ [`${base}/year/2027/export`]: yearData({ status: "open", events: [] }) });
  renderAt(`${page}?print=1`);
  expect(await screen.findByRole("heading", { name: "Jaaroverzicht 2027" })).toBeInTheDocument();
  expect(await screen.findByText("Voorlopig")).toBeInTheDocument();
  expect(await screen.findByRole("region", { name: "Balans" })).toBeInTheDocument();
  await waitFor(() => expect(print).toHaveBeenCalledTimes(1));
});

it("puts the notes on top of the Excel and the PDF", async () => {
  const notes = ["Boekingen tot en met 24-11-2027 komen uit elders; hun bijlagen staan daar.", "Tot 21-11-2027 staat het op twee rekeningen."];
  mockLoggedIn();
  mockApi({ [`${base}/year/2027/export`]: yearData({ notes }) });
  renderAt(page);
  const first = await screen.findByText(notes[0]!);
  const second = screen.getByText(notes[1]!);
  const title = screen.getByRole("heading", { name: "Jaaroverzicht 2027" });
  expect(title.compareDocumentPosition(first) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  expect(first.compareDocumentPosition(second) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  expect(second.compareDocumentPosition(screen.getByRole("region", { name: "Balans" })) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
});

it("says when the overview cannot be fetched", async () => {
  mockLoggedIn();
  mockApi({ [`${base}/year/2027/export`]: [500, { error: "server" }] });
  renderAt(page);
  expect(await screen.findByRole("alert")).toHaveTextContent("Er ging iets mis. Probeer het opnieuw.");
});

it("prints a result per year in the begin and the end column of the balance, and winst without a minus", async () => {
  mockLoggedIn();
  const data = yearData();
  mockApi({
    [`${base}/year/2027/export`]: yearData({
      opening: { ...data.opening, resultCents: 5000, resultByYear: [{ year: 2026, cents: 5000 }], liabilitiesAndEquityCents: data.opening.assetsCents - 5000 },
      closing: {
        ...data.closing,
        resultCents: 1000,
        resultByYear: [
          { year: 2026, cents: 5000 },
          { year: 2027, cents: -4000 },
        ],
        liabilitiesAndEquityCents: data.closing.assetsCents - 1000,
      },
      result: { ...data.result, resultCents: 4200, previousResultCents: null, rows: data.result.rows.map((row) => ({ ...row, previousCents: null })) },
    }),
  });
  renderAt(page);
  await screen.findByRole("region", { name: "Eigen vermogen en schulden" });
  expect(cellsOf("Eigen vermogen en schulden", "Winst 2026")).toEqual(["Winst 2026", eur("€ 50,00"), eur("€ 50,00")]);
  expect(cellsOf("Eigen vermogen en schulden", "Verlies 2027")).toEqual(["Verlies 2027", "", eur("-€ 40,00")]);
  expect(cellsOf("Bezittingen", "Totaal bezittingen")).toEqual(["Totaal bezittingen", eur("€ 5.474,80"), eur("€ 5.372,80")]);
  expect(cellsOf("Eigen vermogen en schulden", "Totaal eigen vermogen en schulden")).toEqual([
    "Totaal eigen vermogen en schulden",
    eur("€ 5.474,80"),
    eur("€ 5.372,80"),
  ]);
  expect(screen.getByText("Resultaat: winst € 42,00")).toBeInTheDocument();
  // No year before: no second line.
  expect(screen.queryByText(/^Resultaat 2026/)).not.toBeInTheDocument();
});

it("calls the result of a year Resultaat when it changes sign between the begin and the end", async () => {
  mockLoggedIn();
  const data = yearData();
  mockApi({
    [`${base}/year/2027/export`]: yearData({
      opening: { ...data.opening, resultCents: 5000, resultByYear: [{ year: 2026, cents: 5000 }], liabilitiesAndEquityCents: data.opening.assetsCents - 5000 },
      closing: { ...data.closing, resultCents: -3000, resultByYear: [{ year: 2026, cents: -3000 }], liabilitiesAndEquityCents: data.closing.assetsCents + 3000 },
    }),
  });
  renderAt(page);
  await screen.findByRole("region", { name: "Eigen vermogen en schulden" });
  expect(cellsOf("Eigen vermogen en schulden", "Resultaat 2026")).toEqual(["Resultaat 2026", eur("€ 50,00"), eur("-€ 30,00")]);
  expect(screen.queryByText("Winst 2026")).not.toBeInTheDocument();
  expect(screen.queryByText("Verlies 2026")).not.toBeInTheDocument();
});
