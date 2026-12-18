import cityMapTierArtifact from "../../../../../data/city-map-tiers.json" with { type: "json" };
import type { TCityMapTier } from "./city-map-tier.js";

function isCityMapTier(value: string): value is TCityMapTier {
  return value === "major" || value === "regional" || value === "local";
}

function createCityMapTiersByCityId(
  records: Array<{ cityId: string; tier: string }>,
): ReadonlyMap<string, TCityMapTier> {
  const tiersByCityId = new Map<string, TCityMapTier>();
  for (const record of records) {
    if (!isCityMapTier(record.tier)) {
      throw new Error(`Invalid static city map tier: ${record.cityId}.`);
    }
    if (tiersByCityId.has(record.cityId)) {
      throw new Error(`Duplicate static city map tier: ${record.cityId}.`);
    }
    tiersByCityId.set(record.cityId, record.tier);
  }
  return tiersByCityId;
}

const cityMapTiersByCityId = createCityMapTiersByCityId(
  cityMapTierArtifact.tiers,
);

export function cityMapTierFor(cityId: string): TCityMapTier {
  const tier = cityMapTiersByCityId.get(cityId);
  if (!tier) {
    throw new Error(`Missing static city map tier: ${cityId}.`);
  }
  return tier;
}
