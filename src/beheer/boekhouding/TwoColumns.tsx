import { type ReactNode, useId } from "react";
import { formatEuro } from "../../../shared/money";
import { amount, cell, table, tableScroll } from "../parts";
import { type TwoColumnReport, resultText } from "./report-columns";

export { resultTitle } from "./report-columns";

/** Two columns side by side from a tablet up and on paper, stacked (left above right) on a phone. */
export function TwoColumns({ children }: { children: ReactNode }) {
  return <div className="grid gap-6 md:grid-cols-2 print:grid-cols-2">{children}</div>;
}

/**
 * One column: a heading and its table, a region of that name. Side by side both columns are as high as the higher one,
 * so a total placed with `mt-auto` stands at the foot of each, the two on one line.
 */
export function Column({ title, children }: { title: string; children: ReactNode }) {
  const id = useId();
  return (
    <section aria-labelledby={id} className="flex min-w-0 flex-col">
      <h3 id={id} className="px-2 text-lg font-bold sm:px-3">
        {title}
      </h3>
      {/* On paper no scrolling, a smaller font and tighter cells, so both amount columns of both sides fit an A4 width. */}
      <div className={`${tableScroll} flex flex-1 flex-col print:overflow-visible print:[&_table]:text-xs print:[&_td]:px-1 print:[&_th]:px-1`}>
        {children}
      </div>
    </section>
  );
}

/** `Resultaat: winst € 5,00`, `Resultaat 2026: verlies € 5,00` (the amount never has a minus), `Resultaat: € 0,00`. */
export function ResultLine({ year, cents }: { year?: number; cents: number }) {
  return <p className="px-2 pt-3 text-lg font-bold sm:px-3">{resultText(cents, year)}</p>;
}

type Account = { code: string; name: string };

/**
 * A report in two columns: every line as high as the next (an account is a button that opens its lines), and at the
 * foot of each column its total, the two totals on one line. Under both, the closing line if there is one.
 */
export function ReportColumns({ report, open, onOpen }: { report: TwoColumnReport; open: string | null; onOpen(account: Account): void }) {
  return (
    <>
      <TwoColumns>
        {report.columns.map((column) => (
          <Column key={column.title} title={column.title}>
            <table className={table}>
              <tbody>
                {column.lines.map((line, index) =>
                  "group" in line ? (
                    // A small heading is a row like the others, as high and with its line above, so the lines of both
                    // columns stay at the same height.
                    <tr key={index} className="border-t border-sand">
                      <th colSpan={2} scope="colgroup" className={`${cell} text-left text-sm font-bold text-ink/70`}>
                        <span className="inline-flex min-h-11 items-center">{line.group}</span>
                      </th>
                    </tr>
                  ) : (
                    <tr key={index} className="border-t border-sand">
                      <td className={cell}>
                        {line.account ? (
                          <button
                            type="button"
                            className={`min-h-11 text-left font-semibold underline underline-offset-2 ${open === line.account.code ? "text-green-dark" : ""}`}
                            aria-expanded={open === line.account.code}
                            onClick={() => onOpen(line.account!)}
                          >
                            {line.text}
                          </button>
                        ) : (
                          <span className="inline-flex min-h-11 items-center">{line.text}</span>
                        )}
                      </td>
                      <td className={amount}>{formatEuro(line.cents)}</td>
                    </tr>
                  ),
                )}
              </tbody>
            </table>
            <table className={`${table} mt-auto`}>
              <tbody>
                <tr className="border-t-2 border-ink/30 font-bold">
                  <td className={cell}>
                    <span className="inline-flex min-h-11 items-center">{column.total.text}</span>
                  </td>
                  <td className={amount}>{formatEuro(column.total.cents)}</td>
                </tr>
              </tbody>
            </table>
          </Column>
        ))}
      </TwoColumns>
      {report.closing && <p className="px-2 pt-3 text-lg font-bold sm:px-3">{report.closing}</p>}
    </>
  );
}
