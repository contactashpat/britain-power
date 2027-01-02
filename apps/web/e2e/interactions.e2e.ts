import { readFileSync } from "node:fs";
import type { StationOutput } from "@britain-power/api-contract";
import { expect, test, type Page } from "@playwright/test";

const COUNTRIES = "/economy/countries";
const chips = (page: Page) => page.getByRole("navigation", { name: "Countries to show beside Britain" });
const ranges = (page: Page) => page.getByRole("navigation", { name: "How far back to show" });
const charts = (page: Page) => page.locator(".chart svg[role=img]");

/** Opens a page and waits until its controls answer to clicks. */
async function open(page: Page, path: string) {
  await page.goto(path);
  await page.waitForLoadState("networkidle");
}

test.describe("comparing countries", () => {
  test("pointing at one chart shows that month on every chart", async ({ page, isMobile }) => {
    test.skip(isMobile, "There is no pointer to hover with on a phone");
    await open(page, COUNTRIES);
    const count = await charts(page).count();
    expect(count).toBeGreaterThan(1);
    await expect(page.locator(".chart-tooltip")).toHaveCount(0);

    const box = (await charts(page).first().boundingBox())!;
    await page.mouse.move(box.x + box.width * 0.6, box.y + box.height / 2);

    const tips = page.locator(".chart-tooltip");
    await expect(tips).toHaveCount(count);
    const month = await tips.first().locator(".chart-tooltip-time").innerText();
    expect(month).toMatch(/^[A-Z][a-z]+ \d{4}$/);
    for (const tip of await tips.all()) await expect(tip.locator(".chart-tooltip-time")).toHaveText(month);
    await expect(tips.first().locator(".chart-tooltip-row").first()).toContainText(/\d/);

    await page.mouse.move(0, 0);
    await expect(tips).toHaveCount(0);
  });

  test("switching a country off takes it out of the page and the address", async ({ page }) => {
    await open(page, COUNTRIES);
    const germany = chips(page).getByRole("link", { name: "Germany" });
    const figures = page.locator("table.latest").first();
    await expect(germany).toHaveAttribute("aria-pressed", "true");
    await expect(figures.getByText("Germany")).toBeVisible();

    // Two countries with one interest rate draw one line, and the page says so without being asked.
    const sameLine = page.getByText("Countries that use the euro share one rate");
    await expect(sameLine).toBeVisible();

    await germany.click();
    await expect(page).toHaveURL(/with=US(%2C|,)FR/);
    await expect(sameLine).toHaveCount(0);
    await expect(germany).toHaveAttribute("aria-pressed", "false");
    await expect(figures.getByText("Germany")).toHaveCount(0);
    await expect(figures.getByText("France")).toBeVisible();

    await germany.click();
    await expect(page).not.toHaveURL(/with=/);
    await expect(figures.getByText("Germany")).toBeVisible();
  });

  test("what is worth noticing is listed for the countries shown, and only those", async ({ page }) => {
    const places = page.locator(".noticed .place");
    await open(page, COUNTRIES);
    await expect(places.filter({ hasText: "Euro area" })).toHaveCount(1);
    await expect(places.filter({ hasText: "US" })).not.toHaveCount(0);
    await open(page, `${COUNTRIES}?with=US`);
    await expect(places.filter({ hasText: "US" })).not.toHaveCount(0);
    await expect(places.filter({ hasText: "Euro area" })).toHaveCount(0);
  });

  test("the notes on how countries differ are folded away until asked for", async ({ page }) => {
    await open(page, COUNTRIES);
    const card = page.locator("section.measure").first();
    const note = card.locator("details .note").first();
    await expect(note).toBeHidden();
    await card.getByText("How these figures differ").click();
    await expect(note).toBeVisible();
  });

  test("a shorter stretch starts the charts later", async ({ page }) => {
    await open(page, COUNTRIES);
    const startYear = async () => Number((await charts(page).first().getAttribute("aria-label"))!.match(/(\d{4}) to /)![1]);
    const fifteen = await startYear();

    await ranges(page).getByRole("link", { name: "5 years", exact: true }).click();
    await expect(page).toHaveURL(/range=5y/);
    await expect(ranges(page).getByRole("link", { name: "5 years", exact: true })).toHaveClass(/chosen/);
    await expect.poll(startYear).toBeGreaterThan(fifteen);

    await ranges(page).getByRole("link", { name: "All" }).click();
    await expect(page).toHaveURL(/range=all/);
    await expect.poll(startYear).toBeLessThan(fifteen);
  });

  for (const [old, country] of [["/economy/us", "US"], ["/economy/de", "Germany"]] as const) {
    test(`the old ${old} address lands on the shared page with only that country`, async ({ page }) => {
      await open(page, old);
      await expect(page).toHaveURL(/\/economy\/countries\?with=(US|DE)$/);
      for (const chip of await chips(page).getByRole("link").all()) {
        await expect(chip).toHaveAttribute("aria-pressed", String((await chip.innerText()).trim() === country));
      }
    });
  }
});

test.describe("comparing measures", () => {
  test("switching a measure off and on changes the charts", async ({ page }) => {
    await open(page, "/economy/compare");
    const measures = page.getByRole("navigation", { name: "Measures to show" });
    const on = measures.locator("a[aria-pressed=true]");
    const before = await on.count();
    expect(before).toBeGreaterThan(1);
    const first = on.first();
    const name = (await first.innerText()).trim();
    const chip = measures.getByRole("link", { name, exact: true });

    await chip.click();
    await expect(chip).toHaveAttribute("aria-pressed", "false");
    await expect(on).toHaveCount(before - 1);
    await expect(page).toHaveURL(/show=/);

    await measures.getByRole("link", { name: "Select all" }).click();
    await expect(measures.locator("a[aria-pressed=false]")).toHaveCount(0);
  });

  test("one chart and separate charts can be swapped", async ({ page }) => {
    await open(page, "/economy/compare");
    await page.getByRole("navigation", { name: "Measures to show" }).getByRole("link", { name: "Select all" }).click();
    await expect.poll(() => charts(page).count()).toBeGreaterThan(1);
    const how = page.getByRole("navigation", { name: "How to draw them" });
    await how.getByRole("link", { name: "One chart" }).click();
    await expect(page).toHaveURL(/view=one/);
    await expect(charts(page)).toHaveCount(1);
    await how.getByRole("link", { name: "Separate charts" }).click();
    await expect.poll(() => charts(page).count()).toBeGreaterThan(1);
  });
});

test.describe("one measure", () => {
  test("a card on the economy page opens that measure's history, and the stretch can be changed", async ({ page }) => {
    await open(page, "/economy/bankRate");
    await expect(charts(page).first()).toBeVisible();
    await ranges(page).getByRole("link", { name: "5 years", exact: true }).click();
    await expect(page).toHaveURL(/\/economy\/bankRate\?range=5y/);
    await expect(ranges(page).getByRole("link", { name: "5 years", exact: true })).toHaveClass(/chosen/);
  });
});

test.describe("getting around", () => {
  test("the top bar goes to each system and marks where you are", async ({ page }) => {
    await open(page, "/");
    const bar = page.getByRole("navigation", { name: "Systems" });
    for (const name of ["Gas", "Economy", "Parliament"]) {
      await bar.getByRole("link", { name, exact: true }).click();
      await expect(bar.getByRole("link", { name, exact: true })).toHaveAttribute("aria-current", "page");
      await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    }
  });

  test("every line under Worth noticing leads to a page that opens", async ({ page, request }) => {
    await open(page, "/");
    const links = page.locator(".noticed a");
    expect(await links.count()).toBeGreaterThan(0);
    const addresses = [...new Set(await links.evaluateAll((all) => all.map((link) => link.getAttribute("href")!)))];
    for (const address of addresses) expect((await request.get(address)).status(), address).toBe(200);

    await links.first().click();
    await expect(page).toHaveURL(new RegExp(addresses[0]!.replace(/[?]/g, "\\?").replace(/,/g, "(,|%2C)") + "$"));
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    await expect(page.getByText("There is no measure by that name")).toHaveCount(0);
  });
});

test.describe("the power page's drawings", () => {
  test("the power page marks every station told to make less, and adds up the wind held back", async ({ page }) => {
    // Worked out from the recording, so recording again on a day with nothing held back does not break this.
    const recorded: StationOutput = JSON.parse(readFileSync(new URL("./fixtures/generation.stations.json", import.meta.url), "utf8"));
    const told = [...recorded.stations, ...recorded.windFarms].filter((station) => station.turnedDownMw > 0);
    const windHeldBack = [...recorded.stations.filter((station) => station.fuel === "wind"), ...recorded.windFarms].reduce((sum, farm) => sum + farm.turnedDownMw, 0);

    await page.goto("/power");
    await expect(page.locator(".turned-down")).toHaveCount(told.length);
    await expect(page.getByText("of wind is being held back")).toHaveCount(windHeldBack > 0 ? 1 : 0);
    if (windHeldBack > 0) await expect(page.locator(".held-back strong")).toHaveText(`${windHeldBack.toLocaleString("en-GB")} MW of wind is being held back.`);
    await expect(page.locator(".farms g.making")).not.toHaveCount(0);
  });

  test("each undersea link is a line of its own, named where there is room and always when pointed at", async ({ page }) => {
    await page.goto("/power");
    await page.waitForLoadState("networkidle");
    const names = page.locator(".link-name");
    await expect(page.locator(".link .flow")).toHaveCount(10);
    await expect(names.filter({ hasText: "Viking" })).toHaveCount(1);
    // Too short for its name until the map is zoomed in.
    await expect(names.filter({ hasText: "ElecLink" })).toHaveCount(0);
    // A narrower map needs one more step than a wide one.
    for (let step = 0; step < 3; step++) await page.getByRole("button", { name: "Zoom in" }).click();
    await expect(names.filter({ hasText: "ElecLink" })).toHaveCount(1);
    await expect(page.getByRole("img", { name: /^IFA2 · France, .+ (coming in|going out)$|^IFA2 · France, Idle$/ })).toHaveCount(1);
  });

  test("on a wide screen the map runs the full width of the page", async ({ page, isMobile }) => {
    test.skip(isMobile, "A phone's page is one column, so everything is already full width");
    await page.goto("/power");
    const [board, map] = await Promise.all([page.locator(".power-board").boundingBox(), page.locator(".area-map").boundingBox()]);
    expect(map!.width).toBe(board!.width);
    expect((await page.locator(".area-map .map-frame").boundingBox())!.height).toBeGreaterThan(430);
  });

  test("the list of stations opens beneath the map without hiding it, and closes again", async ({ page }) => {
    await page.goto("/power");
    const map = page.locator(".area-map .map-frame");
    const heading = page.locator(".stations summary");
    const closed = (await map.boundingBox())!.height;
    await heading.click();
    await expect(page.getByRole("cell", { name: "Nuclear" }).first()).toBeVisible();
    // The map keeps its size: the list opens beneath it and pushes the rest of the page down.
    expect((await map.boundingBox())!.height).toBe(closed);
    await heading.click();
    await expect(page.getByRole("cell", { name: "Nuclear" }).first()).toBeHidden();
    expect((await map.boundingBox())!.height).toBe(closed);
  });

  test("no label in the flow diagram is cut off at its edge", async ({ page }) => {
    await open(page, "/power");
    const drawing = (await page.locator(".flowchart svg").boundingBox())!;
    const labels = await page.locator(".flowchart-node text").all();
    expect(labels.length).toBeGreaterThan(2);
    for (const label of labels) {
      const box = (await label.boundingBox())!;
      expect(box.x, await label.textContent() ?? "").toBeGreaterThanOrEqual(drawing.x);
      expect(box.x + box.width, await label.textContent() ?? "").toBeLessThanOrEqual(drawing.x + drawing.width);
    }
  });

  test("on a phone the zoom buttons sit beneath the map, not over it", async ({ page, isMobile }) => {
    test.skip(!isMobile, "On a wide screen the buttons sit in the map's corner, clear of its labels");
    await open(page, "/power");
    const map = (await page.locator(".map-frame").boundingBox())!;
    const buttons = page.locator(".zoom button");
    await expect(buttons.first()).toBeVisible();
    for (const button of await buttons.all()) expect((await button.boundingBox())!.y).toBeGreaterThanOrEqual(map.y + map.height);
  });
});

test.describe("more countries than fit", () => {
  test("a sixth can't be switched on until one is switched off", async ({ page }) => {
    await open(page, `${COUNTRIES}?with=US,DE,FR,IT,ES`);
    const sweden = chips(page).getByText("Sweden");
    await expect(sweden).toHaveAttribute("aria-disabled", "true");
    await expect(page.getByText("Up to 5 countries can be shown")).toBeVisible();

    await chips(page).getByRole("link", { name: "US" }).click();
    await chips(page).getByRole("link", { name: "Sweden" }).click();
    await expect(page).toHaveURL(/with=DE(%2C|,)FR(%2C|,)IT(%2C|,)ES(%2C|,)SE/);
    await expect(page.locator("table.latest").first().getByText("Sweden")).toBeVisible();
  });
});
