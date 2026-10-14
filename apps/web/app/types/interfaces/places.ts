export type TPlaceDiscoveryGroup = "sights-landmarks" | "culture-museums" | "nature-parks" | "heritage";

export interface IPlaceDiscoveryCandidate {
  provider: "geoapify";
  externalId: string;
  name: string;
  address: string | null;
  description?: string;
  image?: {
    thumbnailUrl: string;
    attributionUrl: string;
    attributionText: string;
  };
}

export interface IPlaceDiscoveryResponse {
  groups: Partial<Record<TPlaceDiscoveryGroup, IPlaceDiscoveryCandidate[]>>;
  unavailableGroups: TPlaceDiscoveryGroup[];
}

export interface IPlaceMaterializationInput {
  provider: "geoapify";
  externalId: string;
  expectedCountryId: string;
}

export interface IPlaceMaterializationResponse { placeId: string; }
