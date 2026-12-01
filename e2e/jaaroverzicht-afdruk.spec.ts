import { expect, test } from "@playwright/test";
import { buildXaf } from "../shared/fixtures/xaf-2026";
import { openBeheer, prepare } from "./setup";

// Runs after the other boekhouding specs on purpose: it reads in the default made-up auditfile and leaves it in the books.
// A real A4 print with the default margins is about 700 CSS pixels wide.
test("the printed jaaroverzicht fits at A4 width: no column of the balans or the winst en verlies is clipped", async ({ page, request }) => {
  const { cookie } = await prepare(request);
  await page.setViewportSize({ width: 700, height: 1000 });
  await openBeheer(page, cookie);
  // Another test may have read in an auditfile already: then the app asks to replace it.
  page.on("dialog", (dialog) => void dialog.accept());
  await page.goto("/beheer/boekhouding/eboekhouden-2026");
  await page.getByLabel("Kies het auditbestand (.xaf)").setInputFiles({ name: "auditfile-2026.xaf", mimeType: "application/xml", buffer: Buffer.from(buildXaf()) });
  const saved = page.waitForResponse((response) => response.url().includes("/api/admin/boekhouding/") && response.request().method() !== "GET");
  await page.getByRole("button", { name: "Overnemen", exact: true }).click();
  expect((await saved).ok(), "read in").toBe(true);

  await page.goto("/beheer/boekhouding/jaar/2026/afdruk");
  await expect(page.getByText(/Resultaat:/).first()).toBeVisible({ timeout: 20_000 });
  await page.emulateMedia({ media: "print" });

  for (const name of ["Bezittingen", "Eigen vermogen en schulden", "Kosten", "Opbrengsten"]) {
    const region = page.getByRole("region", { name, exact: true });
    const fit = await region.evaluate((element) => {
      const edge = element.getBoundingClientRect().right;
      const wrapper = element.querySelector("table")!.parentElement!;
      const amounts = [...element.querySelectorAll("tbody tr td:last-child")].map((cell) => cell.getBoundingClientRect().right);
      return {
        region: element.scrollWidth - element.clientWidth,
        wrapper: wrapper.scrollWidth - wrapper.clientWidth,
        beyond: Math.max(...amounts) - edge,
        page: document.documentElement.scrollWidth - window.innerWidth,
      };
    });
    expect(fit.region, `${name}: the region does not scroll`).toBeLessThanOrEqual(0);
    expect(fit.wrapper, `${name}: the table fits its frame`).toBeLessThanOrEqual(0);
    expect(fit.beyond, `${name}: the last amount ends inside the column`).toBeLessThanOrEqual(0.5);
    expect(fit.page, `${name}: the page does not scroll sideways`).toBeLessThanOrEqual(0);
  }
});
