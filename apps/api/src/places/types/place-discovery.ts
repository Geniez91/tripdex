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

export interface IPlaceCityDiscoveryScope extends IPlaceDiscoveryScope {
  cityId: string;
  latitude: number;
  longitude: number;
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

export interface IPlaceDiscoveryCandidate {
  provider: 'geoapify';
  externalId: string;
  name: string;
  latitude: number;
  longitude: number;
  countryId: string;
  requestedCityId: string;
  groups: EPlaceDiscoveryGroup[];
  address: string | null;
  wikidataQid?: string;
  image?: IPlaceImage;
  description?: string;
}

export interface IPlaceImage {
  thumbnailUrl: string;
  attributionUrl: string;
  attributionText: string;
}

export interface IPlaceEnrichment {
  image?: IPlaceImage;
  description?: string;
}

export type TGeoapifyFailureClass =
  | 'configuration'
  | 'timeout'
  | 'network'
  | 'provider-http'
  | 'invalid-json'
  | 'invalid-payload';

export interface IGeoapifyPlacesResponse {
  features: unknown[];
}
