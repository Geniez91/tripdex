export type TCityMapTier = "major" | "regional" | "local";

export interface ICityMapTierRecord {
  cityId: string;
  tier: TCityMapTier;
}
