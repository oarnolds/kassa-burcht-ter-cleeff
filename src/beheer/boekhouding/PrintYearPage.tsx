import { type ReactNode, useEffect, useRef } from "react";
import { useParams, useSearchParams } from "react-router";
import type { AccountKind, YearExport } from "../../../shared/ledger-types";
import { formatEuro } from "../../../shared/money";
import { Button } from "../../ui/Button";
import { Loaded, PageTitle, Section, amount, amountHead, cell, head, table } from "../parts";
import { useAdminData } from "../useAdmin";
import { ledgerPath } from "./ledger-api";
import { Column, ResultLine, TwoColumns, resultTitle } from "./TwoColumns";
import { closedAt, dayMonthYear, dayOf } from "./year-labels";

const euroCell = (cents: number | null) => <td className={amount}>{cents === null ? "" : formatEuro(cents)}</td>;

function Group({ title }: { title: string }) {
  return (
    <tr>
      <th colSpan={3} scope="colgroup" className="px-1.5 pt-4 pb-1 text-left text-sm font-bold text-ink/70 sm:px-3">
        {title}
      </th>
    </tr>
  );
}

function TotalRow({ name, cents }: { name: string; cents: [number | null, number | null] }) {
  return (
    <tr className="border-t-2 border-ink/30 font-bold">
      <td className={cell}>{name}</td>
      {euroCell(cents[0])}
      {euroCell(cents[1])}
    </tr>
  );
}

/** A column's table: Rekening and two amount columns headed `first` and `second`. */
function Amounts({ first, second, children }: { first: string; second: string; children: ReactNode }) {
  return (
    <table className={table}>
      <thead>
        <tr>
          <th className={head}>Rekening</th>
          <th className={amountHead}>{first}</th>
          <th className={amountHead}>{second}</th>
        </tr>
      </thead>
      <tbody>{children}</tbody>
    </table>
  );
}

/** The balance on 1 January and on 31 December: the assets left, equity and debts right, each with both dates. */
function Balance({ data }: { data: YearExport }) {
  const begin = new Map(data.opening.rows.map((row) => [row.code, row.cents]));
  const end = new Map(data.closing.rows.map((row) => [row.code, row.cents]));
  const first = dayMonthYear(data.opening.date);
  const second = dayMonthYear(data.closing.date);
  const accountRows = (kind: AccountKind) =>
    data.accounts
      .filter((account) => account.kind === kind && (begin.has(account.code) || end.has(account.code)))
      .map((account) => (
        <tr key={account.code} className="border-t border-sand">
          <td className={cell}>{`${account.code} ${account.name}`}</td>
          {euroCell(begin.get(account.code) ?? 0)}
          {euroCell(end.get(account.code) ?? 0)}
        </tr>
      ));
  // The result not yet booked, a line per year; a year found at one date only has an empty cell at the other.
  const unbookedBegin = new Map(data.opening.resultByYear.map((item) => [item.year, item.cents]));
  const unbookedEnd = new Map(data.closing.resultByYear.map((item) => [item.year, item.cents]));
  const years = [...new Set([...unbookedBegin.keys(), ...unbookedEnd.keys()])].sort((a, b) => a - b);
  return (
    <Section title="Balans">
      <TwoColumns>
        <Column title="Bezittingen">
          <Amounts first={first} second={second}>
            {accountRows("asset")}
            <TotalRow name="Totaal bezittingen" cents={[data.opening.assetsCents, data.closing.assetsCents]} />
          </Amounts>
        </Column>
        <Column title="Eigen vermogen en schulden">
          <Amounts first={first} second={second}>
            <Group title="Eigen vermogen" />
            {accountRows("equity")}
            {years.map((year) => {
              const [atBegin, atEnd] = [unbookedBegin.get(year) ?? null, unbookedEnd.get(year) ?? null];
              return (
                <tr key={year} className="border-t border-sand">
                  <td className={cell}>{atBegin !== null && atEnd !== null && atBegin > 0 !== atEnd > 0 ? `Resultaat ${year}` : resultTitle(year, atEnd ?? atBegin ?? 0)}</td>
                  {euroCell(atBegin)}
                  {euroCell(atEnd)}
                </tr>
              );
            })}
            <Group title="Schulden" />
            {accountRows("liability")}
            <TotalRow
              name="Totaal eigen vermogen en schulden"
              cents={[data.opening.liabilitiesAndEquityCents + data.opening.resultCents, data.closing.liabilitiesAndEquityCents + data.closing.resultCents]}
            />
          </Amounts>
        </Column>
      </TwoColumns>
    </Section>
  );
}

/** The result of the year next to the year before: costs left, income right, the result in words under both. */
function Result({ data }: { data: YearExport }) {
  const { result } = data;
  const hasPrevious = result.previousResultCents !== null;
  return (
    <Section title="Winst en verlies">
      <TwoColumns>
        {(
          [
            ["Kosten", "expense"],
            ["Opbrengsten", "income"],
          ] as const
        ).map(([title, kind]) => {
          const rows = result.rows.filter((row) => row.kind === kind);
          const total = rows.reduce((sum, row) => sum + row.cents, 0);
          const totalBefore = rows.reduce((sum, row) => sum + (row.previousCents ?? 0), 0);
          return (
            <Column key={kind} title={title}>
              <Amounts first={String(data.year)} second={String(data.year - 1)}>
                {rows.map((row) => (
                  <tr key={row.code} className="border-t border-sand">
                    <td className={cell}>{`${row.code} ${row.name}`}</td>
                    {euroCell(row.cents)}
                    {euroCell(row.previousCents)}
                  </tr>
                ))}
                <TotalRow name={`Totaal ${title.toLowerCase()}`} cents={[total, hasPrevious ? totalBefore : null]} />
              </Amounts>
            </Column>
          );
        })}
      </TwoColumns>
      <ResultLine cents={result.resultCents} />
      {result.previousResultCents !== null && <ResultLine year={data.year - 1} cents={result.previousResultCents} />}
    </Section>
  );
}

/** Opens the print dialog once, as soon as the overview is on screen. */
function PrintOnce({ when }: { when: boolean }) {
  const done = useRef(false);
  useEffect(() => {
    if (!when || done.current) return;
    done.current = true;
    window.print();
  }, [when]);
  return null;
}

/**
 * The jaaroverzicht on paper (spec §13): the balance at the start and the end of the year and the result next to the
 * year before; "Bewaar als PDF" in the print dialog makes the PDF. An open year says Voorlopig. Opened by the PDF
 * button with `?print=1`, it opens the print dialog itself. The menus and the button stay off the paper.
 */
export function PrintYearPage() {
  const { year: param = "" } = useParams();
  const [search] = useSearchParams();
  const year = /^\d{4}$/.test(param) ? Number(param) : null;
  const overview = useAdminData<YearExport>(year === null ? null : ledgerPath.yearExport(year));
  if (year === null) return <PageTitle>Dit jaar bestaat niet</PageTitle>;
  return (
    <div>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <PageTitle>{`Jaaroverzicht ${year}`}</PageTitle>
        <Button className="print:hidden" onClick={() => window.print()}>
          Afdrukken
        </Button>
      </div>
      <Loaded from={overview}>
        {(data) => {
          const closed = closedAt(data.status, data.events);
          return (
            <>
              {data.status === "open" ? (
                <p className="mt-1 text-xl font-bold text-redbrown">Voorlopig</p>
              ) : (
                closed && <p className="mt-1 text-ink/70">{`Afgesloten op ${dayOf(closed)}`}</p>
              )}
              {data.notes.map((note) => (
                <p key={note} className="mt-1 text-ink/70">
                  {note}
                </p>
              ))}
              <Balance data={data} />
              <Result data={data} />
              <PrintOnce when={search.get("print") === "1"} />
            </>
          );
        }}
      </Loaded>
    </div>
  );
}
