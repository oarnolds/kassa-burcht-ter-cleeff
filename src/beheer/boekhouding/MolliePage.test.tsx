import { screen, within } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import type { MollieMonth } from "../../../shared/ledger-types";
import { calls, mockApi, mockLoggedIn, renderAt, rowIn, tap } from "../../test-utils";
import { accounts, base } from "./ledger-test-data";

const month = (extra: Partial<MollieMonth> = {}): MollieMonth => ({
  month: "2027-03",
  kassaPinCents: 420,
  molliePosCents: 870,
  onlyInKassa: [{ saleId: "s1", date: "2027-03-21", amountCents: 300 }],
  onlyAtMollie: [{ paymentId: "tr_extra", date: "2027-03-23", amountCents: 500 }],
  otherByAccount: [
    { accountCode: "8000", cents: 3200 },
    { accountCode: "8010", cents: 7500 },
    { accountCode: "8012", cents: 320 },
    { accountCode: "8025", cents: 1000 },
  ],
  costsCents: 238,
  balance: { ledgerCents: 3520, mollieCents: 3320, inTransitCents: 0, withheldCents: 0, differenceCents: 200 },
  ...extra,
});

const income = (code: string, name: string) => ({ code, name, kind: "income" as const, money: false, hidden: false, formerly: [code] });
const named = [...accounts, income("8000", "Contributie particulier"), income("8010", "Verhuur"), income("8025", "Donaties")];

it("shows the month's pin, the differences and the balance", async () => {
  vi.useFakeTimers({ toFake: ["Date"], now: new Date("2027-04-10T10:00:00.000Z") });
  try {
    mockLoggedIn();
    mockApi({
      [`${base}/accounts`]: named,
      [`${base}/mollie/month`]: (req: { url: string }) => {
        const asked = new URL(req.url, "http://localhost").searchParams.get("month");
        return asked === "2027-03"
          ? month()
          : month({ month: asked!, kassaPinCents: 0, molliePosCents: 0, onlyInKassa: [], onlyAtMollie: [], otherByAccount: [], costsCents: 0, balance: { ledgerCents: 0, mollieCents: null, inTransitCents: 0, withheldCents: 0, differenceCents: null } });
      },
    });
    renderAt("/beheer/boekhouding/mollie");

    // The current month first, with nothing to compare yet; the next month cannot be chosen.
    expect(await screen.findByRole("heading", { name: "april 2027" })).toBeInTheDocument();
    expect(calls("GET").some((call) => call.url === `${base}/mollie/month?month=2027-04`)).toBe(true);
    expect(screen.getByRole("button", { name: "Volgende maand" })).toBeDisabled();
    expect(await screen.findByText("Saldo bij Mollie nog niet bekend, in de boekhouding € 0,00")).toBeInTheDocument();

    await tap("Vorige maand");
    expect(await screen.findByRole("heading", { name: "maart 2027" })).toBeInTheDocument();
    expect(await screen.findByText("Saldo bij Mollie € 33,20, in de boekhouding € 35,20")).toBeInTheDocument();
    expect(rowIn("Pin", "Pin in de kassa").getByText("€ 4,20")).toBeInTheDocument();
    expect(rowIn("Pin", "Pin bij Mollie").getByText("€ 8,70")).toBeInTheDocument();
    // The kassa books a pin sale only once the server has read at Mollie that it was paid: one without a payment at
    // Mollie does not happen, so the page does not ask after it.
    expect(screen.queryByRole("region", { name: "Alleen in de kassa" })).not.toBeInTheDocument();
    // Every pin payment goes through the kassa: the page does not ask after one at Mollie only either.
    expect(screen.queryByRole("region", { name: "Alleen bij Mollie" })).not.toBeInTheDocument();
    // The other payments by where they came in: the website (joining, renting) and the QR code (entry tickets).
    const website = "Website (lid worden en huur)";
    expect(rowIn(website, "8000 Contributie particulier").getByText("€ 32,00")).toBeInTheDocument();
    expect(rowIn(website, "8010 Verhuur").getByText("€ 75,00")).toBeInTheDocument();
    expect(rowIn(website, "Totaal").getByText("€ 107,00")).toBeInTheDocument();
    // An account whose name is not known is shown by its number.
    expect(rowIn("QR-code (entreetickets)", "8012").getByText("€ 3,20")).toBeInTheDocument();
    expect(rowIn("QR-code (entreetickets)", "Totaal").getByText("€ 3,20")).toBeInTheDocument();
    // An account of neither, by a rule made later, is not lost.
    expect(rowIn("Overig", "8025 Donaties").getByText("€ 10,00")).toBeInTheDocument();
    const other = within(screen.getByRole("region", { name: "Overige betalingen" }));
    expect(other.getAllByRole("heading").map((heading) => heading.textContent)).toEqual(["Overige betalingen", website, "QR-code (entreetickets)", "Overig"]);
    expect(rowIn("Kosten", "Kosten Mollie").getByText("€ 2,38")).toBeInTheDocument();
    expect(within(screen.getByRole("region", { name: "Saldo" })).getByText("verschil € 2,00")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Volgende maand" })).toBeEnabled();
  } finally {
    vi.useRealTimers();
  }
});

it("says so when there are no differences", async () => {
  mockLoggedIn();
  mockApi({
    [`${base}/accounts`]: named,
    [`${base}/mollie/month`]: month({ onlyInKassa: [], onlyAtMollie: [], otherByAccount: [], balance: { ledgerCents: 3320, mollieCents: 3320, inTransitCents: 0, withheldCents: 0, differenceCents: 0 } }),
  });
  renderAt("/beheer/boekhouding/mollie?maand=2027-03");
  expect(await screen.findByText("Saldo bij Mollie € 33,20, in de boekhouding € 33,20")).toBeInTheDocument();
  expect(within(screen.getByRole("region", { name: "Overige betalingen" })).getByText("Geen.")).toBeInTheDocument();
  expect(screen.queryByText(/verschil/)).not.toBeInTheDocument();
});

it("shows a payout on its way to ING as onderweg, and only the rest as a difference", async () => {
  mockLoggedIn();
  mockApi({
    [`${base}/accounts`]: named,
    [`${base}/mollie/month`]: month({ balance: { ledgerCents: 13320, mollieCents: 3320, inTransitCents: 10000, withheldCents: 0, differenceCents: 0 } }),
  });
  const first = renderAt("/beheer/boekhouding/mollie?maand=2027-03");
  const saldo = () => within(screen.getByRole("region", { name: "Saldo" }));
  expect(await screen.findByText("Saldo bij Mollie € 33,20, in de boekhouding € 133,20")).toBeInTheDocument();
  expect(saldo().getByText("Onderweg naar ING € 100,00")).toBeInTheDocument();
  expect(saldo().queryByText(/verschil/)).not.toBeInTheDocument();
  first.unmount();

  mockApi({ [`${base}/mollie/month`]: month({ balance: { ledgerCents: 13320, mollieCents: 3070, inTransitCents: 10000, withheldCents: 0, differenceCents: 250 } }) });
  renderAt("/beheer/boekhouding/mollie?maand=2027-03");
  expect(await screen.findByText("Onderweg naar ING € 100,00")).toBeInTheDocument();
  expect(saldo().getByText("verschil € 2,50")).toBeInTheDocument();
});

it("names the costs Mollie has already withheld, and then shows no difference and no hint", async () => {
  mockLoggedIn();
  mockApi({
    [`${base}/accounts`]: named,
    [`${base}/mollie/month`]: month({ balance: { ledgerCents: 9860, mollieCents: 8391, inTransitCents: 0, withheldCents: 1469, differenceCents: 0 } }),
  });
  const first = renderAt("/beheer/boekhouding/mollie?maand=2026-11");
  const saldo = () => within(screen.getByRole("region", { name: "Saldo" }));
  expect(await screen.findByText("Saldo bij Mollie € 83,91, in de boekhouding € 98,60")).toBeInTheDocument();
  expect(saldo().getByText("Kosten al ingehouden door Mollie € 14,69")).toBeInTheDocument();
  expect(saldo().getByText("Die boekt de app bij de uitbetaling op 4511 Bankkosten.")).toBeInTheDocument();
  expect(saldo().queryByText(/verschil/)).not.toBeInTheDocument();
  expect(saldo().queryByText(/Hield Mollie iets anders in/)).not.toBeInTheDocument();
  first.unmount();

  // Something else on top: only that is a difference, with the hint.
  mockApi({ [`${base}/mollie/month`]: month({ balance: { ledgerCents: 9860, mollieCents: 5891, inTransitCents: 0, withheldCents: 1469, differenceCents: 2500 } }) });
  renderAt("/beheer/boekhouding/mollie?maand=2026-11");
  expect(await screen.findByText("Kosten al ingehouden door Mollie € 14,69")).toBeInTheDocument();
  expect(saldo().getByText("verschil € 25,00")).toBeInTheDocument();
  expect(saldo().getByText(/Hield Mollie iets anders in/)).toBeInTheDocument();
});

it("offers Mollie months from November 2026 on", async () => {
  vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-12-10T10:00:00.000Z") });
  try {
    mockLoggedIn();
    mockApi({ [`${base}/accounts`]: named, [`${base}/mollie/month`]: (req: { url: string }) => month({ month: new URL(req.url, "http://localhost").searchParams.get("month")! }) });
    renderAt("/beheer/boekhouding/mollie");
    expect(await screen.findByRole("heading", { name: "december 2026" })).toBeInTheDocument();
    await tap("Vorige maand");
    expect(await screen.findByRole("heading", { name: "november 2026" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Vorige maand" })).toBeDisabled();
    expect(calls("GET").some((call) => call.url.includes("month=2026-10"))).toBe(false);
  } finally {
    vi.useRealTimers();
  }
});

it("falls back to the current month for a month before Mollie's start", async () => {
  vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-12-10T10:00:00.000Z") });
  try {
    mockLoggedIn();
    mockApi({ [`${base}/accounts`]: named, [`${base}/mollie/month`]: (req: { url: string }) => month({ month: new URL(req.url, "http://localhost").searchParams.get("month")! }) });
    renderAt("/beheer/boekhouding/mollie?maand=2026-10");
    expect(await screen.findByRole("heading", { name: "december 2026" })).toBeInTheDocument();
    expect(calls("GET").some((call) => call.url.includes("month=2026-10"))).toBe(false);
  } finally {
    vi.useRealTimers();
  }
});
