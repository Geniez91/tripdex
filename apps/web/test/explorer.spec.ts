import { expect, type Page } from "@playwright/test";
import { emptyProgression, test } from "./browser-api-fixtures";
import { communityCountries } from "./community-fixtures";
import { countryPoint, observeCommunityMap, openCommunityMap, selectCountryByKeyboard } from "./community-map-browser";

async function checkJapanPreview(page: Page) {
  await selectCountryByKeyboard(page, "Japan");
  await expect.poll(() => countryPoint(page, "JPN")).not.toBeNull();
  const point = await countryPoint(page, "JPN");
  if (!point) throw new Error("Japan not rendered after country selection");
  const canvas = page.locator(".maplibregl-canvas");
  await canvas.hover({ position: point });
  await expect(page.getByLabel("Aperçu : Japan")).toContainText("14 voyageurs");
  await canvas.click({ position: point });
  const countryLink = page.getByRole("link", { name: "Explorer le pays : Japan" });
  await expect(countryLink).toHaveAttribute("href", "/countries/japan");
  await expect(countryLink.locator("img")).toHaveAttribute("src", /country-flags\/jp.svg$/);
}

for (const width of [1440, 1024, 390]) {
  test(`anonymous Explorer stays public and supports keyboard selection at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 1000 });
    await observeCommunityMap(page);
    const hydrationWarnings: string[] = [];
    page.on("console", message => {
      if (["warning", "error"].includes(message.type()) && /hydration.*mismatch/i.test(message.text())) {
        hydrationWarnings.push(message.text().split("\n")[0]);
      }
    });
    const privateRequests: string[] = [];
    await page.route(url => url.pathname === "/test-api/me" || url.pathname.startsWith("/test-api/me/"), route => {
      privateRequests.push(new URL(route.request().url()).pathname);
      return route.fulfill({ status: 401, json: { message: "Unauthorized" } });
    });
    await openCommunityMap(page);
    await expect(page.locator(".map-footer").getByRole("button", { name: "Logger un voyage" })).toBeVisible();
    expect(hydrationWarnings).toEqual([]);
    await expect(page.getByRole("heading", { name: "Chaque pays cache une histoire." })).toBeVisible();
    const canvas = page.locator(".maplibregl-canvas");
    await expect(canvas).toBeVisible();
    expect(await page.locator(".tripdex-app").evaluate(element => getComputedStyle(element).backgroundImage)).not.toBe("none");
    await expect(page.locator(".map-heading-count")).toHaveCount(0);
    await expect(page.locator(".navigation-link.is-active")).toHaveText("Explorer");
    await checkJapanPreview(page);
    expect(privateRequests).toEqual([]);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    expect((await canvas.boundingBox())?.width).toBeGreaterThan(width * 0.85);
    const navigation = await page.locator(".app-navigation").boundingBox();
    if (width === 390) {
      expect(navigation).not.toBeNull();
      if (navigation) expect(navigation.y + navigation.height).toBeCloseTo(1000, 0);
    }
    await page.screenshot({ path: test.info().outputPath(`explorer-${width}.png`) });
    await page.emulateMedia({ reducedMotion: "reduce" });
    await selectCountryByKeyboard(page, "France");
    const cameraAnimating = await page.evaluate(() => {
      const map = (window as Window & { communityTestMap?: { isMoving(): boolean } }).communityTestMap;
      return map?.isMoving();
    });
    expect.soft(cameraAnimating, "No map animation when reduced motion is requested").toBe(false);
    await page.getByRole("link", { name: "Journal", exact: true }).click();
    await expect(page).toHaveURL(/\/login\?redirect=/);
  });
}

test("signed-in Explorer preserves visited data while Ma carte owns the personal counter", async ({ page }) => {
  await page.setViewportSize({ width: 1024, height: 1000 });
  await observeCommunityMap(page);
  await page.addInitScript(() =>
    localStorage.setItem(
      "sb-passport-auth-token",
      JSON.stringify({
        access_token: "test-token", refresh_token: "test-refresh",
        expires_at: Math.floor(Date.now() / 1000) + 3600, token_type: "bearer",
        user: { id: "explorer-test", aud: "authenticated", email: "explorer@example.test" },
      }),
    ),
  );
  await page.route("https://passport.supabase.co/**", route =>
    route.fulfill({ json: { id: "explorer-test", email: "explorer@example.test" } }),
  );
  await page.route("**/test-api/me", route =>
    route.fulfill({ json: { id: "explorer-test", username: "explorer_test", email: "explorer@example.test" } }),
  );
  await page.route("**/test-api/me/residence", route => route.fulfill({ json: { residenceCountry: null } }));
  await page.route("**/test-api/me/visited-countries", route =>
    route.fulfill({ json: communityCountries.filter(country => country.iso3 === "JPN") }),
  );
  await page.route("**/test-api/me/progression", route =>
    route.fulfill({ json: {
      ...emptyProgression,
      summary: { ...emptyProgression.summary, visitedCountries: 1, exploredContinents: 1, worldCompletionPercentage: 100 / communityCountries.length },
    } }),
  );
  await openCommunityMap(page);
  await checkJapanPreview(page);
  await expect(page.locator(".map-heading-count")).toHaveCount(0);
  await expect(page.getByRole("link", { name: "Ma carte", exact: true })).toHaveAttribute("href", "/map");
  await page.getByRole("link", { name: "Ma carte", exact: true }).click();
  await expect(page).toHaveURL(/\/map$/);
  await expect(page.locator(".map-heading-count")).toHaveText("1 pays");
  // The personal map still renders SVG; only the public Explorer switched.
  await expect(page.locator('.personal-map path.map-country[data-iso3="JPN"]')).toHaveClass(/visited/);
  await expect(page.locator(".navigation-link.is-active")).toHaveText("Ma carte");
});
