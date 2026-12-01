import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router";
import { LEDGER_START, type Entry, type LedgerAccount } from "../../../shared/ledger-types";
import { formatEuro } from "../../../shared/money";
import { formatDateNl } from "../../../shared/time";
import { Button } from "../../ui/Button";
import { Loaded, PageTitle, Section, count, field, today } from "../parts";
import { useAdminData } from "../useAdmin";
import { AmountField } from "./AmountField";
import { EntryForm } from "./EntryForm";
import { GmailSearch } from "./GmailSearch";
import { entryRoute, ledgerPath, useLedgerWrites, type EntryFilter } from "./ledger-api";

const label = "flex flex-col gap-1 font-semibold";
const firstYear = Number(LEDGER_START.slice(0, 4));

/** The value as it was a moment ago, so a request does not go out on every key. */
function useSettled<T>(value: T, ms = 300): T {
  const [settled, setSettled] = useState(value);
  useEffect(() => {
    const timer = setTimeout(() => setSettled(value), ms);
    return () => clearTimeout(timer);
  }, [value, ms]);
  return settled;
}

const thisYear = (): number => Math.max(Number(today().slice(0, 4)), firstYear);

/** The years to choose from: the first one of the books up to next year. */
const years = (): number[] => Array.from({ length: thisYear() + 1 - firstYear + 1 }, (_, i) => firstYear + i);

/** What an entry counts for: the sum of its debit lines. */
const amountOf = (entry: Entry): number => entry.lines.reduce((all, line) => all + Math.max(line.amountCents, 0), 0);

/**
 * The money account an entry moved money on, shown before its amount: the account by the first word of its name
 * ("ING betaalrekening" → ING), the full name on hover. One account: what came in (+) or went out (−). From one money
 * account to another: both, and the amount without a sign. None (a memoriaal entry): nothing, and the amount as before.
 */
type MoneyShown = { label: string; title: string; text: string; tone: "in" | "out" | null };

function moneyOf(entry: Entry, names: ReadonlyMap<string, string>): MoneyShown {
  const nets = new Map<string, number>();
  for (const line of entry.lines) {
    if (names.has(line.accountCode)) nets.set(line.accountCode, (nets.get(line.accountCode) ?? 0) + line.amountCents);
  }
  const name = (code: string) => names.get(code)!;
  const short = (code: string) => name(code).split(" ")[0]!;
  const unsigned = (label: string, title: string): MoneyShown => ({ label, title, text: formatEuro(amountOf(entry)), tone: null });
  if (nets.size === 0) return unsigned("", "");
  const moved = [...nets].filter(([, cents]) => cents !== 0);
  if (moved.length === 1) {
    const [code, cents] = moved[0]!;
    return { label: short(code), title: name(code), text: `${cents > 0 ? "+" : "−"}\u00a0${formatEuro(Math.abs(cents))}`, tone: cents > 0 ? "in" : "out" };
  }
  const from = moved.filter(([, cents]) => cents < 0);
  const to = moved.filter(([, cents]) => cents > 0);
  if (from.length === 1 && to.length === 1) {
    const ends = [from[0]![0], to[0]![0]];
    return unsigned(ends.map(short).join(" → "), ends.map(name).join(" → "));
  }
  // More (the beginbalans): a bank with two accounts, like ING's betaal- and kwartaalrekening, is named once.
  const codes = [...nets.keys()];
  return unsigned([...new Set(codes.map(short))].join(" · "), codes.map(name).join(" · "));
}

const toneClass = { in: "text-green-dark", out: "text-redbrown" } as const;

function Filters({ accounts, value, onChange }: { accounts: LedgerAccount[]; value: EntryFilter; onChange(next: EntryFilter): void }) {
  return (
    <div className="flex flex-wrap items-end gap-3 px-2 sm:px-3">
      <label className={label}>
        Jaar
        <select className={`${field} w-28`} value={value.year} onChange={(event) => onChange({ ...value, year: Number(event.target.value) })}>
          {years().map((year) => (
            <option key={year} value={year}>
              {year}
            </option>
          ))}
        </select>
      </label>
      <label className={label}>
        Van
        <input type="date" className={field} value={value.from ?? ""} onChange={(event) => onChange({ ...value, from: event.target.value })} />
      </label>
      <label className={label}>
        Tot
        <input type="date" className={field} value={value.to ?? ""} onChange={(event) => onChange({ ...value, to: event.target.value })} />
      </label>
      <label className={label}>
        Rekening
        <select className={field} value={value.account ?? ""} onChange={(event) => onChange({ ...value, account: event.target.value })}>
          <option value="">Alle rekeningen</option>
          {accounts.map((account) => (
            <option key={account.code} value={account.code}>{`${account.code} ${account.name}`}</option>
          ))}
        </select>
      </label>
      <label className={label}>
        Bedrag
        <AmountField valueCents={value.amountCents ?? null} onChange={(cents) => onChange({ ...value, amountCents: cents ?? undefined })} onUnreadable={() => {}} className="w-32 text-right tabular-nums" />
      </label>
      <label className={`${label} min-w-0 flex-1`}>
        Tekst
        <input type="search" className={field} value={value.text ?? ""} onChange={(event) => onChange({ ...value, text: event.target.value })} />
      </label>
    </div>
  );
}

/** Green: the entry has its attachment. As wide and as high as the light-orange Zoek bijlage beside it. */
const attachmentLink =
  "inline-flex min-h-11 items-center justify-center rounded-full border-2 border-green bg-green px-5 py-2 font-semibold text-white active:bg-green-dark";

/** Search the entries of a year, and make a new one. */
export function EntriesPage() {
  const api = useLedgerWrites();
  const navigate = useNavigate();
  const accounts = useAdminData<LedgerAccount[]>(ledgerPath.accounts);
  const [filter, setFilter] = useState<EntryFilter>({ year: thisYear() });
  const settled = useSettled(filter);
  const entries = useAdminData<Entry[]>(ledgerPath.entries(settled));
  const [creating, setCreating] = useState(false);
  // The entry whose "Zoek bijlage" is open; one at a time.
  const [searching, setSearching] = useState<string | null>(null);
  // Kas, the banks and Mollie, by code: what the list shows before an amount.
  const moneyNames = new Map((accounts.data ?? []).filter((account) => account.money).map((account) => [account.code, account.name]));

  return (
    <div>
      <PageTitle>Boekingen</PageTitle>
      <p className="mt-4">
        <Button onClick={() => setCreating(!creating)}>Nieuwe boeking</Button>
      </p>
      <Loaded from={accounts}>
        {(list) => (
          <>
            {creating && (
              <Section title="Nieuwe boeking">
                <div className="px-2 sm:px-3">
                  <EntryForm
                    accounts={list}
                    onCancel={() => setCreating(false)}
                    onSave={async (body) => {
                      const answer = await api.createEntry(body);
                      if (answer.ok) void navigate(entryRoute(answer.data.id));
                      return answer;
                    }}
                  />
                </div>
              </Section>
            )}
            <Section title="Zoeken">
              <Filters accounts={list} value={filter} onChange={setFilter} />
            </Section>
          </>
        )}
      </Loaded>
      <Loaded from={entries}>
        {(list) => (
          <Section title={`Boekingen ${settled.year}`}>
            {list.length === 0 ? (
              <p className="px-2 text-lg text-ink/70 sm:px-3">Geen boekingen gevonden.</p>
            ) : (
              <ul>
                {/* The Worker sends them oldest first (the jaaroverzicht needs that order); here the newest is on top. */}
                {[...list].reverse().map((entry) => {
                  const money = moneyOf(entry, moneyNames);
                  return (
                    <li key={entry.id} className="border-t border-sand first:border-t-0">
                      {/* Four fixed columns from tablet width on: the entry, the button for its attachment, the money account, the
                          amount. Every button is as wide as the next, so they stand under one another; the accounts start at one
                          edge and the amounts end at one edge. */}
                      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 px-2 sm:grid sm:grid-cols-[minmax(0,1fr)_11rem_7rem_8.5rem] sm:px-3">
                        <Link to={entryRoute(entry.id)} className="flex min-h-11 min-w-0 flex-1 flex-wrap items-baseline gap-x-4 gap-y-1 py-3 active:bg-sand">
                          <span className="w-10 font-semibold tabular-nums">{entry.number}</span>
                          <span className="tabular-nums text-ink/70">{formatDateNl(entry.date)}</span>
                          <span className="min-w-0 flex-1 text-lg">{entry.description}</span>
                        </Link>
                        {/* Just left of the account and the amount: the file, or the way to find it. */}
                        {entry.attachments.length === 1 ? (
                          <a className={`${attachmentLink} sm:w-full`} href={ledgerPath.attachment(entry.attachments[0]!.id)} target="_blank" rel="noopener">
                            Bijlage
                          </a>
                        ) : entry.attachments.length > 1 ? (
                          <Link className={`${attachmentLink} sm:w-full`} to={entryRoute(entry.id)}>
                            {count(entry.attachments.length, "bijlage", "bijlagen")}
                          </Link>
                        ) : (
                          <Button variant="todo" className="sm:w-full" aria-expanded={searching === entry.id} onClick={() => setSearching(searching === entry.id ? null : entry.id)}>
                            Zoek bijlage
                          </Button>
                        )}
                        <span className="text-sm font-semibold uppercase tracking-wide text-ink/70" title={money.title || undefined}>
                          {money.label}
                        </span>
                        <strong className={`tabular-nums sm:text-right ${money.tone ? toneClass[money.tone] : ""}`}>{money.text}</strong>
                      </div>
                      {searching === entry.id && (
                        <GmailSearch
                          entryId={entry.id}
                          onClose={() => setSearching(null)}
                          onAdded={() => {
                            // Only this entry's panel closes: another may have been opened while the file was added.
                            setSearching((open) => (open === entry.id ? null : open));
                            entries.reload();
                          }}
                        />
                      )}
                    </li>
                  );
                })}
              </ul>
            )}
          </Section>
        )}
      </Loaded>
    </div>
  );
}
