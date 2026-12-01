import { useState } from "react";
import { Link } from "react-router";
import type { BalanceReport, MultiYearReport, ResultReport } from "../../../shared/ledger-types";
import { formatEuro } from "../../../shared/money";
import { Button } from "../../ui/Button";
import { useToast } from "../../ui/Toast";
import { Loaded, PageTitle, Section, amount, amountHead, cell, field, head, table, tableScroll, textLink, today } from "../parts";
import { useAdminData } from "../useAdmin";
import { AccountLinesPanel } from "./AccountLinesPanel";
import { EARLIER_YEARS_ROUTE, FIRST_LEDGER_YEAR, ledgerPath } from "./ledger-api";
import { saveFile } from "./download";
import { type TwoColumnReport, balanceColumns, resultColumns } from "./report-columns";
import { ReportColumns } from "./TwoColumns";
import { longDate } from "./year-labels";

const label = "flex flex-col gap-1 font-semibold";
const DATE = /^\d{4}-\d{2}-\d{2}$/;

type Chosen = { code: string; name: string };

/** The logo for a PDF: the app's own icon. Without it (no connection, say) the PDF is made without a logo. */
async function logoBytes(): Promise<Uint8Array | null> {
  try {
    const response = await fetch("/pwa-512.png");
    return response.ok ? new Uint8Array(await response.arrayBuffer()) : null;
  } catch {
    return null;
  }
}

/** Downloads the report as on screen, as a PDF with the logo; the PDF code is loaded only then. */
function PdfButton({ title, report, filename }: { title: string; report: TwoColumnReport; filename: string }) {
  const [busy, setBusy] = useState(false);
  const toast = useToast();
  const download = async () => {
    setBusy(true);
    try {
      const [{ reportPdf }, logo] = await Promise.all([import("./report-pdf"), logoBytes()]);
      const bytes = reportPdf({ title, report, madeOn: longDate(today()) }, logo);
      saveFile(new Blob([bytes as Uint8Array<ArrayBuffer>], { type: "application/pdf" }), filename);
    } catch {
      toast.show("De PDF kon niet worden gemaakt. Probeer het opnieuw.");
    } finally {
      setBusy(false);
    }
  };
  return (
    <Button disabled={busy} onClick={() => void download()}>
      {busy ? "PDF maken…" : "PDF downloaden"}
    </Button>
  );
}

/** Choosing the open account again closes its lines. */
const toggle = (setChosen: (next: (open: Chosen | null) => Chosen | null) => void) => (account: Chosen) =>
  setChosen((open) => (open?.code === account.code ? null : account));

function BalanceView() {
  const [date, setDate] = useState(today());
  const [chosen, setChosen] = useState<Chosen | null>(null);
  const valid = DATE.test(date);
  const report = useAdminData<BalanceReport>(valid ? ledgerPath.balance(date) : null);
  return (
    <>
      <div className="mt-4 flex flex-wrap items-end gap-3">
        <label className={label}>
          Peildatum
          <input type="date" className={field} value={date} onChange={(event) => setDate(event.target.value)} />
        </label>
        {valid && report.data && <PdfButton title={`Balans per ${longDate(date)}`} report={balanceColumns(report.data)} filename={`balans-${date}.pdf`} />}
      </div>
      {!valid ? (
        <p className="mt-6 text-lg text-ink/70">Kies een datum.</p>
      ) : (
        <Loaded from={report}>
          {(data) => (
            <>
              <Section title="Balans">
                <ReportColumns report={balanceColumns(data)} open={chosen?.code ?? null} onOpen={toggle(setChosen)} />
              </Section>
              {chosen && (
                <AccountLinesPanel code={chosen.code} name={chosen.name} from={`${date.slice(0, 4)}-01-01`} to={date} onClose={() => setChosen(null)} />
              )}
            </>
          )}
        </Loaded>
      )}
    </>
  );
}

function ResultView() {
  const [from, setFrom] = useState(`${today().slice(0, 4)}-01-01`);
  const [to, setTo] = useState(today());
  const [chosen, setChosen] = useState<Chosen | null>(null);
  const valid = DATE.test(from) && DATE.test(to) && from <= to;
  const report = useAdminData<ResultReport>(valid ? ledgerPath.result(from, to) : null);
  return (
    <>
      <div className="mt-4 flex flex-wrap items-end gap-3">
        <label className={label}>
          Van
          <input type="date" className={field} value={from} onChange={(event) => setFrom(event.target.value)} />
        </label>
        <label className={label}>
          Tot
          <input type="date" className={field} value={to} onChange={(event) => setTo(event.target.value)} />
        </label>
        {valid && report.data && (
          <PdfButton
            title={`Winst en verlies van ${longDate(from)} tot en met ${longDate(to)}`}
            report={resultColumns(report.data)}
            filename={`winst-en-verlies-${from}-tm-${to}.pdf`}
          />
        )}
      </div>
      {!valid ? (
        <p className="mt-6 text-lg text-ink/70">Kies een begin- en een einddatum, het begin niet na het einde.</p>
      ) : (
        <Loaded from={report}>
          {(data) => (
            <>
              <Section title="Winst en verlies">
                <ReportColumns report={resultColumns(data)} open={chosen?.code ?? null} onOpen={toggle(setChosen)} />
              </Section>
              {chosen && <AccountLinesPanel code={chosen.code} name={chosen.name} from={from} to={to} onClose={() => setChosen(null)} />}
            </>
          )}
        </Loaded>
      )}
    </>
  );
}

/**
 * The result per account with a column per year: the earlier years read from e-Boekhouden (marked so in the header)
 * next to every year of the books. Only the result: an earlier year has no balance in the app.
 */
function MultiYearView() {
  const report = useAdminData<MultiYearReport>(ledgerPath.multiYear);
  const cellOf = (cents: number | null, key: number) => (
    <td key={key} className={amount}>
      {cents === null ? "" : formatEuro(cents)}
    </td>
  );
  return (
    <Loaded from={report}>
      {(data) => (
        <Section title="Winst en verlies per jaar" note={`De jaren vóór ${FIRST_LEDGER_YEAR} komen uit e-Boekhouden en zijn alleen om te vergelijken.`}>
          <div className={tableScroll}>
            <table className={table}>
              <thead>
                <tr>
                  <th className={head}>Rekening</th>
                  {data.years.map((year) => (
                    <th key={year} className={`${amountHead} align-bottom`}>
                      {year < FIRST_LEDGER_YEAR ? (
                        <>
                          {`${year} `}
                          <span className="block text-xs font-normal">uit e-Boekhouden</span>
                        </>
                      ) : (
                        year
                      )}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {(
                  [
                    ["Opbrengsten", "income"],
                    ["Kosten", "expense"],
                  ] as const
                ).map(([title, kind]) => (
                  <FragmentRows key={kind} title={title} span={data.years.length + 1}>
                    {data.rows
                      .filter((row) => row.kind === kind)
                      .map((row) => (
                        <tr key={row.code} className="border-t border-sand">
                          <td className={cell}>{`${row.code} ${row.name}`}</td>
                          {row.cents.map((cents, i) => cellOf(cents, data.years[i]!))}
                        </tr>
                      ))}
                  </FragmentRows>
                ))}
                <tr className="border-t-2 border-ink/30 font-bold">
                  <td className={cell}>Resultaat</td>
                  {data.results.map((cents, i) => cellOf(cents, data.years[i]!))}
                </tr>
              </tbody>
            </table>
          </div>
          <p className="mt-3 px-2 text-ink/70 sm:px-3">
            {"Een eerder jaar erbij: "}
            <Link to={EARLIER_YEARS_ROUTE} className={textLink}>
              Eerdere jaren
            </Link>
          </p>
        </Section>
      )}
    </Loaded>
  );
}

function FragmentRows({ title, span = 3, children }: { title: string; span?: number; children: React.ReactNode }) {
  return (
    <>
      <tr>
        <th colSpan={span} scope="colgroup" className="px-1.5 pt-4 pb-1 text-left text-sm font-bold text-ink/70 sm:px-3">
          {title}
        </th>
      </tr>
      {children}
    </>
  );
}

/** The balance on a date, the result over a period with a way into the lines of an account, and the result per year. */
export function ReportsLedgerPage() {
  const [view, setView] = useState<"balance" | "result" | "years">("balance");
  return (
    <div>
      <PageTitle>Rapporten</PageTitle>
      <div className="mt-4 flex flex-wrap gap-2">
        <Button variant={view === "balance" ? "primary" : "secondary"} aria-pressed={view === "balance"} onClick={() => setView("balance")}>
          Balans
        </Button>
        <Button variant={view === "result" ? "primary" : "secondary"} aria-pressed={view === "result"} onClick={() => setView("result")}>
          Winst en verlies
        </Button>
        <Button variant={view === "years" ? "primary" : "secondary"} aria-pressed={view === "years"} onClick={() => setView("years")}>
          Meerjarenoverzicht
        </Button>
      </div>
      {view === "balance" ? <BalanceView /> : view === "result" ? <ResultView /> : <MultiYearView />}
    </div>
  );
}
