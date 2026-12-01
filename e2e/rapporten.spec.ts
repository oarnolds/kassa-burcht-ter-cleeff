import { readFileSync } from "node:fs";
import { expect, test, type Locator, type Page } from "@playwright/test";
import { booking, buildXaf, credit, debit } from "../shared/fixtures/xaf-2026";
import { openBeheer, prepare } from "./setup";

const box = async (locator: Locator) => {
  const found = await locator.boundingBox();
  expect(found, "on the page").not.toBeNull();
  return found!;
};

/** A year with a few costs and incomes, read in as e-Boekhouden's 2026, then the reports. */
async function openReports(page: Page, request: Parameters<typeof prepare>[0]): Promise<void> {
  const { cookie } = await prepare(request);
  await openBeheer(page, cookie);
  // Another test may have read in an auditfile already: then the app asks to replace it.
  page.on("dialog", (dialog) => void dialog.accept());
  await page.goto("/beheer/boekhouding/eboekhouden-2026");
  await page.getByLabel("Kies het auditbestand (.xaf)").setInputFiles({
    name: "auditfile-2026.xaf",
    mimeType: "application/xml",
    buffer: Buffer.from(
      buildXaf({
        bookings: [
          booking("1010", "20001", "2026-03-05", "Huur", debit("4301", "420"), credit("1010", "420")),
          booking("1010", "20002", "2026-04-07", "Subsidie", debit("1010", "1500"), credit("8020", "1500")),
          booking("1010", "20003", "2026-05-09", "Water", debit("4309", "25.3"), credit("1010", "25.3")),
          booking("1010", "20004", "2026-06-01", "Entree", debit("1010", "86.4"), credit("8012", "86.4")),
        ],
      }),
    ),
  });
  const saved = page.waitForResponse((response) => response.url().includes("/api/admin/boekhouding/") && response.request().method() !== "GET");
  await page.getByRole("button", { name: "Overnemen", exact: true }).click();
  expect((await saved).ok(), "read in").toBe(true);
  await page.goto("/beheer/boekhouding/rapporten");
}

/** The two totals of a report stand on one line, whatever the number of lines above them. */
async function totalsOnOneLine(page: Page, left: [string, RegExp], right: [string, RegExp]): Promise<void> {
  const one = await box(page.getByRole("region", { name: left[0], exact: true }).getByRole("row", { name: left[1] }));
  const other = await box(page.getByRole("region", { name: right[0], exact: true }).getByRole("row", { name: right[1] }));
  expect(Math.abs(one.y - other.y), "the totals on one line").toBeLessThan(1);
  expect(Math.abs(one.height - other.height), "equally high").toBeLessThan(1);
}

for (const width of [1280, 1180]) {
  test(`Rapporten at ${width} wide: the totals on one line, an account's lines in view, and a PDF`, async ({ page, request }) => {
    await page.setViewportSize({ width, height: 800 });
    await openReports(page, request);

    // Balans: every line as high as the next (an account, a line of its own, the debt or Geen schulden: earlier tests
    // in the same database may have changed the opening), the totals on one line.
    const assets = page.getByRole("region", { name: "Bezittingen", exact: true });
    await expect(assets.getByRole("button", { name: /1010 ING betaalrekening/ })).toBeVisible();
    const right = page.getByRole("region", { name: "Eigen vermogen en schulden", exact: true });
    const heights = await Promise.all(
      [assets.getByRole("row", { name: /1010 ING/ }), right.getByRole("row", { name: /^Winst 2026|^Verlies 2026/ }), right.getByRole("row", { name: /1700 Nog te betalen|Geen schulden/ })].map(box),
    );
    for (const one of heights) expect(Math.abs(one.height - heights[0]!.height), "every line equally high").toBeLessThan(1);
    await totalsOnOneLine(page, ["Bezittingen", /Totaal bezittingen/], ["Eigen vermogen en schulden", /Totaal eigen vermogen en schulden/]);
    // The light lines between the rows at the same height left and right, the small headings Eigen vermogen and
    // Schulden counting as a row: row by row, both columns start and end at the same height.
    const rowsOf = async (column: Locator) => {
      const rows = await column.getByRole("row").all();
      return Promise.all(rows.slice(0, -1).map(box)); // the last row is the total
    };
    const [leftRows, rightRows] = [await rowsOf(assets), await rowsOf(right)];
    for (let i = 0; i < Math.min(leftRows.length, rightRows.length); i++) {
      expect(Math.abs(leftRows[i]!.y - rightRows[i]!.y), `row ${i + 1} starts at the same height`).toBeLessThan(1);
      expect(Math.abs(leftRows[i]!.height - rightRows[i]!.height), `row ${i + 1} as high`).toBeLessThan(1);
    }
    expect(await right.getByRole("row", { name: "Eigen vermogen", exact: true }).evaluate((row) => getComputedStyle(row).borderTopStyle)).toBe("solid");

    // The lines of an account come into view: they are under the whole report.
    await assets.getByRole("button", { name: /1010 ING betaalrekening/ }).click();
    const lines = page.getByRole("region", { name: /^1010 ING betaalrekening,/ });
    await expect(lines).toBeInViewport();
    await lines.getByRole("button", { name: "Sluiten" }).click();
    await expect(lines).toHaveCount(0);

    // A PDF of the balance, named after its date.
    const balance = page.waitForEvent("download");
    await page.getByRole("button", { name: "PDF downloaden" }).click();
    const balanceFile = await balance;
    expect(balanceFile.suggestedFilename()).toMatch(/^balans-\d{4}-\d{2}-\d{2}\.pdf$/);
    expect(readFileSync(await balanceFile.path()).subarray(0, 8).toString("latin1")).toBe("%PDF-1.4");

    // Winst en verlies: no column of the year before, the totals on one line, and its PDF.
    await page.getByRole("button", { name: "Winst en verlies", exact: true }).click();
    const costs = page.getByRole("region", { name: "Kosten", exact: true });
    await expect(costs.getByRole("button", { name: /4301 Huur/ })).toBeVisible();
    await expect(costs.getByRole("columnheader")).toHaveCount(0);
    await totalsOnOneLine(page, ["Kosten", /Totaal kosten/], ["Opbrengsten", /Totaal opbrengsten/]);
    const result = page.waitForEvent("download");
    await page.getByRole("button", { name: "PDF downloaden" }).click();
    expect((await result).suggestedFilename()).toMatch(/^winst-en-verlies-2026-01-01-tm-\d{4}-\d{2}-\d{2}\.pdf$/);
  });
}
