export type TGeoapifyPlaceDetailsErrorCode =
  | 'missing-details'
  | 'invalid-country';

export interface IProviderPlaceMapping {
  placeId: string;
  countryId: string;
}

export interface ICanonicalCountry {
  id: string;
  iso2: string;
}

export interface IGeoapifyPlaceDetails {
  name: string;
  latitude: number;
  longitude: number;
  countryIso2: string;
  wikidataQid: string | null;
}

export interface IPlaceMaterializationCreateInput {
  provider: 'geoapify';
  externalId: string;
  countryId: string;
  name: string;
  latitude: number;
  longitude: number;
  wikidataQid: string | null;
}
