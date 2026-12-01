// The balance and the result as two columns with a total each: what the screen shows and what the PDF prints, so the
// two never differ. A line can be an account (the screen opens its lines) or a line of its own, such as Winst 2026.

import type { BalanceReport, ResultReport } from "../../../shared/ledger-types";
import { formatEuro } from "../../../shared/money";

export type ReportLine = { group: string } | { text: string; cents: number; account: { code: string; name: string } | null };
export type ReportColumn = { title: string; lines: ReportLine[]; total: { text: string; cents: number } };
export type TwoColumnReport = { columns: [ReportColumn, ReportColumn]; closing: string | null };

const accountLine = (row: { code: string; name: string; cents: number }): ReportLine => ({
  text: `${row.code} ${row.name}`,
  cents: row.cents,
  account: { code: row.code, name: row.name },
});

/** The title of a result line on a balance: `Winst 2026` or `Verlies 2026`. */
export const resultTitle = (year: number, cents: number): string => `${cents < 0 ? "Verlies" : "Winst"} ${year}`;

/** `Resultaat: winst € 5,00`, `Resultaat: verlies € 5,00` (the amount never has a minus), `Resultaat: € 0,00`. */
export const resultText = (cents: number, year?: number): string => {
  const what = cents === 0 ? "" : `${cents > 0 ? "winst" : "verlies"} `;
  return `${year === undefined ? "Resultaat" : `Resultaat ${year}`}: ${what}${formatEuro(Math.abs(cents))}`;
};

/** Bezittingen left; right Eigen vermogen (with the result not yet booked, a line per year) and Schulden. */
export function balanceColumns(data: BalanceReport): TwoColumnReport {
  const of = (kind: BalanceReport["rows"][number]["kind"]) => data.rows.filter((row) => row.kind === kind).map(accountLine);
  const debts = of("liability");
  return {
    columns: [
      { title: "Bezittingen", lines: of("asset"), total: { text: "Totaal bezittingen", cents: data.assetsCents } },
      {
        title: "Eigen vermogen en schulden",
        lines: [
          { group: "Eigen vermogen" },
          ...of("equity"),
          ...data.resultByYear.map((item): ReportLine => ({ text: resultTitle(item.year, item.cents), cents: item.cents, account: null })),
          { group: "Schulden" },
          // Nothing owed is said, not left blank: the penningmeester sees there are no debts rather than wondering.
          ...(debts.length > 0 ? debts : [{ text: "Geen schulden", cents: 0, account: null }]),
        ],
        total: { text: "Totaal eigen vermogen en schulden", cents: data.liabilitiesAndEquityCents + data.resultCents },
      },
    ],
    closing: null,
  };
}

/** Kosten left, Opbrengsten right, each with its total, and the result under both. */
export function resultColumns(data: ResultReport): TwoColumnReport {
  const column = (title: string, kind: "expense" | "income", totalName: string): ReportColumn => {
    const rows = data.rows.filter((row) => row.kind === kind);
    return { title, lines: rows.map(accountLine), total: { text: totalName, cents: rows.reduce((sum, row) => sum + row.cents, 0) } };
  };
  return {
    columns: [column("Kosten", "expense", "Totaal kosten"), column("Opbrengsten", "income", "Totaal opbrengsten")],
    closing: resultText(data.resultCents),
  };
}
