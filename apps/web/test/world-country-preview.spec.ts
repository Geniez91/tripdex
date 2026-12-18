import { expect, test } from "@playwright/test";

test("World selection links immediately to the current Country without discovery", async ({ page }) => {
  let discoveryRequests = 0;
  await page.route("**/places/discover**", route => {
    discoveryRequests++;
    return route.abort();
  });
  await page.goto("/", { waitUntil: "networkidle" });

  const input = page.getByRole("textbox", { name: /Rechercher un pays/ });
  async function select(name: string) {
    await input.click();
    await input.press("ControlOrMeta+A");
    await input.pressSequentially(name);
    await page.locator(".v-overlay--active .v-list-item").filter({ hasText: name }).first().click();
  }

  await select("United States");
  const usa = page.getByRole("link", { name: "Explorer le pays : United States" });
  await expect(usa).toBeVisible();
  await expect(usa).toHaveAttribute("href", "/countries/united-states");

  await select("Japan");
  await expect(usa).toHaveCount(0);
  const japan = page.getByRole("link", { name: "Explorer le pays : Japan" });
  await expect(japan).toHaveAttribute("href", "/countries/japan");
  await japan.focus();
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/\/countries\/japan$/);
  await expect(page.getByRole("heading", { level: 1, name: /Japan/ })).toBeVisible();
  expect(discoveryRequests).toBe(0);
});

test("Ma carte preserves the private return destination", async ({ page }) => {
  await page.goto("/map?view=atlas#world", { waitUntil: "domcontentloaded" });
  await expect(page).toHaveURL(/\/login\?/);
  expect(new URL(page.url()).searchParams.get("redirect")).toBe("/map?view=atlas#world");
});
