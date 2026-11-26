import { describe, expect, it } from "vitest";
import { MollieExportError, parseMollieExport } from "./mollie-export";

// The header of Mollie's own export, Dutch; the rows are made up, with the shapes of the real file of 26 November 2026.
const HEADER =
  "Datum,Betaalmethode,Valuta,Bedrag,Status,ID,Omschrijving,Naam consument,Rekening consument,BIC consument,Uitbetalingsvaluta,Uitbetalingsbedrag,Uitbetalingsreferentie,Teruggestort bedrag";
const row = (cells: string[]) => cells.join(",");

const FILE = [
  HEADER,
  row(["2026-07-04 10:12:00", "ideal", "EUR", "1.80", "paidout", "tr_aaa111", "Burcht ter Cleeff - 3x Dagkaartje", "A. Jansen", "NL00BANK0123456789", "BANKNL2A", "EUR", "1.48", "1234.5678.1", ""]),
  row(["2026-03-10 09:00:00", "ideal", "EUR", "160.00", "refunded", "tr_bbb222", "Verhuur reservering 14 maart", "B. de Vries", "NL00BANK0987654321", "BANKNL2A", "EUR", "159.68", "", "80.00"]),
  row(["2026-05-02 11:30:00", "ideal", "EUR", "48.00", "paid", "tr_ccc333", "\"Burcht ter Cleeff - lidmaatschap W-123, gezin\"", "C. Bakker", "NL00BANK0000000001", "BANKNL2A", "", "", "", ""]),
  row(["2026-02-01 08:00:00", "ideal", "EUR", "5.40", "paidout", "tr_ddd444", "Dagticket", "D. Smit", "NL00BANK0000000002", "BANKNL2A", "EUR", "5.08", "", ""]),
  row(["2026-04-01 08:00:00", "ideal", "EUR", "12.50", "paidout", "tr_eee555", "Donatie", "E. Visser", "NL00BANK0000000003", "BANKNL2A", "EUR", "12.18", "", ""]),
  row(["2026-06-01 08:00:00", "ideal", "EUR", "1.20", "expired", "tr_fff666", "Burcht ter Cleeff - 2x Dagkaartje", "", "", "", "", "", "", ""]),
  row(["2026-06-01 08:01:00", "ideal", "EUR", "1.20", "failed", "tr_ggg777", "Burcht ter Cleeff - 2x Dagkaartje", "", "", "", "", "", "", ""]),
  row(["2026-06-01 08:02:00", "ideal", "EUR", "1.20", "cancelled", "tr_hhh888", "Burcht ter Cleeff - 2x Dagkaartje", "", "", "", "", "", "", ""]),
  row(["2026-11-26 14:00:00", "pointofsale", "EUR", "3.20", "paid", "tr_iii999", "Kassa", "", "", "", "", "", "", ""]),
  "",
].join("\r\n");

describe("parseMollieExport", () => {
  it("keeps the payments that went through, with only date, amount, refund, kind and number of dagkaartjes", () => {
    const { rows } = parseMollieExport(FILE);
    expect(rows).toEqual([
      { id: "tr_aaa111", date: "2026-07-04", amountCents: 180, refundedCents: 0, kind: "entree", tickets: 3 },
      { id: "tr_bbb222", date: "2026-03-10", amountCents: 16000, refundedCents: 8000, kind: "verhuur", tickets: null },
      { id: "tr_ccc333", date: "2026-05-02", amountCents: 4800, refundedCents: 0, kind: "lidmaatschap", tickets: null },
      { id: "tr_ddd444", date: "2026-02-01", amountCents: 540, refundedCents: 0, kind: "entree", tickets: null },
      { id: "tr_eee555", date: "2026-04-01", amountCents: 1250, refundedCents: 0, kind: "overig", tickets: null },
    ]);
  });

  it("never takes the customer's name, account or BIC", () => {
    const text = JSON.stringify(parseMollieExport(FILE));
    for (const secret of ["Jansen", "Vries", "NL00BANK", "BANKNL2A"]) expect(text).not.toContain(secret);
  });

  it("counts what it left out: not paid, and the kassa's own pin payments", () => {
    expect(parseMollieExport(FILE).skipped).toEqual({ notPaid: 3, kassa: 1 });
  });

  it("reads Mollie's English export and amounts with a decimal comma", () => {
    const english = [
      "Date,Payment method,Currency,Amount,Status,ID,Description,Consumer name,Consumer account,Consumer BIC,Settlement currency,Settlement amount,Settlement reference,Amount refunded",
      row(["2026-08-01 12:00:00", "ideal", "EUR", "\"2,40\"", "paidout", "tr_jjj000", "Burcht ter Cleeff - 4x Dagkaartje", "", "", "", "", "", "", ""]),
    ].join("\n");
    expect(parseMollieExport(english).rows).toEqual([{ id: "tr_jjj000", date: "2026-08-01", amountCents: 240, refundedCents: 0, kind: "entree", tickets: 4 }]);
  });

  it("refuses a file that is not Mollie's export of payments", () => {
    expect(() => parseMollieExport("Datum;Bedrag\n2026-01-01;1,00")).toThrow(MollieExportError);
    expect(() => parseMollieExport("")).toThrow(MollieExportError);
  });
});
