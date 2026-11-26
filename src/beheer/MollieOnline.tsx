import { useState } from "react";
import { formatEuro } from "../../shared/money";
import { MollieExportError, parseMollieExport } from "../../shared/mollie-export";
import { formatDateNl } from "../../shared/time";
import type { MollieOnlineMonth, MollieOnlineYear } from "../../shared/types";
import { useToast } from "../ui/Toast";
import { Loaded, Problem, amount, amountHead, cell, count, head, pillLink, table, tableScroll } from "./parts";
import { useAdminData, useAdminWrite } from "./useAdmin";

const monthName = new Intl.DateTimeFormat("nl-NL", { month: "long", timeZone: "UTC" });
const net = (month: MollieOnlineMonth) => month.entreeCents + month.lidmaatschapCents + month.verhuurCents + month.overigCents;

/**
 * The website and QR-code sales through Mollie in a year, per month and kind, read from Mollie's own export.
 * The export is read here in the browser: names, accounts and BICs of customers never leave the page.
 */
export function MollieOnline({ year }: { year: number }) {
  const data = useAdminData<MollieOnlineYear>(`/api/admin/mollie-online?year=${year}`);
  const write = useAdminWrite();
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  const read = async (file: File) => {
    setProblem(null);
    let rows;
    try {
      rows = parseMollieExport(await file.text()).rows;
    } catch (error) {
      if (error instanceof MollieExportError) return setProblem("Dit is geen export van betalingen uit Mollie. Download in Mollie bij Betalingen de export (CSV).");
      throw error;
    }
    setBusy(true);
    const answer = await write<{ count: number }>("/api/admin/mollie-online/import", "POST", { rows }, { timeoutMs: 30_000 });
    setBusy(false);
    if (!answer.ok) return setProblem("Inlezen is niet gelukt. Probeer het opnieuw.");
    toast.show(`${count(rows.length, "betaling", "betalingen")} ingelezen.`);
    data.reload();
  };

  const title = `online-${year}`;
  return (
    <section aria-labelledby={title} className="mt-6 rounded-2xl bg-white p-5 shadow-sm">
      <h2 id={title} className="mb-2 text-lg font-bold">{`Online via Mollie ${year}`}</h2>
      <p className="text-ink/70">Betalingen via de website en de QR-code, na aftrek van terugbetalingen. De pin van de kassa staat hierboven.</p>
      <Loaded from={data}>
        {(online) => (
          <>
            <p className="mt-2 font-semibold">
              {online.count === 0
                ? `Nog niets ingelezen voor ${year}.`
                : `${count(online.count, "betaling", "betalingen")} ingelezen, tot en met ${formatDateNl(online.lastDate!)}.`}
            </p>
            {online.months.length > 0 && (
              <div className={`${tableScroll} mt-3`}>
                <table className={table}>
                  <thead>
                    <tr>
                      <th className={head}>Maand</th>
                      <th className={amountHead}>Entree</th>
                      <th className={amountHead}>Dagkaartjes</th>
                      <th className={amountHead}>Lidmaatschap</th>
                      <th className={amountHead}>Verhuur</th>
                      <th className={amountHead}>Overig</th>
                      <th className={amountHead}>Totaal</th>
                    </tr>
                  </thead>
                  <tbody>
                    {online.months.map((month) => (
                      <tr key={month.month} className="border-t border-sand">
                        <td className={cell}>{monthName.format(new Date(`${month.month}-01T00:00:00Z`))}</td>
                        <td className={amount}>{formatEuro(month.entreeCents)}</td>
                        <td className={amount}>{month.tickets}</td>
                        <td className={amount}>{formatEuro(month.lidmaatschapCents)}</td>
                        <td className={amount}>{formatEuro(month.verhuurCents)}</td>
                        <td className={amount}>{formatEuro(month.overigCents)}</td>
                        <td className={`${amount} font-semibold`}>{formatEuro(net(month))}</td>
                      </tr>
                    ))}
                  </tbody>
                  <tfoot>
                    <tr className="border-t-2 border-ink/30 font-semibold">
                      <td className={cell}>{`Heel ${year}`}</td>
                      <td className={amount}>{formatEuro(online.months.reduce((t, m) => t + m.entreeCents, 0))}</td>
                      <td className={amount}>{online.months.reduce((t, m) => t + m.tickets, 0)}</td>
                      <td className={amount}>{formatEuro(online.months.reduce((t, m) => t + m.lidmaatschapCents, 0))}</td>
                      <td className={amount}>{formatEuro(online.months.reduce((t, m) => t + m.verhuurCents, 0))}</td>
                      <td className={amount}>{formatEuro(online.months.reduce((t, m) => t + m.overigCents, 0))}</td>
                      <td className={amount}>{formatEuro(online.months.reduce((t, m) => t + net(m), 0))}</td>
                    </tr>
                  </tfoot>
                </table>
              </div>
            )}
          </>
        )}
      </Loaded>
      <div className="mt-4 flex flex-wrap items-center gap-3">
        <label className={`${pillLink} relative cursor-pointer has-[:disabled]:opacity-40`}>
          Mollie-export inlezen (CSV)
          <input
            type="file"
            accept=".csv,text/csv"
            disabled={busy}
            className="absolute inset-0 cursor-pointer opacity-0"
            onChange={(event) => {
              const file = event.target.files?.[0];
              event.target.value = "";
              if (file) void read(file);
            }}
          />
        </label>
        <span className="text-ink/70">In Mollie: Betalingen, exporteren als CSV. Opnieuw inlezen telt niets dubbel.</span>
      </div>
      {problem && (
        <div className="mt-3">
          <Problem>{problem}</Problem>
        </div>
      )}
    </section>
  );
}
