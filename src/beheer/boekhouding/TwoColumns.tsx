import { type ReactNode, useId } from "react";
import { formatEuro } from "../../../shared/money";
import { tableScroll } from "../parts";

/** Two columns side by side from a tablet up and on paper, stacked (left above right) on a phone. */
export function TwoColumns({ children }: { children: ReactNode }) {
  return <div className="grid gap-6 md:grid-cols-2 print:grid-cols-2">{children}</div>;
}

/** One column: a heading and its table, a region of that name. */
export function Column({ title, children }: { title: string; children: ReactNode }) {
  const id = useId();
  return (
    <section aria-labelledby={id} className="min-w-0">
      <h3 id={id} className="px-2 text-lg font-bold sm:px-3">
        {title}
      </h3>
      {/* On paper no scrolling, a smaller font and tighter cells, so both amount columns of both sides fit an A4 width. */}
      <div className={`${tableScroll} print:overflow-visible print:[&_table]:text-xs print:[&_td]:px-1 print:[&_th]:px-1`}>{children}</div>
    </section>
  );
}

/** `Resultaat: winst € 5,00`, `Resultaat 2026: verlies € 5,00` (the amount never has a minus), `Resultaat: € 0,00`. */
export function ResultLine({ year, cents }: { year?: number; cents: number }) {
  const name = year === undefined ? "Resultaat" : `Resultaat ${year}`;
  const what = cents === 0 ? "" : `${cents > 0 ? "winst" : "verlies"} `;
  return <p className="px-2 pt-3 text-lg font-bold sm:px-3">{`${name}: ${what}${formatEuro(Math.abs(cents))}`}</p>;
}

/** The title of a result line on a balance: `Winst 2026` or `Verlies 2026`. */
export const resultTitle = (year: number, cents: number): string => `${cents < 0 ? "Verlies" : "Winst"} ${year}`;
