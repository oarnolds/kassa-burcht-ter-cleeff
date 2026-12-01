import { useId } from "react";
import { useSearchParams } from "react-router";
import { type LedgerAccount, MOLLIE_START, type MollieMonth } from "../../../shared/ledger-types";
import { formatEuro } from "../../../shared/money";
import { monthOf } from "../../../shared/time";
import { Button } from "../../ui/Button";
import { Loaded, PageTitle, Section, amount, cell, table, tableScroll, today } from "../parts";
import { useAdminData } from "../useAdmin";
import { ledgerPath } from "./ledger-api";

const MONTH = /^\d{4}-(0[1-9]|1[0-2])$/;
/** The first month the app has Mollie in: earlier ones are e-Boekhouden's. */
const FIRST_MONTH = MOLLIE_START.slice(0, 7);
const monthName = new Intl.DateTimeFormat("nl-NL", { month: "long", year: "numeric", timeZone: "UTC" });

function shiftMonth(month: string, by: number): string {
  const [year, number] = month.split("-").map(Number);
  return new Date(Date.UTC(year!, number! - 1 + by, 1)).toISOString().slice(0, 7);
}

type Row = { key: string; label: string; cents: number };

/** Rows of a label and an amount, with a total under them when asked; "Geen." without any. */
function Amounts({ rows, total = false }: { rows: Row[]; total?: boolean }) {
  if (rows.length === 0) return <p className="px-2 text-ink/70 sm:px-3">Geen.</p>;
  return (
    <div className={tableScroll}>
      <table className={table}>
        <tbody>
          {rows.map((row) => (
            <tr key={row.key} className="border-t border-sand first:border-t-0">
              <td className={cell}>{row.label}</td>
              <td className={amount}>{formatEuro(row.cents)}</td>
            </tr>
          ))}
          {total && (
            <tr className="border-t-2 border-ink/30 font-bold">
              <td className={cell}>Totaal</td>
              <td className={amount}>{formatEuro(rows.reduce((sum, row) => sum + row.cents, 0))}</td>
            </tr>
          )}
        </tbody>
      </table>
    </div>
  );
}

/**
 * Where a payment of the website or the QR code came in, by the account the Mollie rules gave it: joining and
 * renting are on the website (lidm, verl, reserver, verhuur), entry tickets come through the QR code (dagkaart,
 * dagticket). An account of neither, from a rule made later, stands under Overig.
 */
const CHANNELS = [
  { title: "Website (lid worden en huur)", accounts: ["8000", "8004", "8010"] },
  { title: "QR-code (entreetickets)", accounts: ["8012"] },
];

/** One way in: a small heading, its accounts and their total, a region of that name. */
function Channel({ title, rows }: { title: string; rows: Row[] }) {
  const id = useId();
  return (
    <section aria-labelledby={id} className="mt-3 first:mt-0">
      <h3 id={id} className="px-2 font-bold sm:px-3">
        {title}
      </h3>
      <Amounts rows={rows} total />
    </section>
  );
}

function MonthView({ data, names }: { data: MollieMonth; names: Map<string, string> }) {
  const { balance } = data;
  return (
    <>
      <Section title="Pin" note="De pinbetalingen van de kassa naast die van de terminal bij Mollie.">
        <Amounts
          rows={[
            { key: "kassa", label: "Pin in de kassa", cents: data.kassaPinCents },
            { key: "mollie", label: "Pin bij Mollie", cents: data.molliePosCents },
          ]}
        />
      </Section>
      {/* No "Alleen in de kassa" or "Alleen bij Mollie": the kassa books a pin sale only once the server has read at
          Mollie that it was paid, and nobody takes a payment on the terminal without the kassa. */}
      <Section title="Overige betalingen" note="Website en QR-code, per rekening.">
        {data.otherByAccount.length === 0 ? (
          <Amounts rows={[]} />
        ) : (
          [...CHANNELS, { title: "Overig", accounts: null }].map((channel) => {
            const rows = data.otherByAccount
              .filter((row) => (channel.accounts ? channel.accounts.includes(row.accountCode) : !CHANNELS.some((one) => one.accounts.includes(row.accountCode))))
              .map((row) => {
                const name = names.get(row.accountCode);
                return { key: row.accountCode, label: name ? `${row.accountCode} ${name}` : row.accountCode, cents: row.cents };
              });
            // Overig only when a rule gave an account of neither way in.
            return channel.accounts || rows.length > 0 ? <Channel key={channel.title} title={channel.title} rows={rows} /> : null;
          })
        )}
      </Section>
      <Section title="Kosten" note="Wat Mollie inhield op de uitbetalingen van deze maand.">
        <Amounts rows={[{ key: "costs", label: "Kosten Mollie", cents: data.costsCents }]} />
      </Section>
      <Section title="Saldo">
        <p className="px-2 text-lg sm:px-3">
          {balance.mollieCents === null
            ? `Saldo bij Mollie nog niet bekend, in de boekhouding ${formatEuro(balance.ledgerCents)}`
            : `Saldo bij Mollie ${formatEuro(balance.mollieCents)}, in de boekhouding ${formatEuro(balance.ledgerCents)}`}
        </p>
        {balance.inTransitCents > 0 && <p className="mt-1 px-2 sm:px-3">{`Onderweg naar ING ${formatEuro(balance.inTransitCents)}`}</p>}
        {/* Mollie takes its fees from the balance as payments come in; the app books them with the payout. No difference. */}
        {balance.withheldCents > 0 && (
          <>
            <p className="mt-1 px-2 sm:px-3">{`Kosten al ingehouden door Mollie ${formatEuro(balance.withheldCents)}`}</p>
            <p className="px-2 text-ink/70 sm:px-3">Die boekt de app bij de uitbetaling op 4511 Bankkosten.</p>
          </>
        )}
        {balance.differenceCents !== null && balance.differenceCents !== 0 && (
          <>
            <p className="mt-1 px-2 font-semibold text-redbrown sm:px-3">{`verschil ${formatEuro(balance.differenceCents)}`}</p>
            <p className="mt-1 px-2 text-ink/70 sm:px-3">Hield Mollie iets anders in, zoals een terminal? Boek dat zelf.</p>
          </>
        )}
      </Section>
    </>
  );
}

/** Mollie per month: the kassa's pin next to Mollie's, the other payments, the costs, and 1030 next to Mollie's balance. */
export function MolliePage() {
  const [params, setParams] = useSearchParams();
  const current = monthOf(today());
  const asked = params.get("maand");
  const month = asked && MONTH.test(asked) && asked >= FIRST_MONTH ? asked : current;
  const data = useAdminData<MollieMonth>(ledgerPath.mollieMonth(month));
  const accounts = useAdminData<LedgerAccount[]>(ledgerPath.accounts);
  const names = new Map((accounts.data ?? []).map((account) => [account.code, account.name]));
  const open = (to: string) => setParams({ maand: to });
  return (
    <div>
      <PageTitle>Mollie</PageTitle>
      <div className="mt-4 flex flex-wrap items-center gap-3">
        <Button disabled={month <= FIRST_MONTH} onClick={() => open(shiftMonth(month, -1))}>Vorige maand</Button>
        <h2 className="text-xl font-bold">{monthName.format(new Date(`${month}-01T00:00:00Z`))}</h2>
        <Button disabled={month >= current} onClick={() => open(shiftMonth(month, 1))}>
          Volgende maand
        </Button>
      </div>
      <Loaded from={data}>{(shown) => <MonthView data={shown} names={names} />}</Loaded>
    </div>
  );
}
