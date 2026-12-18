export type TCityMapTier = "major" | "regional" | "local";

export interface ICityMapResponse {
  id: string;
  countryId: string;
  name: string;
  slug: string;
  latitude: number;
  longitude: number;
  mapTier: TCityMapTier;
}

export interface ICityMapFeatureProperties {
  id: string;
  countryId: string;
  name: string;
  slug: string;
  mapTier: TCityMapTier;
}
