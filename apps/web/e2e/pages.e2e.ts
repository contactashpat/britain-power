import { expect, test } from "@playwright/test";

/** Every page of the site, with the heading it should open under. */
const PAGES: [path: string, heading: RegExp][] = [
  ["/", /How Britain runs/],
  ["/power", /./],
  ["/gas", /./],
  ["/water", /./],
  ["/europe", /./],
  ["/economy", /./],
  ["/economy/bankRate", /./],
  ["/economy/compare", /./],
  ["/economy/countries", /Britain's economy beside other countries'/],
  ["/finances", /./],
  ["/finances/compare", /./],
  ["/health", /./],
  ["/health/compare", /./],
  ["/parliament", /./],
];

for (const [path, heading] of PAGES) {
  test(`${path} opens, shows figures and fits the screen`, async ({ page }) => {
    const problems: string[] = [];
    page.on("pageerror", (error) => problems.push(`error: ${error.message}`));
    page.on("console", (message) => {
      if (message.type() === "error") problems.push(`console: ${message.text()}`);
    });

    const response = await page.goto(path);
    expect(response?.status()).toBe(200);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(heading);
    await expect(page.getByText("The data service isn't responding")).toHaveCount(0);
    // The page has come alive in the browser, not just arrived as text.
    await page.waitForLoadState("networkidle");

    // Nothing sticks out past the right edge, which on a phone means scrolling sideways.
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(overflow, "width of content beyond the screen, in pixels").toBeLessThanOrEqual(0);
    expect(problems).toEqual([]);
  });
}

test("an address that doesn't exist says so", async ({ page }) => {
  const response = await page.goto("/no-such-page");
  expect(response?.status()).toBe(404);
  await expect(page.getByRole("heading", { name: "Page not found" })).toBeVisible();
});
