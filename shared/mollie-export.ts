// Reading the export of payments that the penningmeester downloads from Mollie's dashboard (CSV, Dutch or English).
// Runs in the browser: the customer's name, account and BIC are read past and never leave the page. Only what the
// overview "Online via Mollie" needs is kept: Mollie's id, the day, the amount, what was refunded, the kind and the
// number of dagkaartjes.

export type MollieKind = "entree" | "lidmaatschap" | "verhuur" | "overig";
export const MOLLIE_KINDS: readonly MollieKind[] = ["entree", "lidmaatschap", "verhuur", "overig"];

export type MollieOnlineRow = { id: string; date: string; amountCents: number; refundedCents: number; kind: MollieKind; tickets: number | null };
export type MollieExport = { rows: MollieOnlineRow[]; skipped: { notPaid: number; kassa: number } };

export class MollieExportError extends Error {
  constructor() {
    super("not_mollie_export");
  }
}

/** The columns read, by the names Mollie gives them in Dutch and in English. */
const COLUMNS = {
  date: ["datum", "date"],
  method: ["betaalmethode", "payment method"],
  currency: ["valuta", "currency"],
  amount: ["bedrag", "amount"],
  status: ["status"],
  id: ["id"],
  description: ["omschrijving", "description"],
  refunded: ["teruggestort bedrag", "amount refunded", "refunded amount"],
} as const;

/** Paid, paid out, or (partly) refunded: the money came in. Open, expired, failed and cancelled did not. */
const WENT_THROUGH = new Set(["paid", "paidout", "refunded"]);

/** One CSV text as rows of cells: commas or semicolons, quotes around a cell with a comma, "" for a quote. */
function cellsOf(text: string): string[][] {
  const firstLine = text.slice(0, text.search(/\r?\n|$/));
  const separator = (firstLine.match(/;/g) ?? []).length > (firstLine.match(/,/g) ?? []).length ? ";" : ",";
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const char = text[i]!;
    if (quoted) {
      if (char === '"' && text[i + 1] === '"') {
        cell += '"';
        i++;
      } else if (char === '"') quoted = false;
      else cell += char;
    } else if (char === '"') quoted = true;
    else if (char === separator) {
      row.push(cell);
      cell = "";
    } else if (char === "\n" || char === "\r") {
      if (char === "\r" && text[i + 1] === "\n") i++;
      row.push(cell);
      rows.push(row);
      row = [];
      cell = "";
    } else cell += char;
  }
  if (cell !== "" || row.length > 0) {
    row.push(cell);
    rows.push(row);
  }
  return rows.filter((cells) => cells.some((one) => one.trim() !== ""));
}

/** "1.80", "1,80", "1.234,56" or "1234.56" in cents; an empty cell is 0. */
function centsOf(text: string): number | null {
  const value = text.replace(/[€\s]/g, "");
  if (value === "") return 0;
  const normal = /,\d{1,2}$/.test(value) ? value.replace(/\./g, "").replace(",", ".") : value.replace(/,/g, "");
  if (!/^-?\d+(\.\d{1,2})?$/.test(normal)) return null;
  return Math.round(Number(normal) * 100);
}

/** "2026-07-04 10:12:00" or "04-07-2026 10:12" as "2026-07-04". */
function dayOf(text: string): string | null {
  const iso = /^(\d{4})-(\d{2})-(\d{2})/.exec(text.trim());
  if (iso) return `${iso[1]}-${iso[2]}-${iso[3]}`;
  const dutch = /^(\d{1,2})-(\d{1,2})-(\d{4})/.exec(text.trim());
  return dutch ? `${dutch[3]}-${dutch[2]!.padStart(2, "0")}-${dutch[1]!.padStart(2, "0")}` : null;
}

/** By the words the speeltuin's own payment pages use, as the Mollie rules of the boekhouding do. */
export function kindOf(description: string): MollieKind {
  const text = description.toLowerCase();
  if (/dagkaart|dagticket|entree/.test(text)) return "entree";
  if (/lidm|verleng|contributie/.test(text)) return "lidmaatschap";
  if (/verhuur|reserver/.test(text)) return "verhuur";
  return "overig";
}

/** "3x Dagkaartje" → 3. */
const ticketsOf = (description: string): number | null => {
  const match = /(\d{1,3})\s*x\s*dagkaart/i.exec(description);
  return match ? Number(match[1]) : null;
};

export function parseMollieExport(text: string): MollieExport {
  const [header, ...lines] = cellsOf(text.replace(/^﻿/, ""));
  if (!header) throw new MollieExportError();
  const names = header.map((name) => name.trim().toLowerCase());
  const at = Object.fromEntries(
    Object.entries(COLUMNS).map(([key, options]) => [key, names.findIndex((name) => (options as readonly string[]).includes(name))]),
  ) as Record<keyof typeof COLUMNS, number>;
  const required: (keyof typeof COLUMNS)[] = ["date", "method", "amount", "status", "id", "description"];
  if (required.some((key) => at[key] < 0)) throw new MollieExportError();

  const rows: MollieOnlineRow[] = [];
  const skipped = { notPaid: 0, kassa: 0 };
  for (const cells of lines) {
    const read = (key: keyof typeof COLUMNS) => (at[key] < 0 ? "" : (cells[at[key]] ?? "").trim());
    if (read("method").toLowerCase() === "pointofsale") {
      skipped.kassa++;
      continue;
    }
    if (!WENT_THROUGH.has(read("status").toLowerCase())) {
      skipped.notPaid++;
      continue;
    }
    const currency = read("currency");
    const date = dayOf(read("date"));
    const amountCents = centsOf(read("amount"));
    const refundedCents = centsOf(read("refunded"));
    const id = read("id");
    if ((currency !== "" && currency.toUpperCase() !== "EUR") || !date || amountCents === null || refundedCents === null || !/^tr_[A-Za-z0-9]+$/.test(id)) {
      throw new MollieExportError();
    }
    const description = read("description");
    rows.push({ id, date, amountCents, refundedCents: Math.min(Math.abs(refundedCents), amountCents), kind: kindOf(description), tickets: ticketsOf(description) });
  }
  return { rows, skipped };
}
