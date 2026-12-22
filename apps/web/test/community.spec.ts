import { expect, type Page } from "@playwright/test";
import { test, emptyNotebook } from "./browser-api-fixtures";
import { communityFixture } from "./community-fixtures";
import { countryPoint, observeCommunityMap, openCommunityMap, readCommunityMap, selectCountryByKeyboard } from "./community-map-browser";

async function setup(page: Page) {
  const calls: string[] = [];
  await page.route(url => url.pathname === "/test-api/community/countries", route => {
    const url = new URL(route.request().url());
    const year = url.searchParams.get("year");
    if (year === null) return route.fallback();
    calls.push(year);
    return route.fulfill({ json: communityFixture(Number(year)) });
  });
  await observeCommunityMap(page);
  await openCommunityMap(page);
  return calls;
}

for (const width of [1440, 768, 390]) {
  test(`Community map modes, keyboard selection and real aggregates at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 1000 });
    const calls = await setup(page);
    const canvas = page.locator(".maplibregl-canvas");
    const explorers = page.locator(".community-explorer");
    await expect(page.getByRole("button", { name: "Voyageurs", exact: true })).toHaveAttribute("aria-pressed", "true");
    await selectCountryByKeyboard(page, "Japan");
    await expect.poll(() => countryPoint(page, "JPN")).not.toBeNull();
    const japan = await countryPoint(page, "JPN");
    if (!japan) throw new Error("Japan not rendered after country selection");
    await canvas.hover({ position: japan });
    const preview = page.getByLabel("Aperçu : Japan");
    await expect(preview).toContainText("14 voyageurs");
    await expect(preview).toContainText("2 actuellement sur place");
    await canvas.click({ position: japan });
    await expect(page.getByRole("link", { name: "Explorer le pays : Japan" })).toBeVisible();

    const trendColors = await canvas.evaluate(element => {
      const theme = getComputedStyle(element);
      return ["sun", "map-land"].map(token => {
        const rgb = theme.getPropertyValue(`--v-theme-${token}`).split(",").map(value => value.trim());
        if (rgb.length !== 3 || rgb.some(value => !/^\d+$/.test(value))) {
          throw new Error(`Invalid Vuetify color token: ${token}`);
        }
        return `rgba(${rgb.join(", ")}, 1)`;
      });
    });

    await page.getByRole("button", { name: "Tendances", exact: true }).click();

    await expect(page.getByRole("button", { name: "Tendances", exact: true })).toHaveAttribute("aria-pressed", "true");
    await expect.poll(async () => {
      const countries = (await readCommunityMap(page))?.countries;
      return ["JPN", "FRA"].map(iso3 => countries?.find(country => country.iso3 === iso3)?.fill);
    }).toEqual(trendColors);

    await page.getByRole("button", { name: "Flux", exact: true }).click();
    await expect.poll(async () => {
      const map = await readCommunityMap(page);
      if (!map || map.flowVisibility !== "visible") return [];
      const japanLabel = map.countries.find(country => country.iso3 === "JPN")?.label;
      const franceLabel = map.countries.find(country => country.iso3 === "FRA")?.label;
      return map.flows.flatMap(flow =>
        flow.geometry.type === "LineString" &&
        JSON.stringify(flow.geometry.coordinates.at(-1)) === JSON.stringify(japanLabel)
          ? [{ travelers: flow.properties?.travelers,
               fromFrance: JSON.stringify(flow.geometry.coordinates[0]) === JSON.stringify(franceLabel) }]
          : [],
      );
    }).toEqual([
      { travelers: 6, fromFrance: true }, { travelers: 3, fromFrance: false },
      { travelers: 2, fromFrance: false }, { travelers: 1, fromFrance: false },
    ]);
    await expect.soft(explorers.getByText("Les flux communautaires ne sont pas affiches sur cette carte", { exact: false })).toHaveCount(0);
    // The geographic lines are not a substitute for the readable origins list.
    const japanOrigins = explorers.getByRole("region", { name: "Origines des voyageurs vers Japan" });
    await expect.soft(japanOrigins.getByRole("listitem")).toHaveCount(4);
    await expect.soft(japanOrigins.getByRole("listitem").filter({ hasText: /France.*6/s })).toBeVisible();
    expect(calls).toHaveLength(1);
    await selectCountryByKeyboard(page, "France");
    await expect(page.getByRole("link", { name: "Explorer le pays : Japan" })).toHaveCount(0);
    await expect.soft(japanOrigins).toHaveCount(0);
    await expect.soft(explorers.getByText("Aucune origine disponible pour cette destination.", { exact: false })).toBeVisible();
    await expect.configure({ soft: true }).poll(async () => (await readCommunityMap(page))?.flows.length).toBe(0);
    expect(calls).toHaveLength(1);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await expect(explorers.locator('img:not([src*="country-flags"])')).toHaveCount(0);
    if (width === 390) expect((await canvas.boundingBox())?.height).toBeGreaterThan(300);
    await selectCountryByKeyboard(page, "Japan");
    await expect(japanOrigins.getByRole("listitem")).toHaveCount(4);
    await expect.poll(async () => (await readCommunityMap(page))?.flows.length).toBe(4);
    await page.screenshot({ path: test.info().outputPath(`community-flows-${width}.png`), fullPage: true });
  });
}

test("year updates all modes and preserves current presence semantics; no trending is a clean state", async ({ page }) => {
  const calls = await setup(page);
  await selectCountryByKeyboard(page, "Japan");
  await expect(page.getByRole("listbox")).toBeHidden();
  const year = page.getByRole("spinbutton", { name: "Année", exact: true });
  await year.click();
  await expect(year).toBeFocused();
  await year.fill("2025");
  await expect(year).toHaveValue("2025");
  await page.getByRole("button", { name: "Afficher", exact: true }).click();
  await expect.poll(() => calls.at(-1)).toBe("2025");
  await expect.poll(() => countryPoint(page, "JPN")).not.toBeNull();
  const japan = await countryPoint(page, "JPN");
  if (!japan) throw new Error("Japan not rendered after year change");
  await page.locator(".maplibregl-canvas").hover({ position: japan });
  const preview = page.getByLabel("Aperçu : Japan");
  await expect(preview).toContainText("7 voyageurs en 2025");
  await expect(preview).toContainText("2 actuellement sur place");
  await page.getByRole("button", { name: "Tendances", exact: true }).click();
  await expect(page.getByText("Aucun pays tendance pour 2025.", { exact: false })).toBeVisible();
  await page.getByRole("button", { name: "Flux", exact: true }).click();
  await expect.poll(async () => (await readCommunityMap(page))?.flows.length).toBe(0);
  expect(calls).toHaveLength(2);
});

test("year bounds and country search remain keyboard accessible", async ({ page }) => {
  await setup(page);
  await selectCountryByKeyboard(page, "Japan");
  const year = page.getByLabel("Année", { exact: true });
  const apply = page.getByRole("button", { name: "Afficher", exact: true });
  await year.fill("1");
  await apply.click();
  await expect(page.getByRole("link", { name: "Explorer le pays : Japan" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Année précédente" })).toBeDisabled();
  await year.fill("9998");
  await apply.click();
  await expect(page.getByRole("button", { name: "Année suivante" })).toBeDisabled();
});

test("community API error offers recovery without showing stale counts", async ({ page }) => {
  await page.clock.setFixedTime(new Date("2026-09-11T12:00:00Z"));
  await setup(page);
  await selectCountryByKeyboard(page, "Japan");
  await expect.poll(() => countryPoint(page, "JPN")).not.toBeNull();
  const japan = await countryPoint(page, "JPN");
  if (!japan) throw new Error("Japan not rendered after country selection");
  const canvas = page.locator(".maplibregl-canvas");
  const preview = page.getByLabel("Aperçu : Japan");
  await canvas.hover({ position: japan });
  await expect(preview).toContainText("14 voyageurs en 2026");

  const statistics = (url: URL) =>
    url.pathname === "/test-api/community/countries" && url.searchParams.get("year") === "2025";
  const failStatistics = (route: import("@playwright/test").Route) => route.fulfill({ status: 503, json: {} });
  await page.route(statistics, failStatistics);
  const [failure] = await Promise.all([
    page.waitForResponse(response => statistics(new URL(response.url()))),
    page.getByRole("button", { name: "Année précédente" }).click(),
  ]);

  expect(failure.status()).toBe(503);
  const alert = page.getByRole("alert").filter({ hasText: "statistiques" });
  await expect(alert).toBeVisible();
  await canvas.hover({ position: japan });
  await expect(preview).toContainText("Statistiques communautaires indisponibles");
  await expect(preview.getByText("14 voyageurs en 2026")).toHaveCount(0);

  await page.unroute(statistics, failStatistics);
  const [recovery] = await Promise.all([
    page.waitForResponse(response => statistics(new URL(response.url()))),
    alert.getByRole("button", { name: "Réessayer", exact: true }).click(),
  ]);

  expect(recovery.status()).toBe(200);
  await expect(alert).toHaveCount(0);
  await canvas.hover({ position: japan });
  await expect(preview).toContainText("7 voyageurs en 2025");
  await expect(preview).toContainText("2 actuellement sur place");
  await expect.poll(async () => (await readCommunityMap(page))?.countries.find(country => country.iso3 === "JPN")?.fill).toBeTruthy();
});

const isNotebookPage = (url: URL) => url.pathname === "/test-api/community/notebook";

test("notebook renders the empty state for a valid empty page", async ({ page }) => {
  const [response] = await Promise.all([
    page.waitForResponse(r => r.request().method() === "GET" && isNotebookPage(new URL(r.url()))),
    page.goto("/"),
  ]);
  expect(response.status()).toBe(200);
  expect(await response.finished()).toBeNull();
  const notebook = page.getByRole("region", { name: "Carnet commun" });
  await expect(notebook.getByText("Aucune activité pour ce filtre.")).toBeVisible();
  await expect(notebook.getByRole("alert")).toHaveCount(0);
});

test("notebook recovers from a 503 without masquerading as empty", async ({ page }) => {
  let fail = true;
  await page.route(isNotebookPage, route =>
    fail ? route.fulfill({ status: 503, json: { message: "Notebook fixture unavailable" } })
      : route.fulfill({ json: emptyNotebook }),
  );
  const [unavailable] = await Promise.all([
    page.waitForResponse(r => r.request().method() === "GET" && isNotebookPage(new URL(r.url()))),
    page.goto("/"),
  ]);
  expect(unavailable.status()).toBe(503);
  expect(await unavailable.finished()).toBeNull();
  const notebook = page.getByRole("region", { name: "Carnet commun" });
  await expect(notebook.getByRole("alert")).toContainText("Le carnet est indisponible.");
  await expect(notebook.getByText("Aucune activité pour ce filtre.")).toHaveCount(0);
  fail = false;
  const [recovered] = await Promise.all([
    page.waitForResponse(r => r.request().method() === "GET" && isNotebookPage(new URL(r.url()))),
    notebook.getByRole("button", { name: "Réessayer" }).click(),
  ]);
  expect(recovered.status()).toBe(200);
  expect(await recovered.finished()).toBeNull();
  await expect(notebook.getByText("Aucune activité pour ce filtre.")).toBeVisible();
  await expect(notebook.getByRole("alert")).toHaveCount(0);
});

test("notebook treats a malformed successful response as an error without crashing", async ({ page }) => {
  const errors: string[] = [];
  let malformed = true;
  page.on("pageerror", error => errors.push(error.message));
  await page.route(url => url.pathname === "/test-api/community/notebook", route =>
    route.fulfill({ json: malformed ? [] : emptyNotebook }),
  );
  const [response] = await Promise.all([
    page.waitForResponse(r => new URL(r.url()).pathname === "/test-api/community/notebook"),
    page.goto("/"),
  ]);

  expect(response.status()).toBe(200);
  const notebook = page.getByRole("region", { name: "Carnet commun" });
  await expect(notebook.getByRole("alert")).toContainText("Le carnet est indisponible.");
  await expect(notebook.getByText("Aucune activité pour ce filtre.")).toHaveCount(0);

  malformed = false;
  await notebook.getByRole("button", { name: "Réessayer" }).click();

  await expect(notebook.getByText("Aucune activité pour ce filtre.")).toBeVisible();
  await expect(notebook.getByRole("alert")).toHaveCount(0);
  expect(errors).toEqual([]);
});
