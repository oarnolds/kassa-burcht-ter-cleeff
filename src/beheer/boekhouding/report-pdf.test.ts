import { describe, expect, it } from "vitest";
import { formatEuro } from "../../../shared/money";
import type { PdfItem } from "./pdf";
import { textWidth } from "./pdf";
import type { TwoColumnReport } from "./report-columns";
import { reportPage } from "./report-pdf";
import { longDate } from "./year-labels";

type Text = Extract<PdfItem, { kind: "text" }>;
const texts = (items: PdfItem[]) => items.filter((item): item is Text => item.kind === "text");
const find = (items: PdfItem[], text: string) => {
  const found = texts(items).filter((item) => item.text === text);
  expect(found, `one "${text}"`).toHaveLength(1);
  return found[0]!;
};
const rightEdge = (item: Text) => item.x + textWidth(item.text, item.size);

const line = (text: string, cents: number) => ({ text, cents, account: null });
const balance: TwoColumnReport = {
  columns: [
    {
      title: "Bezittingen",
      lines: [line("0130 Speeltoestellen en inventaris", 17310020), line("0135 Afschrijving speeltoestellen en inventaris", -7621239), line("1010 ING betaalrekening", 2093060)],
      total: { text: "Totaal bezittingen", cents: 222416_21 },
    },
    {
      title: "Eigen vermogen en schulden",
      lines: [{ group: "Eigen vermogen" }, line("1400 Eigen vermogen", 21780945), line("Winst 2026", 460676), { group: "Schulden" }, line("Geen schulden", 0)],
      total: { text: "Totaal eigen vermogen en schulden", cents: 222416_21 },
    },
  ],
  closing: null,
};
const input = { title: "Balans per 1 december 2026", report: balance, madeOn: "1 december 2026" };

describe("longDate", () => {
  it("writes a day in full Dutch", () => {
    expect(longDate("2026-12-01")).toBe("1 december 2026");
    expect(longDate("2026-01-01")).toBe("1 januari 2026");
  });
});

describe("reportPage", () => {
  it("is an A4 on its side with the logo, the name of the speeltuin, the title and the day it was made", () => {
    const page = reportPage(input, new Uint8Array([1]));
    expect([page.width, page.height]).toEqual([842, 595]);
    expect(page.title).toBe("Balans per 1 december 2026");
    expect(page.items.some((item) => item.kind === "image")).toBe(true);
    expect(find(page.items, "BURCHT TER CLEEFF").font).toBe("bold");
    expect(find(page.items, "Balans per 1 december 2026").size).toBeGreaterThan(find(page.items, "Bezittingen").size);
    expect(find(page.items, "Gemaakt op 1 december 2026").y).toBeLessThan(find(page.items, "Totaal bezittingen").y);
  });

  it("leaves the image out without a logo", () => {
    const page = reportPage(input, null);
    expect(page.items.some((item) => item.kind === "image")).toBe(false);
    expect(page.image).toBeNull();
  });

  it("puts both columns side by side, every amount at its column's right edge, and the two totals on one line", () => {
    const { items } = reportPage(input, null);
    expect(find(items, "Eigen vermogen en schulden").x).toBeGreaterThan(find(items, "Bezittingen").x + 300);
    expect(find(items, "Eigen vermogen en schulden").y).toBe(find(items, "Bezittingen").y);
    const leftAmounts = [17310020, -7621239, 2093060].map((cents) => find(items, formatEuro(cents)));
    leftAmounts.forEach((amount) => expect(rightEdge(amount)).toBeCloseTo(rightEdge(leftAmounts[0]!)));
    expect(find(items, formatEuro(0)).y).toBeLessThan(find(items, "Schulden").y);
    // Row by row at the same height, a small heading counting as a row, and a light line above every row of both.
    expect(find(items, "Eigen vermogen").y).toBe(find(items, "0130 Speeltoestellen en inventaris").y);
    expect(find(items, "1400 Eigen vermogen").y).toBe(find(items, "0135 Afschrijving speeltoestellen en inventaris").y);
    expect(find(items, "Winst 2026").y).toBe(find(items, "1010 ING betaalrekening").y);
    const lightLines = (x: number) => items.filter((item) => item.kind === "line" && item.width < 1 && item.x1 === x).map((item) => (item as { y1: number }).y1);
    const [left, rightLines] = [lightLines(find(items, "Bezittingen").x - 6), lightLines(find(items, "Eigen vermogen en schulden").x - 6)];
    expect(rightLines).toHaveLength(5);
    expect(rightLines.slice(0, left.length)).toEqual(left);
    // The totals: the same line, though the right column has more lines than the left.
    expect(find(items, "Totaal bezittingen").y).toBe(find(items, "Totaal eigen vermogen en schulden").y);
    const totals = texts(items).filter((item) => item.text === formatEuro(222416_21));
    expect(totals).toHaveLength(2);
    expect(totals[0]!.y).toBe(totals[1]!.y);
    expect(totals.every((total) => total.font === "bold")).toBe(true);
    expect(totals[0]!.y).toBeLessThan(find(items, "Geen schulden").y);
  });

  it("shortens a name too long for its column, and keeps all lines above the footer however many there are", () => {
    const many: TwoColumnReport = {
      columns: [
        { title: "Kosten", lines: Array.from({ length: 30 }, (_, i) => line(`${4300 + i} ${"Een heel lange naam van een rekening ".repeat(3)}`, 1000)), total: { text: "Totaal kosten", cents: 30000 } },
        { title: "Opbrengsten", lines: [line("8020 Subsidie gemeente", 50000)], total: { text: "Totaal opbrengsten", cents: 50000 } },
      ],
      closing: "Resultaat: winst € 200,00",
    };
    const { items } = reportPage({ title: "Winst en verlies", report: many, madeOn: "1 december 2026" }, null);
    const names = texts(items).filter((item) => item.text.startsWith("43"));
    expect(names).toHaveLength(30);
    names.forEach((name) => expect(name.text.endsWith("…")).toBe(true));
    names.forEach((name) => expect(rightEdge(name)).toBeLessThan(find(items, "Opbrengsten").x - 60));
    const footer = find(items, "Gemaakt op 1 december 2026");
    expect(find(items, "Resultaat: winst € 200,00").y).toBeGreaterThan(footer.y);
    expect(Math.min(...names.map((name) => name.y))).toBeGreaterThan(find(items, "Totaal kosten").y);
  });
});
