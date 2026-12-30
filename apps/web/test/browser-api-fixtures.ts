import { expect, test as base } from "@playwright/test";
import type { ICountryHistory } from "../app/types/interfaces/country-history";
import type { CommunityCountryExplorer } from "../app/types/interfaces/community-country-explorer";
import type { PersonalProgression } from "../app/types/interfaces/progression";
import type { IInspirationPage } from "../app/types/interfaces/inspiration";
import type { TPreferences } from "../app/types/interfaces/preferences";
import type { INotebookEntry } from "../app/types/interfaces/activity";
import { communityCountries, communityFixture } from "./community-fixtures";

export const emptyNotebook: { items: INotebookEntry[]; nextCursor: string | null } = {
  items: [], nextCursor: null,
};
export const emptyProgression: PersonalProgression = {
  summary: {
    visitedCountries: 0, totalCountries: communityCountries.length,
    worldCompletionPercentage: 0, exploredContinents: 0,
    revisitedCountries: 0, totalRevisits: 0, totalTravelDays: 0,
  },
  continents: [], revisits: [],
  timeline: { countries: [], travelDays: [], yearlyVisits: [] },
};

// Scenario routes registered by specs take precedence over these shared GET fixtures.
const referenceReads = {
  "/countries": communityCountries,
  "/cities": [],
  "/cities/map": [],
  "/community/memories": [],
  "/community/open-contest": null,
  "/community/notebook": emptyNotebook,
  "/me/visited-countries": [],
  "/me/visited-cities": [],
  "/me/trips": [],
  "/me/progression": emptyProgression,
  "/me/dex/personal-collections": { collections: [], nextOffset: null },
  "/me/preferences": { countries: [], cities: [], places: [] } satisfies TPreferences,
  "/me/activity/inspiration/countries": { items: [], hasFriends: false, nextOffset: null } satisfies IInspirationPage,
};

export const test = base.extend({
  page: async ({ page }, use) => {
    const unexpected: string[] = [];
    await page.route(url => url.pathname.startsWith("/test-api/"), async route => {
      const { pathname, searchParams } = new URL(route.request().url());
      const path = pathname.slice("/test-api".length);
      const method = route.request().method();
      if (method === "GET") {
        if (path === "/community/countries" && searchParams.has("year")) {
          return route.fulfill({ json: communityFixture(Number(searchParams.get("year"))) });
        }
        const iso3 = /^\/community\/countries\/([A-Z]{3})$/.exec(path)?.[1];
        if (iso3) {
          const entry = communityFixture(new Date().getUTCFullYear()).countries.find(
            item => item.country.iso3 === iso3,
          );
          if (entry) {
            const body: CommunityCountryExplorer = {
              country: entry.country,
              stats: { travelers: entry.travelers, travelersNow: entry.travelersNow, averageRating: null, ratingCount: 0 },
              recentTrips: [], memory: null,
            };
            return route.fulfill({ json: body });
          }
        }
        const countryId = searchParams.get("countryId");
        if (path === "/me/trips/country-history" && countryId) {
          const body: ICountryHistory = { countryId, visitedCityCount: 0, savedPlaceCount: 0, trips: [] };
          return route.fulfill({ json: body });
        }
        if (Object.hasOwn(referenceReads, path)) {
          return route.fulfill({ json: referenceReads[path as keyof typeof referenceReads] });
        }
      }
      unexpected.push(`${method} ${pathname}`);
      return route.fulfill({ status: 501, json: { message: "Missing browser test fixture" } });
    });
    await use(page);
    expect.soft(unexpected, "Unexpected browser API requests; provide explicit fixtures").toEqual([]);
  },
});
