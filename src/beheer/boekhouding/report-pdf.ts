// The balance or the result as a PDF: one A4 on its side with the speeltuin's logo and name, the title, the two columns
// of the screen with their totals on one line, and the day it was made. Loaded with import() only when the
// penningmeester downloads one.

import { formatEuro } from "../../../shared/money";
import { BRAND_NAME } from "../../ui/Logo";
import { type PdfItem, type PdfPage, type Rgb, buildPdf, fitText, textWidth } from "./pdf";
import type { TwoColumnReport } from "./report-columns";

export type ReportPdfInput = { title: string; report: TwoColumnReport; madeOn: string };

// The house colours on white paper: ink, ink at 70% (the small headings), sand (the lines between rows), ink at 30%.
const INK: Rgb = [0.145, 0.149, 0.157];
const GREY: Rgb = [0.4, 0.404, 0.41];
const SAND: Rgb = [0.878, 0.882, 0.855];
const RULE: Rgb = [0.74, 0.74, 0.75];

const WIDTH = 842;
const HEIGHT = 595;
const MARGIN = 48;
const GAP = 36;
const COLUMN = (WIDTH - 2 * MARGIN - GAP) / 2;
const PAD = 6;
const LOGO = 36;
const FOOTER_Y = 28;
const LINE = 24;
const SIZE = 10;

export function reportPage(input: ReportPdfInput, logo: Uint8Array | null): PdfPage {
  const items: PdfItem[] = [];
  const text = (x: number, y: number, size: number, font: "regular" | "bold", value: string, color: Rgb = INK, spacing?: number) =>
    items.push({ kind: "text", x, y, size, font, text: value, color, ...(spacing ? { spacing } : {}) });
  const rule = (x: number, y: number, width: number, color: Rgb) => items.push({ kind: "line", x1: x, y1: y, x2: x + COLUMN, y2: y, width, color });
  const amountAt = (right: number, y: number, cents: number, font: "regular" | "bold", size: number) =>
    text(right - textWidth(formatEuro(cents), size), y, size, font, formatEuro(cents));

  // The logo and the name on one line, the title under it.
  const top = HEIGHT - MARGIN;
  if (logo) items.push({ kind: "image", x: MARGIN, y: top - LOGO, width: LOGO, height: LOGO, radius: 7 });
  text(logo ? MARGIN + LOGO + 12 : MARGIN, top - LOGO / 2 - 4.5, 13, "bold", BRAND_NAME, INK, 2.4);
  const titleY = top - LOGO - 38;
  text(MARGIN, titleY, 20, "bold", input.title);
  const headingY = titleY - 36;

  // The rows of the longer column must fit between the headings and the totals, the closing line and the footer;
  // a long report gets lower rows, never a second page.
  const room = headingY - 10 - (FOOTER_Y + 24 + (input.report.closing ? 40 : 0) + 34);
  const needed = Math.max(...input.report.columns.map((column) => column.lines.length * LINE));
  const scale = Math.min(1, room / Math.max(needed, 1));

  let bottom = headingY - 10;
  input.report.columns.forEach((column, index) => {
    const x = MARGIN + index * (COLUMN + GAP);
    const right = x + COLUMN - PAD;
    text(x + PAD, headingY, 12.5, "bold", column.title);
    let y = headingY - 10;
    // Every row as high as the next, a small heading too, each with its line above: row by row, the lines of both
    // columns stand at the same height.
    for (const line of column.lines) {
      rule(x, y, 0.75, SAND);
      if ("group" in line) {
        text(x + PAD, y - 16 * scale, 9, "bold", line.group, GREY);
        y -= LINE * scale;
        continue;
      }
      const amountWidth = textWidth(formatEuro(line.cents), SIZE);
      text(x + PAD, y - 16 * scale, SIZE, "regular", fitText(line.text, SIZE, COLUMN - 3 * PAD - amountWidth - 12));
      amountAt(right, y - 16 * scale, line.cents, "regular", SIZE);
      y -= LINE * scale;
    }
    bottom = Math.min(bottom, y);
  });

  // Both totals on one line, under the longer column.
  const totalY = bottom - 6;
  input.report.columns.forEach((column, index) => {
    const x = MARGIN + index * (COLUMN + GAP);
    rule(x, totalY, 1.5, RULE);
    text(x + PAD, totalY - 17, 10.5, "bold", column.total.text);
    amountAt(x + COLUMN - PAD, totalY - 17, column.total.cents, "bold", 10.5);
  });
  if (input.report.closing) text(MARGIN + PAD, totalY - 17 - 34, 12.5, "bold", input.report.closing);

  text(MARGIN, FOOTER_Y, 8, "regular", `Gemaakt op ${input.madeOn}`, GREY);
  return { width: WIDTH, height: HEIGHT, title: input.title, items, image: logo };
}

export const reportPdf = (input: ReportPdfInput, logo: Uint8Array | null): Uint8Array => buildPdf(reportPage(input, logo));
