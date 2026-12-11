import { expect, type Page } from "@playwright/test";
import type { FeatureCollection } from "geojson";
import type { GeoJSONSource, Map as MapLibreMap } from "maplibre-gl";

type TestWindow = Window & { communityTestMap?: MapLibreMap };

// Keep the real MapLibre module and renderer; capture the instance so the
// tests can project geographic coordinates and inspect actual map sources.
export async function observeCommunityMap(page: Page) {
  await page.route(url =>
    ["localhost", "127.0.0.1"].includes(url.hostname) &&
    /\/(?:maplibre-gl\.js|maplibre-gl\.mjs)$/.test(url.pathname) &&
    !url.searchParams.has("tripdex-map-original"),
  async route => {
    const original = new URL(route.request().url());
    original.searchParams.set("tripdex-map-original", "1");
    const moduleUrl = JSON.stringify(original.pathname + original.search);
    await route.fulfill({
      contentType: "text/javascript",
      body: `
        export * from ${moduleUrl};
        import { Map } from ${moduleUrl};
        const addControl = Map.prototype.addControl;
        Map.prototype.addControl = function (...args) {
          window.communityTestMap = this;
          return addControl.apply(this, args);
        };
      `,
    });
  });
}

export async function openCommunityMap(page: Page) {
  const [catalogue] = await Promise.all([
    page.waitForResponse(response =>
      new URL(response.url()).pathname === "/test-api/countries" &&
      response.request().method() === "GET",
    ),
    page.goto("/"),
  ]);
  expect(catalogue.ok(), "Country catalogue must load before map interactions").toBe(true);
  expect(await catalogue.finished()).toBeNull();
  await expect(page.locator(".maplibregl-canvas")).toBeVisible({ timeout: 20_000 });
  await expect.poll(() => page.evaluate(() => {
    const map = (window as TestWindow).communityTestMap;
    return !!map?.getLayer("community-flows") && map.isSourceLoaded("countries");
  }), { timeout: 20_000 }).toBe(true);
}

export async function selectCountryByKeyboard(page: Page, name: string) {
  const search = page.getByRole("textbox", { name: "Rechercher un pays" });
  await search.click();
  await search.fill(name);
  await expect(page.getByRole("listbox").getByRole("option", { name, exact: true })).toBeVisible();
  await search.press("ArrowDown");
  await page.keyboard.press("Enter");
  await expect(page.getByRole("link", { name: `Explorer le pays : ${name}` })).toBeVisible();
}

export function readCommunityMap(page: Page) {
  return page.evaluate(async () => {
    const map = (window as TestWindow).communityTestMap;
    const countries = map?.getSource<GeoJSONSource>("countries");
    const flows = map?.getSource<GeoJSONSource>("community-flows");
    if (!map || !countries || !flows) return null;
    const world = await countries.getData() as FeatureCollection;
    const lines = await flows.getData() as FeatureCollection;
    return {
      countries: world.features.map(feature => ({
        iso3: feature.properties?.iso3,
        label: feature.properties?.label,
        fill: feature.properties?.mapFill,
      })),
      flows: lines.features,
      flowVisibility: map.getLayoutProperty("community-flows", "visibility"),
    };
  });
}

export async function countryPoint(page: Page, iso3: string) {
  const target = await page.evaluate(async iso3 => {
    const map = (window as TestWindow).communityTestMap;
    const source = map?.getSource<GeoJSONSource>("countries");
    if (!map || !source || map.isMoving()) return null;
    const world = await source.getData() as FeatureCollection;
    const label = world.features.find(feature => feature.properties?.iso3 === iso3)?.properties?.label;
    if (!label) return null;
    const point = map.project(label);
    const feature = map.queryRenderedFeatures(point, { layers: ["countries"] })
      .find(feature => feature.properties.iso3 === iso3);
    return feature ? { x: point.x, y: point.y } : null;
  }, iso3);
  return target;
}
