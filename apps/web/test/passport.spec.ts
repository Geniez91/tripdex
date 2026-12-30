import { expect, type Locator, type Page } from "@playwright/test";
import { test } from "./browser-api-fixtures";
import { communityCountries as countries } from "./community-fixtures";
import type { ITripProject } from "../app/types/interfaces/trip-projects";
import type { IPersonalCollectionDetail } from "../app/types/interfaces/personal-collections";
import type { ITripProjectActivity } from "../app/types/interfaces/trip-project-activities";

// Isolated browser fixtures, never persisted in TripDex or sent to a live API.
const profile = {
  id: "passport-test",
  username: "validation_passport",
  email: "passport@example.test",
};
async function openProfile(page: Page) {
  await page.getByRole("button", { name: "Mon compte et mes raccourcis" }).click();
  await page.locator(".account-menu").getByRole("link", { name: "Mon profil", exact: true }).click();
}
async function expectPrimaryNavigation(nav: Locator) {
  const destinations = [
    ["Explorer", "/"],
    ["Journal", "/journal"],
    ["Ma carte", "/map"],
    ["Planificateur", "/planner"],
    ["Logger un voyage", "/?log=trip"],
  ] as const;
  const links = nav.getByRole("link");
  await expect(links).toHaveCount(destinations.length);
  for (const [index, [label, href]] of destinations.entries()) {
    const link = links.nth(index);
    await expect(link).toHaveAccessibleName(label);
    await expect(link).toHaveAttribute("href", href);
  }
}
async function setup(page: Page, sessionDurationSeconds = 3600) {
  await page.addInitScript((duration) => {
    localStorage.setItem(
      "sb-passport-auth-token",
      JSON.stringify({
        access_token: "test-token",
        refresh_token: "test-refresh",
        expires_at: Math.floor(Date.now() / 1000) + duration,
        token_type: "bearer",
        user: {
          id: "passport-test",
          aud: "authenticated",
          email: "passport@example.test",
        },
      }),
    );
  }, sessionDurationSeconds);
  await page.route("https://passport.supabase.co/**", (route) =>
    route.fulfill({ json: { id: profile.id, email: profile.email } }),
  );
  await page.route("**/me", (route) => route.fulfill({ json: profile }));
  await page.route("**/countries", (route) =>
    route.fulfill({ json: countries }),
  );
  await page.route("**/me/residence", (route) =>
    route.fulfill({ json: { residenceCountry: null } }),
  );
}

for (const width of [1440, 390]) {
  test(`Dex manages a private personal collection at ${width}px`, async ({ page }, info) => {
    await page.setViewportSize({ width, height: 900 });
    await setup(page);
    const collectionHydrationWarnings: string[] = [];
    page.on("console", message => {
      const text = message.text();
      if (text.includes("Hydration") && text.includes("TripdexPersonalCollections")) {
        collectionHydrationWarnings.push(text);
      }
    });
    await page.route(url => url.pathname === "/test-api/me/dex", route =>
      route.fulfill({ json: { collections: [] } }));
    const path = "/test-api/me/dex/personal-collections";
    const place = { placeId: "park", name: "Parc de Dublin", country: "Irlande", countryIso2: "IE", city: null, visited: false };
    let collection: IPersonalCollectionDetail | null = null;
    await page.route(url => url.pathname === path || url.pathname.startsWith(path + "/"), async route => {
      const { pathname } = new URL(route.request().url());
      const method = route.request().method();
      if (pathname === path && method === "GET") {
        return route.fulfill({ json: { collections: collection ? [collection] : [], nextOffset: null } });
      }
      if (pathname === path && method === "POST") {
        const { name } = route.request().postDataJSON();
        collection = { id: "personal", name, visitedCount: 0, totalCount: 0, completed: false, members: [] };
        return route.fulfill({ status: 201, json: collection });
      }
      if (pathname === path + "/places" && method === "GET") {
        return route.fulfill({ json: { places: [place] } });
      }
      if (pathname === path + "/personal" && collection) {
        if (method === "GET") return route.fulfill({ json: collection });
        if (method === "PATCH") {
          collection.name = route.request().postDataJSON().name;
          return route.fulfill({ json: collection });
        }
        if (method === "DELETE") {
          collection = null;
          return route.fulfill({ status: 204 });
        }
      }
      if (pathname === path + "/personal/places/park" && collection && ["PUT", "DELETE"].includes(method)) {
        collection.members = method === "PUT" ? [place] : [];
        collection.totalCount = collection.members.length;
        return route.fulfill({ status: 204 });
      }
      return route.fallback();
    });

    await page.goto("/map/dex");
    const collections = page.getByRole("region", { name: "Mes collections" });
    await expect(collections.getByText("Vous n’avez pas encore de collection personnelle.")).toBeVisible();
    expect(collectionHydrationWarnings).toEqual([]);
    await page.screenshot({ path: info.outputPath("personal-collections-empty.png"), fullPage: true });

    await collections.getByRole("button", { name: "Nouvelle collection" }).click();
    await page.getByLabel("Nom de la collection").fill("Parcs à découvrir");
    await page.getByRole("button", { name: "Enregistrer" }).click();
    await expect(collections.getByRole("heading", { name: "Parcs à découvrir" })).toBeVisible();
    await collections.getByLabel("Nom du lieu").fill("Dublin");
    await collections.getByRole("button", { name: "Rechercher" }).click();
    await collections.getByRole("button", { name: "Ajouter Parc de Dublin" }).click();
    await expect(collections.getByRole("list", { name: "Lieux de la collection" }).getByText("Non visité")).toBeVisible();
    await expect(collections.getByRole("button", { name: /Parcs à découvrir.*0 \/ 1/ })).toBeVisible();
    await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
    await page.screenshot({ path: info.outputPath("personal-collections-filled.png"), fullPage: true });

    await collections.getByRole("button", { name: "Renommer" }).click();
    await page.getByLabel("Nom de la collection").fill("Parcs irlandais");
    await page.getByRole("button", { name: "Enregistrer" }).click();
    await expect(collections.getByRole("heading", { name: "Parcs irlandais" })).toBeVisible();
    await collections.getByRole("button", { name: "Retirer Parc de Dublin" }).click();
    await expect(collections.getByText("Aucun lieu dans cette collection.")).toBeVisible();
    await collections.getByRole("button", { name: "Supprimer la collection" }).click();
    const confirmation = page.getByRole("dialog").getByRole("button", { name: "Supprimer", exact: true });
    await expect(confirmation).toBeVisible();
    await page.screenshot({ path: info.outputPath("personal-collections-delete.png"), animations: "disabled" });
    await confirmation.click();
    await expect(collections.getByText("Vous n’avez pas encore de collection personnelle.")).toBeVisible();
  });

  test(`trip visibility can be previewed, saved and reloaded at ${width}px`, async ({ page }, info) => {
    await page.setViewportSize({ width, height: 900 });
    await setup(page, 3 * 24 * 60 * 60);
    const trip = {
      id: "visibility-trip",
      title: "Carnet du Japon",
      startDate: "2020-04-01",
      endDate: null,
      visibility: "private",
      countries: [],
      cities: [],
      places: [],
      containsRevisit: false,
      coverUrl: null,
    };
    const tripPath = "/test-api/me/trips/" + trip.id;
    let profileVisibility = "PUBLIC";
    let rejectSave = true;
    let attempts = 0;
    await page.route("**" + tripPath, (route) => route.fulfill({ json: trip }));
    await page.route("**/test-api/me/profile-visibility", (route) =>
      route.fulfill({ json: { profileVisibility } }),
    );
    await page.route("**" + tripPath + "/visibility", async (route) => {
      attempts++;
      expect(route.request().method()).toBe("PATCH");
      expect(route.request().postDataJSON()).toEqual({ visibility: "public" });
      if (rejectSave) return route.fulfill({ status: 500, json: {} });
      trip.visibility = "public";
      await route.fulfill({ json: { visibility: trip.visibility } });
    });
    const reloadVisibility = async () => {
      const [tripResponse, profileResponse] = await Promise.all([
        page.waitForResponse(r => r.request().method() === "GET" && new URL(r.url()).pathname === tripPath),
        page.waitForResponse(r => r.request().method() === "GET" && new URL(r.url()).pathname === "/test-api/me/profile-visibility"),
        page.reload(),
      ]);
      for (const response of [tripResponse, profileResponse]) {
        expect(response.status()).toBe(200);
        expect(await response.finished()).toBeNull();
      }
    };

    await page.goto("/trips/" + trip.id);
    const settings = page.getByRole("region", { name: "Visibilité du voyage" });
    const choice = settings.getByLabel("Visibilité enregistrée");
    const save = settings.getByRole("button", { name: "Enregistrer la visibilité" });
    await expect(settings).toContainText("Audience actuelle : Vous uniquement");
    await expect(save).toBeDisabled();
    await choice.press("End");
    await expect(choice).toHaveValue("public");
    await expect(settings).toContainText("Audience après enregistrement : Tout le monde");
    await settings.screenshot({ path: info.outputPath("visibility-preview.png") });
    await choice.press("Tab");
    await expect(save).toBeFocused();
    await save.press("Enter");
    await expect(settings.getByRole("alert")).toContainText("Modification de la visibilité non confirmée");
    await expect(settings.getByText("Visibilité enregistrée.", { exact: true })).toHaveCount(0);

    rejectSave = false;
    profileVisibility = "FRIENDS";
    await save.press("Enter");
    const changed = settings.getByText("L’audience a changé.", { exact: false });
    await expect(changed).toBeVisible();
    await expect(settings).toContainText("Audience après enregistrement : Amis acceptés");
    expect(attempts).toBe(1);
    await save.press("Enter");
    await expect(settings.getByRole("status")).toHaveText("Visibilité enregistrée.");
    await expect(settings).toContainText("Audience actuelle : Amis acceptés");
    profileVisibility = "PUBLIC";
    await reloadVisibility();
    await expect(choice).toHaveValue("public");
    await expect(settings).toContainText("Audience actuelle : Tout le monde");

    const utcDeparture = new Date();
    utcDeparture.setUTCHours(0, 0, 0, 0);
    utcDeparture.setUTCDate(utcDeparture.getUTCDate() + 2);
    trip.startDate = utcDeparture.toISOString().slice(0, 10);
    await reloadVisibility();
    await expect(choice).toHaveValue("public");
    await expect(settings).toContainText("Audience actuelle : Vous uniquement");
    await expect(settings).toContainText("premier jour civil UTC");
    await settings.screenshot({ path: info.outputPath("visibility-future.png") });
    await choice.press("ArrowUp");
    await expect(choice).toHaveValue("friends");
    await expect(settings).toContainText("Audience après enregistrement : Vous uniquement");

    await page.clock.setFixedTime(utcDeparture);
    await save.press("Enter");
    await expect(changed).toBeVisible();
    await expect(settings).toContainText("Audience après enregistrement : Amis acceptés");
    expect(attempts).toBe(2);
  });
}

for (const width of [1440, 390]) {
  test(`planner manages a private project at ${width}px`, async ({ page }, info) => {
    await page.setViewportSize({ width, height: 900 });
    await setup(page);
    const destinations = ["JPN", "FRA"].map((iso3) => {
      const country = countries.find((entry) => entry.iso3 === iso3);
      if (!country) throw new Error(`Missing fixture for ${iso3}`);
      return country;
    });
    const collection = "**/test-api/me/trip-projects";
    let project: ITripProject | null = null;
    let failSave = false;
    await page.route(collection, async (route) => {
      if (route.request().method() === "GET") return route.fulfill({ json: project ? [project] : [] });
      expect(route.request().method()).toBe("POST");
      const input = route.request().postDataJSON();
      expect(input).toMatchObject({
        title: "Deux idées de voyage", countryIds: [], plannedStartDate: null, plannedEndDate: null,
      });
      project = { ...input, id: "project-a", createdAt: "2026-01-01T00:00:00Z", updatedAt: "2026-01-01T00:00:00Z" };
      return route.fulfill({ status: 201, json: project });
    });
    await page.route(collection + "/project-a", async (route) => {
      if (!project) return route.fulfill({ status: 404, json: {} });
      switch (route.request().method()) {
        case "GET": return route.fulfill({ json: project });
        case "PATCH":
          if (failSave) return route.fulfill({ status: 500, json: {} });
          expect(route.request().postDataJSON()).toMatchObject({
            countryIds: destinations.map((country) => country.id),
            destinationLabel: "Premières pistes",
            plannedStartDate: "2025-03-08",
            plannedEndDate: "2025-03-10",
          });
          project = { ...project, ...route.request().postDataJSON() };
          return route.fulfill({ json: project });
        case "DELETE":
          project = null;
          return route.fulfill({ status: 204 });
        default: throw new Error("Unexpected project request");
      }
    });

    const activities: ITripProjectActivity[] = [];
    await page.route(collection + "/project-a/activities", async (route) => {
      if (route.request().method() === "GET") return route.fulfill({ json: activities });
      expect(route.request().method()).toBe("POST");
      const input = route.request().postDataJSON();
      expect(input).toMatchObject({ title: "Balade", day: 1, startTime: null, endTime: null });
      activities.push({ ...input, id: "activity-a" });
      return route.fulfill({ status: 201, json: activities });
    });
    await page.route(collection + "/project-a/activities/activity-a", async (route) => {
      expect(route.request().method()).toBe("PATCH");
      const input = route.request().postDataJSON();
      expect(input).toMatchObject({ day: 2, startTime: null, endTime: null });
      activities[0] = { ...input, id: "activity-a" };
      return route.fulfill({ json: activities });
    });

    await page.goto("/planner");
    const planner = page.getByRole("navigation", { name: "Navigation principale" })
      .getByRole("link", { name: "Planificateur" });
    await expect(planner).toHaveAttribute("aria-current", "page");
    await expect(page.getByText("Vous n’avez encore aucun projet de voyage.")).toBeVisible({ timeout: 15_000 });
    await page.getByRole("link", { name: "Nouveau projet" }).press("Enter");
    const title = page.getByRole("textbox", { name: "Titre du projet" });
    const save = page.getByRole("button", { name: "Enregistrer le projet" });
    await title.fill("Deux idées de voyage");
    await save.press("Enter");
    await expect(page).toHaveURL(/\/planner\/project-a$/);
    await expect(page.getByText(/Projet sans dates/)).toBeVisible();
    await page.getByRole("button", { name: "Activité", exact: true }).click();
    await page.getByRole("dialog").getByRole("textbox", { name: "Titre", exact: true }).fill("Balade");
    await page.getByRole("dialog").getByRole("button", { name: "Enregistrer", exact: true }).click();
    await expect(page.getByText("Balade", { exact: true })).toBeVisible();
    await page.getByRole("button", { name: "Semaine", exact: true }).click();
    await expect(page.getByRole("region", { name: "Jour 7", exact: true })).toBeVisible();
    const firstDay = page.getByRole("region", { name: "Jour 1", exact: true });
    const secondDay = page.getByRole("region", { name: "Jour 2", exact: true });
    const transfer = await page.evaluateHandle(() => new DataTransfer());
    await firstDay.locator('[draggable="true"]').dispatchEvent("dragstart", { dataTransfer: transfer });
    await secondDay.getByRole("button", { name: "Ajouter au jour 2 sans horaire" })
      .dispatchEvent("drop", { dataTransfer: transfer });
    await expect(secondDay.getByText("Balade", { exact: true })).toBeVisible();
    await page.screenshot({ path: info.outputPath("planner-week.png") });
    await page.getByRole("link", { name: "Paramètres du projet" }).click();
    await expect(title).toHaveValue("Deux idées de voyage");

    const selector = page.getByRole("textbox", { name: "Pays envisagés" });
    for (const country of destinations) {
      await selector.fill(country.name);
      const option = page.getByRole("option", { name: country.name, exact: true });
      await expect(option).toBeVisible();
      await selector.press("ArrowDown");
      await expect(option).toBeFocused();
      await page.keyboard.press("Enter");
      await page.keyboard.press("Escape");
      await expect(option).toBeHidden();
      await expect(page.getByText(country.name, { exact: true })).toBeVisible();
    }
    const label = page.getByRole("textbox", { name: "Libellé libre de destination" });
    await label.fill("Premières pistes");
    await page.getByLabel("Début prévu").fill("2025-03-08");
    await page.getByLabel("Fin prévue").fill("2025-03-10");
    failSave = true;
    await save.press("Enter");
    await expect(page.getByRole("alert").filter({ hasText: "Impossible d’enregistrer le projet." })).toBeVisible();
    await expect(label).toHaveValue("Premières pistes");
    failSave = false;
    await save.press("Enter");
    await expect(page.getByRole("status").filter({ hasText: "Projet enregistré." })).toBeVisible();
    await page.reload();
    await expect(label).toHaveValue("Premières pistes");
    for (const country of destinations) await expect(page.getByText(country.name, { exact: true })).toBeVisible();
    await page.screenshot({ path: info.outputPath("planner-detail.png"), fullPage: true });

    const back = page.getByRole("link", { name: "Mes projets", exact: true });
    await back.click();
    const card = page.getByRole("link", { name: /Deux idées de voyage/ });
    await expect(card).toBeVisible();
    await page.screenshot({ path: info.outputPath("planner-list.png"), fullPage: true });
    await card.click();
    await page.getByRole("link", { name: "Paramètres du projet" }).click();
    const remove = page.getByRole("button", { name: "Supprimer le projet" });
    await remove.click();
    const dialog = page.getByRole("dialog", { name: "Supprimer ce projet ?" });
    await dialog.getByRole("button", { name: "Annuler" }).press("Enter");
    await expect(dialog).toBeHidden();
    await remove.click();
    await dialog.getByRole("button", { name: "Confirmer la suppression" }).press("Enter");
    await expect(page).toHaveURL(/\/planner$/);
    await expect(page.getByText("Vous n’avez encore aucun projet de voyage.")).toBeVisible();
  });
}

for (const count of [0, 1, 7]) {
  for (const width of [1440, 768, 390]) {
    test(`passport ${count} badges at ${width}px`, async ({ page }) => {
      await page.setViewportSize({ width, height: 1000 });
      await setup(page);
      await page.route("**/me/visited-countries", (route) => {
        expect(route.request().headers().authorization).toBe(
          "Bearer test-token",
        );
        return route.fulfill({ json: countries.slice(0, count) });
      });
      await page.goto("/map/passport");
      await page.addStyleTag({
        content:
          "nuxt-devtools-frame, #nuxt-devtools-container { display: none !important; }",
      });
      await expect(page.getByRole("region", { name: "Passeport TripDex" })).toBeVisible({
        timeout: 20_000,
      });
      await expect(page.locator(".badge-earned")).toHaveCount(count);
      await expect(page.locator(".empty-stamp")).toHaveCount(4 - (count % 4));
      await expect(
        page.getByText(`@${profile.username}`, { exact: true }),
      ).toBeVisible();
      await expect(page.locator(".stamp-year")).toHaveCount(0);
      if (!count)
        await expect(
          page.getByRole("link", { name: "Ajouter au journal" }),
        ).toHaveAttribute("href", "/");
      for (const flag of await page.locator(".badge-earned img").all()) {
        await expect(flag).toHaveAttribute(
          "src",
          /\/country-flags\/[a-z]{2}\.svg$/,
        );
        await expect.poll(() =>
          flag.evaluate(
            (img: HTMLImageElement) => img.complete && img.naturalWidth > 0,
          ),
        ).toBe(true);
      }
      expect(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth,
        ),
      ).toBe(true);
      const identity = await page.locator(".identity-leaf").boundingBox();
      const collection = await page.locator(".collection-leaf").boundingBox();
      if (width === 1440)
        expect(collection!.x).toBeGreaterThan(
          identity!.x + identity!.width - 2,
        );
      else expect(collection!.y).toBeGreaterThan(identity!.y);
      const book = await page.locator(".passport-book").boundingBox();
      expect(identity!.x).toBeGreaterThan(book!.x);
      expect(collection!.x + collection!.width).toBeLessThan(
        book!.x + book!.width,
      );
      expect(identity!.y).toBeGreaterThan(book!.y);
      if (count) {
        await expect(page.locator(".country-count strong")).toHaveText(
          String(count),
        );
        await expect(page.locator(".identity-email")).toHaveText(profile.email);
      }
      if (width === 1440) {
        const slots = await page.locator(".badge-slot").all();
        const firstRow = await Promise.all(
          slots.slice(0, 4).map((slot) => slot.boundingBox()),
        );
        expect(
          Math.max(...firstRow.map((box) => box!.y)) -
            Math.min(...firstRow.map((box) => box!.y)),
        ).toBeLessThan(2);
      }
      if (count === 1 && width === 1440) {
        const stamp = page.locator(".badge-earned .travel-stamp");
        await stamp.hover();
        await expect
          .poll(() =>
            stamp.evaluate((element) => getComputedStyle(element).transform),
          )
          .toContain("1.02");
        await page.emulateMedia({ reducedMotion: "reduce" });
        await expect
          .poll(() =>
            stamp.evaluate((element) => getComputedStyle(element).transform),
          )
          .toBe("none");
        expect(
          await stamp
            .locator(".stamp-ring")
            .evaluate(
              (element) => getComputedStyle(element, "::after").display,
            ),
        ).toBe("none");
        await page.mouse.move(0, 0);
        await page.emulateMedia({ reducedMotion: "no-preference" });
      }
      await page.screenshot({
        path: test.info().outputPath(`passport-${count}-${width}.png`),
        fullPage: true,
      });
    });
  }
}
test("loading and API failure never masquerade as an empty passport; retry recovers", async ({
  page,
}) => {
  await setup(page);
  let release: () => void;
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  let fail = true;
  await page.route("**/me/visited-countries", async (route) => {
    await gate;
    await route.fulfill(
      fail ? { status: 503, json: {} } : { json: countries.slice(0, 1) },
    );
  });
  await page.goto("/map/passport");
  await expect(page.getByText("Ouverture de ton passeport…")).toBeVisible();
  await expect(page.locator(".empty-stamp")).toHaveCount(0);
  release!();
  const passportError = page.getByRole("alert").filter({
    hasText: "Impossible de charger tes tampons.",
  });
  await expect(passportError).toBeVisible();
  await expect(page.locator(".passport-empty")).toHaveCount(0);
  fail = false;
  await passportError
    .getByRole("button", { name: "Réessayer", exact: true })
    .click();
  await expect(page.locator(".badge-earned")).toHaveCount(1);
});

test("shared stamp remains coherent in journal and trip detail; revisits stay separate", async ({
  page,
}) => {
  await setup(page);
  const trip = {
    id: "passport-trip",
    title: "Souvenir de validation",
    startDate: "2026-04-01",
    endDate: null,
    countries: [{ country: countries[0], position: 0, isRevisit: false }],
    cities: [],
    rating: null,
    review: null,
    coverUrl: null,
    containsRevisit: false,
  };
  await page.route("**/me/trips", (route) =>
    route.fulfill({
      json: [
        trip,
        {
          ...trip,
          id: "revisit-trip",
          countries: [{ ...trip.countries[0], isRevisit: true }],
          containsRevisit: true,
        },
      ],
    }),
  );
  await page.route("**/test-api/me/trips/passport-trip", (route) =>
    route.fulfill({ json: trip }),
  );
  for (const width of [1440, 390]) {
    await page.setViewportSize({ width, height: 1000 });
    await page.goto("/journal");
    await expect(page.locator(".journal-dates").first()).toContainText(
      "1 avril 2026",
    );
    await expect(page.locator(".travel-stamp")).toHaveCount(1);
    await expect(page.locator(".revisit-stamp")).toHaveCount(1);
    await expect(page.locator(".travel-stamp")).toContainText("2026");
    await page.screenshot({
      path: test.info().outputPath(`passport-journal-${width}.png`),
      fullPage: true,
    });
    await page.goto("/trips/passport-trip");
    await expect(page.locator(".trip-hero")).toContainText("1 avril 2026");
    await expect(page.locator(".trip-hero .travel-stamp")).toBeVisible();
    await expect(page.locator(".trip-hero .travel-stamp")).toContainText(
      "TRIPDEX",
    );
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    ).toBe(true);
    await page.screenshot({
      path: test.info().outputPath(`passport-detail-${width}.png`),
      fullPage: true,
    });
  }
});

for (const width of [1440, 390]) {
  test(`Ma carte unifies Atlas, Dex and Succès at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await setup(page);
    const usa = countries.find((country: { iso3: string }) => country.iso3 === "USA");
    await page.route("**/test-api/me/visited-countries", route => route.fulfill({ json: [usa] }));
    await page.route("**/test-api/me/progression", route => route.fulfill({ json: {
      summary: { visitedCountries: 1, totalCountries: 249, worldCompletionPercentage: 0.4,
        exploredContinents: 1, revisitedCountries: 0, totalRevisits: 0, totalTravelDays: 5 },
      continents: [], revisits: [], timeline: { countries: [], travelDays: [], yearlyVisits: [] },
    } }));
    const requests: string[] = [];
    await page.route(url => url.pathname === "/test-api/me/dex"
      || url.pathname === "/test-api/me/dex/photos", route => {
      const pathname = new URL(route.request().url()).pathname;
      requests.push(pathname);
      const collection = (slug: string, name: string, park: string, visited: boolean) => ({
        slug, name, inclusionRule: "Parcs ouverts au public.", totalCount: 1,
        visitedCount: Number(visited), completed: visited,
        members: [{ placeId: slug + "-park", name: park, country: "United States", countryIso2: "US", city: "Orlando", visited }],
      });
      return route.fulfill({ json: pathname.endsWith("/photos") ? {} : { collections: [
        collection("universal-theme-parks", "Universal Theme Parks", "Universal Studios Florida", true),
        collection("disney-parks", "Disney Parks", "Magic Kingdom", false),
      ] } });
    });
    await page.route("**/test-api/me/achievements", route => {
      requests.push("achievements");
      return route.fulfill({ json: { achievements: [{
        code: "FIRST_TRIP", name: "Premier voyage", description: "Un voyage dans ton journal.",
        category: "JOURNAL", unlocked: true, current: 1, target: 1, community: { percentage: 50, rarity: "COMMON" },
      }] } });
    });

    await page.goto("/profile/map?view=atlas#personal-map-title");
    await expect(page).toHaveURL(/\/map\?view=atlas#personal-map-title$/);
    await page.reload();
    const subnav = page.getByRole("navigation", { name: "Ma carte", exact: true });
    const primary = page.getByRole("navigation", { name: "Navigation principale" });
    await expect(subnav.locator("a [aria-hidden=true]")).toHaveCount(4);
    await expect(page.getByRole("heading", { name: "Ma carte", exact: true })).toBeVisible();
    await expect(subnav.getByRole("link", { name: "Atlas" })).toHaveAttribute("aria-current", "page");
    await expect(primary.getByRole("link", { name: "Ma carte" })).toHaveAttribute("aria-current", "page");
    await expect(primary.getByRole("link", { name: "Dex" })).toHaveCount(0);
    await expect(primary.getByRole("link", { name: "Profil" })).toHaveCount(0);
    await expect(primary.getByRole("link", { name: "Logger un voyage" })).toBeVisible();
    expect(requests).toEqual([]);
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.screenshot({ path: test.info().outputPath("atlas.png") });

    await expect(page.locator(".passport-book")).toHaveCount(0);
    await expect(page.getByText("1 tampon collecté")).toHaveCount(0);
    const passport = subnav.getByRole("link", { name: "Passeport" });
    await passport.click();
    await expect(passport).toHaveAttribute("aria-current", "page");
    await expect(primary.getByRole("link", { name: "Ma carte" })).toHaveAttribute("aria-current", "page");
    await expect(subnav.getByRole("link", { name: "Atlas" })).not.toHaveAttribute("aria-current", "page");
    await expect(page.locator(".badge-earned")).toHaveCount(1);
    await page.screenshot({ path: test.info().outputPath("passport.png") });

    const dex = subnav.getByRole("link", { name: "Dex" });
    await dex.focus();
    await page.keyboard.press("Enter");
    await expect(dex).toHaveAttribute("aria-current", "page");
    await expect(page.getByRole("heading", { name: "Universal Studios Florida" })).toBeVisible();
    const officialCollections = page.getByRole("region", { name: "Collections", exact: true });
    const personalCollections = page.getByRole("region", { name: "Mes collections", exact: true });
    await expect(personalCollections.getByText("Vous n’avez pas encore de collection personnelle.")).toBeVisible();
    await officialCollections.getByRole("button", { name: /Disney Parks/ }).click();
    await expect(page.getByRole("heading", { name: "Magic Kingdom" })).toBeVisible();
    await page.screenshot({ path: test.info().outputPath("dex.png") });

    await subnav.getByRole("link", { name: "Succès" }).click();
    await expect(page).toHaveURL(/\/map\/achievements$/);
    await expect(subnav.getByRole("link", { name: "Succès" })).toHaveAttribute("aria-current", "page");
    await expect(page.getByText("Premier voyage", { exact: true })).toBeVisible();
    await page.screenshot({ path: test.info().outputPath("achievements.png") });
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
    await page.goBack();
    await expect(page).toHaveURL(/\/map\/dex$/);
    await page.goBack();
    await expect(page).toHaveURL(/\/map\/passport$/);
    await page.goBack();
    await expect(page).toHaveURL(/\/map\?view=atlas#personal-map-title$/);
    await subnav.getByRole("link", { name: "Passeport" }).click();
    await expect(page).toHaveURL(/\/map\/passport$/);
    await expect(passport).toHaveAttribute("aria-current", "page");
    await expect(primary.getByRole("link", { name: "Ma carte" })).toHaveAttribute("aria-current", "page");
    await expect(subnav.getByRole("link")).toHaveCount(4);
    await expect(page.getByRole("link", { name: /Retour à l.Atlas/ })).toHaveCount(0);
    const profileResponse = page.waitForResponse(response =>
      response.request().method() === "GET" && new URL(response.url()).pathname === "/test-api/me",
    );
    const visitedCountriesResponse = page.waitForResponse(response =>
      response.request().method() === "GET" && new URL(response.url()).pathname === "/test-api/me/visited-countries",
    );
    await page.reload();
    for (const response of await Promise.all([profileResponse, visitedCountriesResponse])) {
      expect(response.status()).toBe(200);
    }
    await expect(page.locator(".passport-book")).toBeVisible();
    await page.screenshot({ path: test.info().outputPath("passport.png") });
    await page.getByRole("link", { name: /Voir mon exploration : United States/ }).click();
    await expect(page.getByRole("heading", { name: /United States/, level: 1 })).toBeVisible();

    await page.goBack();
    await expect(page).toHaveURL(/\/map\/passport$/);
    await subnav.getByRole("link", { name: "Atlas" }).click();
    await expect(page).toHaveURL(/\/map$/);
    await page.goto("/dex?from=bookmark#dex-collections");
    await expect(page).toHaveURL(/\/map\/dex\?from=bookmark#dex-collections$/);
    await expect(page.getByRole("heading", { name: "Universal Studios Florida" })).toBeVisible();
  });
}

for (const width of [1440, 390]) {
  test(`Profile complements the primary navigation including Planner at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await setup(page);
    const pref = (entityId: string, name: string, wantToGo: boolean) => ({
      entityId, name, countryIso2: "US", countrySlug: "united-states", city: null,
      favorite: true, wantToGo,
    });
    let preferenceReads = 0;
    await page.route("**/test-api/me/preferences", route => {
      preferenceReads++;
      return route.fulfill({ json: {
        countries: [pref("usa", "United States", true)],
        cities: [pref("orl", "Orlando", false)],
        places: [pref("epic", "Universal Epic Universe", true)],
      } });
    });
    await page.route("**/test-api/me/preferences/places/epic", route => {
      expect(route.request().method()).toBe("PATCH");
      expect(route.request().postDataJSON()).toEqual({ wantToGo: false });
      return route.fulfill({ json: { kind: "places", entityId: "epic", favorite: true, wantToGo: false } });
    });
    await page.route("**/test-api/me/dex", route => route.fulfill({ json: { collections: [] } }));
    await page.route("**/test-api/me/visited-countries", route => route.fulfill({ json: [] }));
    const nav = page.getByRole("navigation", { name: "Navigation principale" });
    const profileNav = page.getByRole("navigation", { name: "Profil", exact: true });
    await page.goto("/");
    await nav.getByRole("link", { name: "Journal" }).click();
    await expect(page).toHaveURL(/\/journal$/);
    await nav.getByRole("link", { name: "Ma carte" }).click();
    await expect(page).toHaveURL(/\/map$/);
    await openProfile(page);
    await expect(page.getByRole("heading", { name: "@validation_passport" })).toBeVisible();
    const destinations = [
      ["Aperçu", "/profile"],
      ["Favoris", "/profile/favorites"],
      ["À faire", "/profile/want-to-go"],
      ["Activité", "/profile/activity"],
      ["Relations", "/profile/connections"],
    ] as const;
    await expect(profileNav.getByRole("link")).toHaveCount(destinations.length);
    for (const [label, path] of destinations) {
      await expect(profileNav.getByRole("link", { name: label, exact: true })).toHaveAttribute("href", path);
    }
    await expect(profileNav.getByRole("link", { name: "Aperçu" })).toHaveAttribute("aria-current", "page");
    await expect(page.getByText("@validation_passport")).toBeVisible();
    await expect(page.getByRole("heading", { name: "Pays de résidence" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Se déconnecter" })).toBeVisible();
    await expect(page.locator(".passport-book")).toHaveCount(0);
    expect(preferenceReads).toBe(0);
    const france = countries.find((country: { iso3: string }) => country.iso3 === "FRA");
    await page.route("**/test-api/me/residence", route => {
      if (route.request().method() === "GET") return route.fallback();
      expect(route.request().method()).toBe("PUT");
      expect(route.request().postDataJSON()).toEqual({ residenceCountryId: france.id });
      return route.fulfill({ json: { residenceCountry: france } });
    });
    const residence = page.getByRole("textbox", { name: /Pays de résidence/i });
    await residence.click();
    await residence.pressSequentially("France");
    await page.locator(".v-overlay--active .v-list-item").filter({ hasText: /^France$/ }).click();
    await page.getByRole("button", { name: "Enregistrer" }).click();
    await expect(page.getByText("Pays de résidence enregistré.")).toBeVisible();
    await expectPrimaryNavigation(nav);
    await page.screenshot({ path: test.info().outputPath("overview.png") });

    await profileNav.getByRole("link", { name: "Favoris" }).click();
    await expect(profileNav.getByRole("link", { name: "Favoris" })).toHaveAttribute("aria-current", "page");
    await expect(page.getByRole("button", { name: "Mon compte et mes raccourcis" })).toHaveAttribute("aria-current", "location");
    await page.getByRole("link", { name: /Villes/ }).click();
    await expect(page.getByText("Orlando", { exact: true })).toBeVisible();
    await page.screenshot({ path: test.info().outputPath("favorites.png") });
    await profileNav.getByRole("link", { name: "À faire" }).click();
    await expect(profileNav.getByRole("link", { name: "À faire" })).toHaveAttribute("aria-current", "page");
    await expect(page.getByRole("heading", { name: "Villes" })).toHaveCount(0);
    await page.getByRole("link", { name: /Lieux/ }).click();
    await expect(page).toHaveURL(/\/profile\/want-to-go\?category=places$/);
    await page.reload();
    await expect(page.getByText("Universal Epic Universe")).toBeVisible();
    await page.screenshot({ path: test.info().outputPath("want-to-go.png") });
    await page.getByRole("button", { name: /Universal Epic Universe : retirer/ }).click();
    await expect(page.getByText("Aucun lieu à faire.")).toBeVisible();
    await page.screenshot({ path: test.info().outputPath("empty-places.png") });
    await page.goBack();
    await expect(page).toHaveURL(/\/profile\/want-to-go$/);

    await nav.getByRole("link", { name: "Ma carte" }).click();
    await page.getByRole("navigation", { name: "Ma carte", exact: true }).getByRole("link", { name: "Dex" }).click();
    await expect(page).toHaveURL(/\/map\/dex$/);
    await openProfile(page);
    await profileNav.getByRole("link", { name: "Favoris" }).click();
    await expect(page.getByRole("heading", { name: "Favoris" })).toBeVisible();

    for (const [legacy, canonical] of [
      ["/lists", "/profile/favorites"],
      ["/lists/favorites", "/profile/favorites"],
      ["/lists/want-to-go?category=places#preference-heading", "/profile/want-to-go?category=places#preference-heading"],
      ["/profile/preferences?view=want-to-go&category=places", "/profile/want-to-go?category=places"],
      ["/profile/preferences?view=favorites", "/profile/favorites"],
    ]) {
      await page.goto(legacy);
      await expect(page).toHaveURL(new URL(canonical, page.url()).href);
    }

    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
    await nav.getByRole("link", { name: "Logger un voyage" }).click();
    const dialog = page.getByRole("dialog", { name: "Logger un voyage" });
    await expect(dialog).toBeVisible();
    await dialog.getByRole("button", { name: "Fermer" }).click();
    await expect(dialog).toBeHidden();
    await nav.getByRole("link", { name: "Logger un voyage" }).click();
    await expect(dialog).toBeVisible();
    await dialog.getByRole("button", { name: "Fermer" }).click();

    await page.route("**/test-api/me/activity?*", route => route.fulfill({ json: { items: [], nextOffset: null } }));
    await page.route("**/test-api/me/relationships", route => route.fulfill({ json: { incoming: [], outgoing: [], friends: [] } }));
    await page.route("**/test-api/me/blocks", route => route.fulfill({ json: [] }));
    await page.route("**/test-api/me/profile-visibility", route => route.fulfill({ json: { profileVisibility: "PRIVATE" } }));
    // Logger un voyage opened its dialog on Explorer, outside the profile shell.
    await openProfile(page);
    await expect(page).toHaveURL(new URL("/profile", page.url()).href);
    for (const [label, path] of destinations.slice(3)) {
      const link = profileNav.getByRole("link", { name: label, exact: true });
      await link.click();
      await expect(page).toHaveURL(new URL(path, page.url()).href);
      await expect(link).toHaveAttribute("aria-current", "page");
      await expect(profileNav.locator('a[aria-current="page"]')).toHaveCount(1);
    }
  });
}

for (const width of [1440, 390]) {
  test(`Personal list cards remain usable at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await setup(page);
    const france = countries.find((country: { iso3: string }) => country.iso3 === "FRA");
    const baseEntry = { countryIso2: "FR", countrySlug: "france", city: null, favorite: true, wantToGo: false };
    let listReads = 0;
    await page.route("**/test-api/me/preferences", route => {
      listReads++;
      return route.fulfill({ json: {
        countries: [{ ...baseEntry, entityId: france.id, name: "France", wantToGo: true }],
        cities: [{ ...baseEntry, entityId: "paris", name: "Paris" }],
        places: ["Louvre", "Musée d’Orsay", "Universal Islands of Adventure"].map((name, i) => ({ ...baseEntry, entityId: "place-" + i, name, city: "Paris" })),
      } });
    });
    await page.route("**/test-api/me/preferences/places/place-0", async route => {
      expect(route.request().method()).toBe("PATCH");
      expect(route.request().postDataJSON()).toEqual({ favorite: false });
      await route.fulfill({ json: { kind: "places", entityId: "place-0", favorite: false, wantToGo: false } });
    });
    await page.route("**/test-api/community/memories", route => route.fulfill({ json: [{
      countryCode: "FRA", countryName: "France", imageUrl: "/test-api/mock-memory.png",
      contestId: "fixture", winnerSubmissionId: "fixture", user: { username: "atlas" },
      trip: { id: "fixture", title: "France" },
    }] }));
    let imageFails = false;
    await page.route("**/test-api/mock-memory.png**", route => imageFails
      ? route.abort()
      : route.fulfill({ contentType: "image/svg+xml", body: '<svg xmlns="http://www.w3.org/2000/svg" width="480" height="200"><rect width="480" height="200" fill="#91adbc"/><path fill="#345a67" d="M0 200 140 40 310 200 410 80 480 200Z"/></svg>' }));
    const enrichment: string[] = [];
    page.on("request", request => {
      const path = new URL(request.url()).pathname;
      if (/\/places\/discover|\/me\/dex\/photos|\/me\/visited-cities/.test(path)) enrichment.push(path);
    });
    await page.goto("/", { waitUntil: "networkidle" });
    await openProfile(page);
    await page.getByRole("navigation", { name: "Profil", exact: true }).getByRole("link", { name: "Favoris" }).click();
    const country = page.getByRole("article").getByRole("link", { name: "France", exact: true });
    await expect(country).toHaveAttribute("href", "/countries/france");
    await expect(page.getByText("Souvenir de @atlas")).toBeVisible();
    await expect.poll(() => page.locator(".preference-media img").evaluate((img: HTMLImageElement) => img.naturalWidth)).toBeGreaterThan(0);
    await page.screenshot({ path: test.info().outputPath("country-image.png") });
    expect(listReads).toBe(1);

    const categories = page.getByRole("navigation", { name: "Catégories" });
    await categories.getByRole("link", { name: /Lieux/ }).click();
    await expect(page.getByRole("article")).toHaveCount(3);
    await page.screenshot({ path: test.info().outputPath("places.png") });
    const remove = page.getByRole("button", { name: /Louvre : retirer/ });
    await remove.focus();
    await page.keyboard.press("Enter");
    await expect(page.getByRole("article")).toHaveCount(2);
    await expect(page).toHaveURL(/\/profile\/favorites\?category=places$/);

    await categories.getByRole("link", { name: /Villes/ }).click();
    await expect(page.getByRole("link", { name: "Voir le pays de Paris" })).toHaveAttribute("href", "/countries/france");
    await page.screenshot({ path: test.info().outputPath("city-fallback.png") });
    expect(enrichment).toEqual([]);
    imageFails = true;
    await categories.getByRole("link", { name: /Pays/ }).click();
    await page.locator(".preference-media img").evaluate((img: HTMLImageElement) => { img.src = "/test-api/mock-memory.png?failure=1"; });
    await expect(page.locator(".preference-media img")).toHaveCount(0);
    await expect(page.locator(".preference-media .v-icon")).toBeVisible();
    await page.screenshot({ path: test.info().outputPath("country-fallback.png") });
    await country.focus();
    await page.keyboard.press("Enter");
    await expect(page.getByRole("heading", { level: 1, name: /France/ })).toBeVisible();
    await page.goBack();

    await page.getByRole("navigation", { name: "Profil", exact: true }).getByRole("link", { name: "À faire" }).click();
    await expect(categories.getByRole("link", { name: /Villes/ })).toHaveCount(0);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
    await page.screenshot({ path: test.info().outputPath("want-to-go.png") });
    await country.click();
    await expect(page.getByRole("heading", { level: 1, name: /France/ })).toBeVisible();
    await page.goBack();
    await categories.getByRole("link", { name: /Lieux/ }).click();
    await expect(page.getByText("Aucun lieu à faire.")).toBeVisible();
    await page.screenshot({ path: test.info().outputPath("empty-places.png") });
  });
}

for (const width of [1440, 390]) {
  test(`Account shortcuts work without loading preferences at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await setup(page);
    // Unrelated private panels may be unavailable; the account shell must remain usable.
    await page.route("**/test-api/me/**", route => route.fulfill({ status: 503, json: { message: "Unavailable fixture" } }));
    let preferenceReads = 0;
    await page.route("**/test-api/me/preferences", route => {
      preferenceReads++;
      return route.fulfill({ json: { countries: [], cities: [], places: [] } });
    });
    await page.route("**/test-api/me/visited-countries", route => route.fulfill({ json: [] }));
    await page.route("**/test-api/me/progression", route => route.fulfill({ json: {
      summary: { visitedCountries: 0, totalCountries: 249, worldCompletionPercentage: 0,
        exploredContinents: 0, revisitedCountries: 0, totalRevisits: 0, totalTravelDays: 0 },
      continents: [], revisits: [], timeline: { countries: [], travelDays: [], yearlyVisits: [] },
    } }));
    await page.route("**/test-api/me/trips**", route => route.fulfill({ json: [] }));
    const trigger = page.getByRole("button", { name: "Mon compte et mes raccourcis" });
    await page.goto("/profile");
    await expect(trigger).toBeVisible();
    await trigger.focus();
    await page.keyboard.press("Enter");
    await expect(page.getByText("@validation_passport").last()).toBeVisible();
    await expect(trigger).toHaveAttribute("aria-expanded", "true");
    await expect(page.locator(".account-menu").getByRole("link", { name: "Voir mon profil" })).toHaveCount(0);
    await expect(page.locator(".account-identity a")).toHaveCount(0);
    expect(preferenceReads).toBe(0);
    await page.keyboard.press("Escape");
    await expect(trigger).toHaveAttribute("aria-expanded", "false");
    await expect(page.locator(".account-menu")).toBeHidden();
    await expect(trigger).toBeFocused();

    const primary = page.getByRole("navigation", { name: "Navigation principale" });
    await expectPrimaryNavigation(primary);
    await expect(primary.getByRole("link", { name: "Profil", exact: true })).toHaveCount(0);
    for (const [label, path] of [
      ["Mon profil", "/profile"],
      ["Favoris", "/profile/favorites"],
      ["À faire", "/profile/want-to-go"],
    ]) {
      await trigger.click();
      const shortcut = page.locator(".account-menu").getByRole("link", { name: label, exact: true });
      await shortcut.click();
      await expect(page).toHaveURL(new URL(path, page.url()).href);
      await expect(trigger).toHaveAttribute("aria-expanded", "false");
      await expect(primary.locator('a[aria-current="page"]')).toHaveCount(0);
      await expect(trigger).toHaveAttribute("aria-current", "location");
      await trigger.click();
      await expect(page.locator(".account-menu").getByRole("link", { name: label, exact: true })).toHaveClass(/v-list-item--active/);
      await page.keyboard.press("Escape");
      await expect(page.locator(".account-menu")).toBeHidden();
    }
    for (const path of ["/", "/journal", "/map", "/profile", "/profile/favorites", "/profile/want-to-go"]) {
      const destination = page.locator('a[href="' + path + '"]').first();
      if (path === "/profile") {
        await openProfile(page);
      } else {
        await destination.click();
      }
      await expect(page).toHaveURL(new URL(path, page.url()).href);
      await expect(trigger).toBeVisible();
      const before = preferenceReads;
      await trigger.click();
      await expect(page.locator(".account-menu")).toBeVisible();
      await expect(trigger).toHaveAttribute("aria-expanded", "true");
      await page.locator(".account-menu").evaluate(async (menu) => {
        await new Promise<void>((resolve) =>
          requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
        );
        const animations = menu.closest(".v-overlay__content")?.getAnimations() ?? [];
        await Promise.allSettled(animations.map((animation) => animation.finished));
      });
      const outside = await page.locator(".account-menu").evaluate(menu => {
        const bounds = menu.getBoundingClientRect();
        for (const y of [0.6, 0.75, 0.86]) {
          for (const x of [0.08, 0.5, 0.92]) {
            const point = { x: Math.round(innerWidth * x), y: Math.round(innerHeight * y) };
            const target = document.elementFromPoint(point.x, point.y);
            if (
              point.x >= bounds.left && point.x <= bounds.right &&
              point.y >= bounds.top && point.y <= bounds.bottom
            ) continue;
            if (target?.closest("#page-content") &&
                !target.closest("a, button, input, select, textarea, canvas, svg, [role=button], [role=link], .v-overlay-container")) {
              return point;
            }
          }
        }
        return null;
      });
      if (!outside) throw new Error("No non-interactive point outside the account menu");
      await page.mouse.click(outside.x, outside.y);
      await expect(page).toHaveURL(new URL(path, page.url()).href);
      await expect(trigger).toHaveAttribute("aria-expanded", "false");
      await expect(page.locator(".account-menu")).toBeHidden();
      expect(preferenceReads).toBe(before);
    }
    await trigger.click();
    await expect(page.locator(".account-menu")).toBeVisible();
    await expect(page.locator(".account-menu")).toHaveCSS("opacity", "1");
    await page.screenshot({ path: test.info().outputPath("account-menu.png"), animations: "disabled" });
    const bounds = await page.locator(".account-menu").boundingBox();
    expect(bounds!.x).toBeGreaterThanOrEqual(0);
    expect(bounds!.x + bounds!.width).toBeLessThanOrEqual(width);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
    await page.keyboard.press("Escape");
    await expect(page.locator(".account-menu")).toBeHidden();
    await trigger.focus();
    await page.keyboard.press("Enter");
    await expect(page.locator(".account-menu")).toBeVisible();
    await page.keyboard.press("ArrowDown");
    await page.keyboard.press("Escape");
    await expect(page.locator(".account-menu")).toBeHidden();
    await expect(trigger).toBeFocused();
    await trigger.click();
    const logout = page.locator(".account-menu").getByRole("button", { name: "Se déconnecter" });
    await expect(logout).toBeVisible();
    await logout.focus();
    await page.keyboard.press("Enter");
    await expect(page).toHaveURL(/\/$/);
    await expect(trigger).toHaveCount(0);
    await expect(page.getByRole("link", { name: "Connexion", exact: true })).toBeVisible();
  });
}
for (const width of [1440, 390]) {
  test(`manage profile connections at ${width}px`, async ({ page }, testInfo) => {
    await page.setViewportSize({ width, height: 900 });
    await setup(page);
    const incoming = ["camille"];
    const outgoing = ["alex"];
    const friends = ["noa"];
    const blocked = ["sam"];
    let visibility = "PRIVATE";
    await page.route("**/test-api/me/relationships", route => route.fulfill({ json: { incoming, outgoing, friends } }));
    await page.route("**/test-api/me/blocks", route => route.fulfill({ json: blocked }));
    await page.route("**/test-api/me/profile-visibility", route => {
      if (route.request().method() === "PUT") {
        visibility = route.request().postDataJSON().profileVisibility;
        return route.fulfill({ status: 204 });
      }
      return route.fulfill({ json: { profileVisibility: visibility } });
    });
    let finishAccept!: () => void;
    const acceptance = new Promise<void>(resolve => { finishAccept = resolve; });
    await page.route("**/test-api/me/relationships/camille/accept", async route => {
      await acceptance;
      expect(route.request().method()).toBe("POST");
      friends.push(incoming.pop()!);
      return route.fulfill({ status: 204 });
    });
    await page.goto("/profile/connections");
    await page.addStyleTag({ content: "nuxt-devtools-frame, #nuxt-devtools-container { display: none !important; }" });
    const panel = page.getByRole("region", { name: "Mes relations" });
    const accept = panel.getByRole("button", { name: "Accepter camille" });
    await expect(accept).toBeVisible();
    await expect(accept).toHaveClass(/bg-success/);
    await expect(page.getByRole("link", { name: "Relations", exact: true })).toHaveAttribute("aria-current", "page");
    for (const name of [...incoming, ...outgoing, ...friends, ...blocked])
      await expect(panel.getByText("@" + name, { exact: true })).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
    for (const button of await panel.getByRole("button").all())
      expect((await button.boundingBox())!.height).toBeGreaterThanOrEqual(44);
    await page.screenshot({ path: testInfo.outputPath("connections.png"), fullPage: true });
    await accept.focus();
    await expect(accept).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(accept).toBeDisabled();
    await expect(accept).toHaveClass(/v-btn--loading/);
    finishAccept();
    await expect(panel.getByText("Aucune demande reçue.")).toBeVisible();
    await expect(panel.getByRole("listitem").filter({ hasText: "@camille" }).getByRole("button", { name: "Retirer" })).toBeVisible();
    await panel.getByRole("combobox").click();
    await page.getByRole("option", { name: "Amis", exact: true }).click();
    await expect.poll(() => visibility).toBe("FRIENDS");
    outgoing.length = friends.length = blocked.length = 0;
    await page.reload();
    await page.addStyleTag({ content: "nuxt-devtools-frame, #nuxt-devtools-container { display: none !important; }" });
    for (const label of ["Aucune demande reçue.", "Aucune demande en attente.", "Aucun ami pour le moment.", "Aucun compte bloqué."])
      await expect(panel.getByText(label)).toBeVisible();
    await page.screenshot({ path: testInfo.outputPath("empty.png"), fullPage: true });
  });
}

for (const width of [1440,390]) {
  test.describe(`traveler suggestions at ${width}px`, () => {
  test.use({ hasTouch: width === 390 });
  test(`traveler journal and friendship action at ${width}px`, async ({page}, info) => {
    await setup(page);
    await page.setViewportSize({width,height:900});
    let relationship='none';
    await page.route('**/test-api/profiles/camille?*',route=>route.fulfill({json:{
      username:'camille',relationship,nextOffset:null,trips:[
        {id:'a',title:'Carnet de Kyoto',startDate:'2026-05-01',endDate:'2026-05-08',coverUrl:null},
        {id:'b',title:'Un week-end à Lyon',startDate:'2026-06-01',endDate:null,coverUrl:null}]
    }}));
    await page.route('**/test-api/me/relationships/camille',route=>{
      expect(route.request().headers().authorization).toBe('Bearer test-token');
      relationship=route.request().method()==='POST'?'outgoing':'none';
      return route.fulfill({status:204});
    });
    await page.route('**/test-api/community/activity*', route => route.fulfill({json:{activities:[],openContest:null,nextCursor:null}}));
    await page.route('**/test-api/me/activity/friends?*', route => route.fulfill({json:{items:[],nextOffset:null}}));
    await page.route('**/test-api/me/activity/inspiration/*?*', route => route.fulfill({json:{items:[],hasFriends:false,nextOffset:null}}));
    await page.route('**/test-api/me/travelers?*', route => {
      expect(route.request().headers().authorization).toBe('Bearer test-token');
      expect(new URL(route.request().url()).searchParams.get('q')).toBe('cam');
      return route.fulfill({ json: { items: [{ username: 'camille', avatarUrl: null }], nextAfter: null } });
    });
    await page.goto('/');
    await page.addStyleTag({ content: "nuxt-devtools-frame, #nuxt-devtools-container { display: none !important; }" });
    const search = page.getByRole('region', { name: 'Trouver des voyageurs' });
    const field = search.getByLabel('Rechercher un voyageur');
    await field.click();
    await field.fill('CAM');
    const result = page.getByRole('option', { name: '@camille' });
    await expect(result).toBeVisible();
    await field.scrollIntoViewIfNeeded();
    await expect(field).toBeInViewport();
    await expect(result).toBeInViewport();
    await expect.poll(async () => {
      const anchor = await search.locator('.v-field').boundingBox();
      const list = await page.getByRole('listbox').boundingBox();
      if (!anchor || !list) return Infinity;
      return Math.min(Math.abs(list.y - anchor.y - anchor.height), Math.abs(anchor.y - list.y - list.height));
    }).toBeLessThan(12);
    await page.screenshot({ path: info.outputPath('traveler-search.png'), animations: 'disabled' });
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
    if (width === 1440) {
      await search.getByLabel('Rechercher un voyageur').press('ArrowDown');
      await page.keyboard.press('Enter');
    } else await result.tap();
    await expect(page.getByRole('heading',{name:'@camille'})).toBeVisible();
    await expect(page.getByRole('article')).toHaveCount(2);
    await page.getByRole('button',{name:'Demander en ami'}).click();
    await page.getByRole('button',{name:'Annuler la demande'}).click();
    await expect(page.getByRole('button',{name:'Demander en ami'})).toBeVisible();
    expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
    const empty = {count:0,items:[]};
    const summary = page.getByText('Comparer nos explorations',{exact:true});
    const comparison = page.getByRole('region',{name:'Comparer nos explorations'});
    let scenario = 'shared';
    const rich = countries.slice(0,18);
    await page.route('**/test-api/profiles/camille/comparison',route=>route.fulfill({json:{
      images:{'cities:paris':{thumbnailUrl:'/country-flags/fr.svg',attributionUrl:'/source',attributionText:'Crédit test'}},collections:[{slug:'parks',name:'Parcs',total:9,mine:0,theirs:scenario==='empty'?0:1},{slug:'islands',name:'Îles',total:4,mine:0,theirs:0}],
      countries:{common:scenario==='empty'?empty:scenario==='rich'?{count:rich.length,items:rich}:{count:1,items:[{id:'fixture-JP',name:'Japon'}]},mine:empty,theirs:empty},
      cities:{common:empty,mine:scenario==='empty'?empty:{count:1,items:[{id:'paris',name:'Paris'}]},theirs:empty},
      places:{common:empty,mine:empty,theirs:scenario==='empty'?empty:{count:1,items:[{id:'gion',name:'Gion'}]}}
    }}));
    await summary.focus();
    await summary.press('Enter');
    await expect(comparison.getByRole('link',{name:'Japon'})).toHaveAttribute('href','/countries/japan');
    await expect(comparison.locator('.ring canvas')).toHaveCount(3);
    const boxes = await comparison.locator('.summary-grid > div').evaluateAll(nodes=>nodes.map(n=>({top:n.getBoundingClientRect().top,left:n.getBoundingClientRect().left,width:n.getBoundingClientRect().width})));
    expect(boxes).toHaveLength(3);
    if (width===1440) expect(boxes[2].top).toBe(boxes[0].top);
    else expect(boxes[2].top).toBeGreaterThan(boxes[1].top);
    await expect(page.getByText('1 mai 2026 → 8 mai 2026')).toBeVisible();
    await expect(comparison.locator('.continent-banner img').first()).toBeVisible();
    const asia = comparison.locator('.v-card').filter({has:page.getByRole('heading',{name:'Asie',exact:true})});
    const totalAsia = countries.filter((c:{continentCode:string})=>c.continentCode==='AS').length;
    for (const cards of [comparison.locator('.continent-banner'),comparison.locator('.v-card').filter({has:page.getByRole('heading',{name:/^(Parcs|Îles)$/})})]) {
      const first = await cards.nth(0).boundingBox();
      const second = await cards.nth(1).boundingBox();
      if (width === 1440) expect(second!.y).toBe(first!.y);
      else expect(second!.y).toBeGreaterThan(first!.y);
    }
    await expect(comparison.getByText('11,1 %')).toBeVisible();
    await expect(asia.getByRole('img')).toHaveCount(2);
    await expect(asia.getByRole('img').first()).toHaveAttribute('aria-label',new RegExp('1 sur '+totalAsia+' pays'));
    await comparison.getByRole('tab',{name:'Villes'}).click();
    await expect(comparison.getByRole('link',{name:'Crédit test'})).toHaveAttribute('href','/source');
    await expect(comparison.locator('.destination img[loading=lazy]')).toHaveAttribute('src','/country-flags/fr.svg');
    await comparison.locator('.destination').screenshot({path:info.outputPath('city-media.png')});
    await comparison.getByRole('tab',{name:'Lieux'}).click();
    await expect(comparison.getByText('Gion',{exact:true})).toBeVisible();
    await expect(comparison.locator('.atlas-fallback')).toBeVisible();
    await comparison.locator('.destination').screenshot({path:info.outputPath('place-fallback.png')});
    await comparison.getByRole('tab',{name:'Pays'}).click();
    await comparison.screenshot({path:info.outputPath('shared.png')});
    for (const next of ['empty','rich']) {
      await summary.click();
      scenario = next;
      await summary.click();
      if (next==='empty') {
        await expect(comparison.locator('.ring canvas')).toHaveCount(0);
        await expect(comparison.getByText('Aucune destination',{exact:true})).toHaveCount(6);
      } else {
        await expect(comparison.getByRole('button',{name:'Afficher davantage'})).toBeVisible();
        await comparison.getByRole('button',{name:'Afficher davantage'}).click();
        await expect(comparison.locator('.destination')).toHaveCount(rich.length);
      }
      await comparison.screenshot({path:info.outputPath(next+'.png')});
    }
    expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
    await page.screenshot({path:info.outputPath('comparison.png'),fullPage:true});
  });

  test(`comparison keeps collections available when the country catalogue returns 503 at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await setup(page);
    const catalogue = (url: URL) => url.pathname === "/test-api/countries";
    await page.route(catalogue, route => route.fulfill({
      status: 503,
      json: { message: "Country catalogue fixture unavailable" },
    }));
    await page.route("**/test-api/profiles/camille?*", route => route.fulfill({ json: {
      username: "camille", relationship: "none", trips: [], nextOffset: null,
    } }));
    const bucket = { common: { count: 0, items: [] }, mine: { count: 0, items: [] }, theirs: { count: 0, items: [] } };
    await page.route("**/test-api/profiles/camille/comparison", route => route.fulfill({ json: {
      images: {},
      collections: [{ slug: "parks", name: "Parcs", total: 9, mine: 0, theirs: 1 }],
      countries: bucket, cities: bucket, places: bucket,
    } }));
    const [response] = await Promise.all([
      page.waitForResponse(response => catalogue(new URL(response.url()))),
      page.goto("/u/camille"),
    ]);
    expect(response.status()).toBe(503);
    await page.getByText("Comparer nos explorations", { exact: true }).click();
    const comparison = page.getByRole("region", { name: "Comparer nos explorations" });
    await expect(comparison.getByText("Catalogue des pays indisponible.")).toBeVisible();
    await expect(comparison.getByRole("heading", { name: "Nos collections" })).toBeVisible();
    await expect(comparison.getByRole("heading", { name: "Parcs" })).toBeVisible();
  });
  });
}

for (const width of [1440,390]) {
  test(`activity timeline and authorized friend trip at ${width}px`,async({page},info)=>{
    test.setTimeout(90_000);
    await setup(page);
    await page.setViewportSize({width,height:900});
    const entry={id:'trip-one',kind:'TRIP_STARTED',date:'2026-05-01T00:00:00Z',title:'Carnet de Kyoto',
      username:null,avatarUrl:null,endDate:null,coverUrl:null,rating:null,review:null,mine:false};
    const friend={...entry,username:'camille',endDate:'2026-05-04',coverUrl:'/country-flags/jp.svg',rating:4,review:'Les jardins de Kyoto.'};
    await page.route('**/test-api/me/activity?*',route=>route.fulfill({json:{items:[entry,{...entry,kind:'ACHIEVEMENT_UNLOCKED',id:'first',title:'Premier voyage'},{...entry,kind:'COLLECTION_COMPLETED',id:'v1',title:'Disney Parks · 12 lieux'}],nextOffset:null}}));
    let featuredOnly=false;
    await page.route('**/test-api/community/notebook?*',route=>{
      const params=new URL(route.request().url()).searchParams;
      const filter=params.get('filter');
      expect(params.get('featuredContestId')).toBe(filter==='all'?'featured':null);
      return route.fulfill({json:{items:filter==='personal'||(featuredOnly && filter==='all')?[]:filter==='all'?[{...entry,kind:'ACHIEVEMENT_UNLOCKED',title:'Premier voyage'},{...entry,kind:'COLLECTION_COMPLETED',title:'Disney Parks'},{...entry,kind:'PHOTO_CONTEST_OPENED',id:'second-contest',title:'Italie'},friend,{...friend,id:'other',title:'Retour à Kyoto',coverUrl:null,review:null,rating:null}]:[friend],nextCursor:null}});
    });
    await page.route('**/test-api/community/open-contest',route=>route.fulfill({json:{contest:{id:'featured',country:countries[0],status:'OPEN',acceptsEntries:true,endsAt:new Date(Date.now()+86400000).toISOString(),submissions:[],totalVotes:0}}}));
    await page.route('**/test-api/community/notebook/trip-one',route=>route.fulfill({json:friend}));
    await page.route('**/test-api/community/activity*',route=>route.fulfill({json:{activities:[],openContest:null,nextCursor:null}}));
    await page.goto('/profile/activity');
    const timeline=page.getByRole('region',{name:'Mon activité'});
    await expect(timeline.getByText('Disney Parks · 12 lieux')).toBeVisible({ timeout: 20000 });
    expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
    await page.screenshot({path:info.outputPath('personal.png')});
    await page.goto('/');
    const social=page.getByRole('region',{name:'Carnet commun'});
    await social.scrollIntoViewIfNeeded();
    await expect(social.locator('a[href="/community/photo-contests/featured"]')).toHaveCount(1);
    const contestCard=social.getByRole('article').filter({has:page.getByRole('heading',{name:'Italie'})});
    const contestLink=contestCard.getByRole('link',{name:'Voir le concours'});
    await expect(contestLink).toHaveAttribute('href','/community/photo-contests/second-contest');
    await expect(contestLink.locator('.mdi-arrow-top-right')).toBeVisible();
    await expect(contestLink).toHaveCSS('min-height','44px');
    await expect(contestCard.getByText('Découvre le concours photo consacré à ce pays.')).toBeVisible();
    const descriptionBox=await contestCard.getByText('Découvre le concours photo consacré à ce pays.').boundingBox();
    const contestLinkBox=await contestLink.boundingBox();
    expect(contestLinkBox!.y-(descriptionBox!.y+descriptionBox!.height)).toBeGreaterThanOrEqual(12);
    await contestLink.focus();
    await expect(contestLink).toBeFocused();
    for(const [title,label,icon,color] of [
      ['Carnet de Kyoto','a commencé un voyage','airplane-takeoff','rgb(49, 91, 109)'],
      ['Premier voyage','Tu as débloqué un succès','trophy','rgb(56, 101, 76)'],
      ['Disney Parks','Tu as complété une collection','book-check','rgb(139, 112, 168)'],
      ['Italie','Concours photo','camera','rgb(138, 96, 31)'],
    ]){
      const card=social.getByRole('article').filter({has:page.getByRole('heading',{name:title,exact:true})});
      await expect(card.getByText(label,{exact:true})).toBeVisible();
      await expect(card.locator('.mdi-'+icon)).toBeVisible();
      await expect(card).toHaveCSS('border-left-color',color);
      await expect(card).toHaveCSS('border-left-width','4px');
    }
    await expect(social.getByLabel('4 sur 5')).toBeVisible();
    await expect(social.locator('article').filter({hasText:'Retour à Kyoto'}).locator('.mdi-map-outline')).toBeVisible();
    await expect(social.getByText('Les jardins de Kyoto.')).toBeVisible();
    await expect(social.getByText('1 mai 2026 → 4 mai 2026').first()).toBeVisible();
    expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
    await expect(social.getByRole('link',{name:'@camille'}).first()).toHaveAttribute('href','/u/camille');
    await expect(social.getByRole('link',{name:'@camille'}).first()).toHaveCSS('color','rgb(49, 91, 109)');
    await social.getByRole('link',{name:entry.title}).first().focus();
    await expect(social.getByRole('link',{name:entry.title}).first()).toBeFocused();
    await social.screenshot({path:info.outputPath('social.png')});
    await social.getByRole('tab',{name:'Personnel'}).click();
    await expect(social.getByText('Aucune activité pour ce filtre.')).toBeVisible();
    await social.screenshot({path:info.outputPath('empty.png')});
    featuredOnly=true;
    const onlyPage=page.waitForResponse(r=>r.url().includes('/community/notebook?filter=all'));
    await social.getByRole('tab',{name:'Tout',exact:true}).click();
    await onlyPage;
    await expect(social.getByRole('status')).toHaveCount(0);
    await expect(social.getByRole('link',{name:/Voir le concours/})).toHaveCount(1);
    for(const name of ['Public','Amis']){
      await social.getByRole('tab',{name,exact:true}).click();
      await expect(social.getByRole('link',{name:entry.title})).toBeVisible();
    }
    await social.getByRole('link',{name:entry.title}).click();
    await expect(page.getByRole('heading',{name:entry.title})).toBeVisible();
    expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
    await page.screenshot({path:info.outputPath('detail.png')});
  });
}

for (const width of [1440, 390]) {
  test(`friend inspiration at ${width}px`, async ({page}) => {
    await setup(page);
    await page.setViewportSize({width,height:900});
    const trip = {id:'trip-one',title:'Carnet de Kyoto',username:'camille',date:'2026-05-02',endDate:null,coverUrl:null};
    const countries = ['Japon','Italie','Grèce'].map((name,index) => ({id:'fixture-'+['JP','IT','GR'][index],name,friendCount:3-index}));
    await page.route('**/test-api/community/memories', route => route.fulfill({json:
      [['JPN','/country-flags/jp.svg'],['ITA','/missing-memory.jpg']].map(([countryCode,imageUrl]) => ({
        countryCode, imageUrl, user:{username:'camille'},trip:{id:trip.id,title:trip.title}
      }))
    }));
    await page.route('**/test-api/me/activity/inspiration/*?*', route => {
      const kind = new URL(route.request().url()).pathname.split('/').pop();
      const items = kind === 'countries' ? countries : kind === 'places'
        ? [{id:'place',name:'Temple',countryId:'fixture-JP',friendCount:2}]
        : [{id:'city',name:'Kyoto',countryId:'fixture-JP',friendCount:1,image:{thumbnailUrl:'/country-flags/jp.svg',attributionText:'Credit',attributionUrl:'/source'}}];
      return route.fulfill({json:{hasFriends:true,items,nextOffset:null}});
    });
    await page.route('**/test-api/me/activity/inspiration/countries/fixture-JP/trips?*', route => route.fulfill({
      json:{items:[{id:trip.id,title:trip.title,username:trip.username}],nextOffset:null}
    }));
    await page.route('**/test-api/community/notebook/trip-one',route=>route.fulfill({json:trip}));
    await page.route('**/test-api/me/preferences', route => route.fulfill({json:{countries:[],cities:[],places:[]}}));
    await page.route('**/test-api/me/preferences/countries/fixture-JP', route => {
      expect(route.request().method()).toBe('PATCH');
      expect(route.request().postDataJSON()).toEqual({wantToGo:true});
      return route.fulfill({json:{wantToGo:true,favorite:false}});
    });
    await page.goto('/');
    const section = page.getByRole('region',{name:'Inspiré par mes amis'});
    await section.getByRole('button',{name:'Villes',exact:true}).click();
    await expect(section.getByText('Kyoto')).toBeVisible();
    await expect(section.getByRole('link',{name:'Voir le pays'})).toHaveAttribute('href','/countries/japan');
    await expect(section.locator('.country-media img')).toBeVisible();
    await expect(section.getByRole('button',{name:'À faire'})).toHaveCount(0);
    await section.getByRole('button',{name:'Lieux',exact:true}).click();
    await expect(section.getByText('Temple')).toBeVisible();
    await expect(section.locator('.country-media .mdi-map-marker')).toBeVisible();
    await expect(section.getByRole('link',{name:'Voir le pays'})).toHaveAttribute('href','/countries/japan');
    await section.getByRole('button',{name:'Pays',exact:true}).click();
    const japan = section.getByRole('article').filter({hasText:'Japon'});
    await expect(japan.getByText('Visité par 3 amis')).toBeVisible();
    await expect(japan.getByRole('link',{name:'Japon'})).toHaveAttribute('href','/countries/japan');
    await expect(japan.locator('.country-media img[loading=lazy]')).toHaveAttribute('src','/country-flags/jp.svg');
    await expect(japan.getByText('Souvenir de @camille')).toBeVisible();
    const italy = section.getByRole('article').filter({hasText:'Italie'});
    await expect(italy.locator('.country-flag')).toHaveAttribute('src','/country-flags/it.svg');
    await expect(italy.getByText('Souvenir de @camille')).toHaveCount(0);
    await expect(section.getByText('Visité par 1 ami',{exact:true})).toBeVisible();
    const bookmark = japan.getByRole('button',{name:'À faire'});
    await bookmark.click();
    await expect(bookmark).toHaveAttribute('aria-pressed','true');
    await japan.getByRole('button',{name:'Voir les voyages'}).click();
    const source = japan.getByRole('link',{name:trip.title});
    await expect(source).toHaveAttribute('href','/community/trips/trip-one');
    await section.evaluate(el=>el.scrollIntoView({behavior:'instant',block:'start'}));
    expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
    await source.click();
    await expect(page.getByRole('heading',{name:trip.title})).toBeVisible();
    await page.goBack();
    await expect(page).toHaveURL(new URL('/', page.url()).href);
    await japan.getByRole('link',{name:'Japon',exact:true}).click();
    await expect(page).toHaveURL(/\/countries\/japan$/);
  });
}

for (const cover of ["none", "success", "retry"] as const) {
test(`Explorer refreshes the active inspiration page only after saving the trip (cover: ${cover})`, async ({ page }) => {
  await setup(page);
  const japan = countries.find((country: { iso2: string }) => country.iso2 === "JP");
  const italy = countries.find((country: { iso2: string }) => country.iso2 === "IT");
  const visited = new Set<string>();
  const reads: string[] = [];
  let rejectSave = cover === "none";
  let posts = 0;
  let uploads = 0;
  await page.route("**/test-api/me/trips/saved-trip/cover", route => {
    expect(route.request().method()).toBe("PUT");
    uploads++;
    return cover === "retry" && uploads === 1
      ? route.fulfill({ status: 400, json: { message: "Cover refused" } })
      : route.fulfill({ json: { coverUrl: null } });
  });
  await page.route("**/test-api/me/activity/inspiration/*?*", route => {
    const url = new URL(route.request().url());
    const offset = Number(url.searchParams.get("offset"));
    reads.push(url.pathname.split("/").pop() + ":" + offset);
    const items = (offset === 0 ? countries.slice(0, 6) : [japan, italy])
      .filter(country => !visited.has(country.id))
      .map(country => ({ id: country.id, name: country.name, friendCount: 1 }));
    return route.fulfill({ json: { hasFriends: true, items, nextOffset: offset === 0 ? 6 : null } });
  });
  await page.route("**/test-api/me/visited-countries", route =>
    route.fulfill({ json: visited.size ? [japan] : [] }));
  await page.route("**/test-api/trips", route => {
    expect(route.request().method()).toBe("POST");
    const trip = route.request().postDataJSON();
    expect(trip.countryIds).toEqual([japan.id]);
    expect(trip.startDate).toBe("2020-05-01");
    posts++;
    if (rejectSave) return route.fulfill({ status: 400, json: { message: "Refusé" } });
    visited.add(japan.id);
    return route.fulfill({ status: 201, json: { ...trip, id: "saved-trip", countries: [{ country: japan, position: 0, isRevisit: false }], cities: [], containsRevisit: false } });
  });
  await page.goto("/");
  const section = page.getByRole("region", { name: "Inspiré par mes amis" });
  await section.getByRole("button", { name: "Destinations suivantes" }).click();
  const suggestion = section.getByRole("heading", { name: japan.name, exact: true });
  await expect(suggestion).toBeVisible();
  const navigations: string[] = [];
  page.on("framenavigated", frame => { if (frame === page.mainFrame()) navigations.push(frame.url()); });
  await page.getByRole("button", { name: "Logger un voyage", exact: true }).first().click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Titre du voyage").fill("Mon séjour au Japon");
  await dialog.getByLabel("Début", { exact: true }).fill("2020-05-01");
  await dialog.getByRole("checkbox", { name: japan.name, exact: true }).check();
  const save = dialog.getByRole("button", { name: "Enregistrer mon voyage" });
  if (cover !== "none") {
    await dialog.locator('input[type="file"]').setInputFiles({
      name: "cover.png", mimeType: "image/png",
      buffer: Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+a3ioAAAAASUVORK5CYII=", "base64"),
    });
  }
  if (rejectSave) {
    await save.click();
    await expect(dialog.getByText("Vérifiez le titre, les dates et les pays sélectionnés.")).toBeVisible();
    expect(reads).toEqual(["countries:0", "countries:6"]);
    rejectSave = false;
  }
  const [created, refreshedInspiration] = await Promise.all([
    page.waitForResponse(r => r.request().method() === "POST" && new URL(r.url()).pathname === "/test-api/trips"),
    page.waitForResponse(r => {
      const url = new URL(r.url());
      return r.request().method() === "GET" &&
        url.pathname === "/test-api/me/activity/inspiration/countries" &&
        url.searchParams.get("offset") === "6";
    }),
    save.click(),
  ]);
  expect(created.status()).toBe(201);
  expect(refreshedInspiration.status()).toBe(200);
  expect(await refreshedInspiration.finished()).toBeNull();
  if (cover === "retry") {
    await expect(dialog.getByText(/Le voyage est enregistré, mais l’envoi de la cover a échoué/)).toBeVisible();
    // The background is inert while the upload error dialog is open.
    const cards = page.locator('section[aria-labelledby="inspiration-title"] article h3');
    await expect(cards).toHaveText([italy.name]);
    expect(reads).toEqual(["countries:0", "countries:6", "countries:6"]);
    await dialog.getByRole("button", { name: "Terminer l’enregistrement" }).click();
  }
  await expect(page.getByText("« Mon séjour au Japon » est enregistré.", { exact: true })).toBeVisible();
  await expect(dialog).toBeHidden();
  await expect(section.getByRole("heading", { name: italy.name, exact: true })).toBeVisible();
  await expect(suggestion).toHaveCount(0);
  expect(reads).toEqual(["countries:0", "countries:6", "countries:6"]);
  expect(navigations).toEqual([]);
  expect(posts).toBe(cover === "none" ? 2 : 1);
  expect(uploads).toBe(cover === "none" ? 0 : cover === "retry" ? 2 : 1);
});
}

test("remote traveler suggestions discard stale pages and handle Escape, retry and pagination", async ({ page }) => {
  await setup(page);
  const calls: string[] = [];
  let releaseOld!: () => void;
  const oldResponse = new Promise<void>(resolve => { releaseOld = resolve; });
  let fail = true;
  await page.route("**/test-api/me/travelers?*", async route => {
    const params = new URL(route.request().url()).searchParams;
    const q = params.get("q")!;
    calls.push(params.toString());
    if (q === "old") await oldResponse;
    if (q === "err" && fail) return route.fulfill({status:400,json:{}});
    const username = params.has("after") ? "camille2" : q === "cam" ? "camille" : q;
    return route.fulfill({json:{
      items: q === "vide" ? [] : [{username,avatarUrl: params.has("after") ? "/country-flags/jp.svg" : "/missing-avatar.jpg"}],
      nextAfter: username === "camille" ? username : null,
    }});
  });
  await page.goto("/");
  const input = page.getByLabel("Rechercher un voyageur");
  await input.fill("ca");
  await input.fill("old");
  await expect.poll(() => calls).toEqual(["q=old"]);
  await input.fill("camx");
  await input.fill(" CAM ");
  const first = page.getByRole("option",{name:"@camille",exact:true});
  await expect(first).toBeVisible();
  releaseOld();
  await expect(first).toContainText("CA");
  await page.getByText("Résultats suivants",{exact:true}).click();
  await expect(page.getByRole("option",{name:"@camille2"})).toBeVisible();
  await expect(page.getByRole("option",{name:"@camille2"}).locator("img")).toHaveAttribute("src","/country-flags/jp.svg");
  await expect(first).toBeVisible();
  expect(calls).toEqual(["q=old","q=cam","q=cam&after=camille"]);
  await input.focus();
  await input.press("Escape");
  await expect(page.getByRole("listbox")).toBeHidden();
  await input.press("Enter");
  await expect(input).toBeFocused();
  await expect(page).toHaveURL(/\/$/);
  await expect(page.getByRole("listbox")).toBeHidden();
  await input.fill("vide");
  await expect(page.getByText("Aucun voyageur trouvé.")).toBeVisible();
  await input.fill("err");
  await expect(page.getByText("La recherche a échoué.")).toBeVisible();
  fail = false;
  await page.getByRole("listbox").getByText("Réessayer",{exact:true}).click();
  await expect(page.getByRole("option",{name:"@err"})).toBeVisible();
});
