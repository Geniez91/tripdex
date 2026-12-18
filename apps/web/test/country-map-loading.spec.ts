import { expect, test } from "@playwright/test";

test("Country content stays visible while the deferred map module loads", async ({ page }) => {
  let releaseModule!: () => void;
  let requested = false;
  const held = new Promise<void>(resolve => { releaseModule = resolve; });

  // The local Nuxt dev server serves the deferred Vue module by source path.
  await page.route(/\/MapLibreGeographicMap\.vue(?:\?t=\d+)?$/, async route => {
    requested = true;
    await held;
    await route.continue();
  });

  try {
    await page.goto("/countries/united-states", { waitUntil: "domcontentloaded" });
    await expect(page.getByRole("heading", { level: 1, name: /United States/ })).toBeVisible();
    await expect.poll(() => requested)
      .toBe(true);
    await expect(page.getByText("La carte prend forme…")).toBeVisible();
    await expect(page.getByRole("heading", { name: "Explorer les villes" })).toBeVisible();
    await expect(page.locator(".maplibregl-canvas")).toHaveCount(0);
  } finally {
    releaseModule();
  }

  await expect(page.locator(".maplibregl-canvas")).toBeVisible();
  await expect(page.getByText("La carte prend forme…")).toHaveCount(0);
});
