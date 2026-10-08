export enum EPlaceDiscoveryGroup {
  SIGHTS_LANDMARKS = 'sights-landmarks',
  CULTURE_MUSEUMS = 'culture-museums',
  NATURE_PARKS = 'nature-parks',
  HERITAGE = 'heritage',
}

export interface IPlaceDiscoveryScope {
  countryId: string;
  countryIso2: string;
  cityId: string | null;
  latitude: number | null;
  longitude: number | null;
}

export interface IPlaceCandidate {
  provider: 'geoapify';
  externalId: string;
  name: string;
  latitude: number;
  longitude: number;
  countryId: string;
  cityId: string | null;
  groups: EPlaceDiscoveryGroup[];
  address: string | null;
}

export interface IGeoapifyPlacesResponse {
  features: unknown[];
}
