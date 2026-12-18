import type { IPlaceImage } from '../../places/types/place-discovery.js';

export interface ITripRecord {
  id: string;
  title: string;
  startDate: string;
  endDate: string | null;
  rating: number | null;
  review: string | null;
  coverStoragePath: string | null;
  visibility: 'public' | 'friends' | 'private';
}

export interface ICountryRecord {
  id: string;
  iso2: string;
  iso3: string;
  name: string;
  slug: string;
  continentCode: string;
}

export interface ICityRecord {
  id: string;
  countryId: string;
  name: string;
  slug: string;
  latitude: number;
  longitude: number;
}

export interface IPlaceRecord {
  id: string;
  countryId: string;
  cityId: string | null;
  name: string;
  latitude: number;
  longitude: number;
  image?: IPlaceImage;
}

export interface IPlaceProviderMappingRecord {
  placeId: string;
  externalId: string;
}

export interface ITripCountryLink {
  countryId: string;
  tripId: string;
  position: number;
}

export interface ITripOwnershipRecord {
  id: string;
  userId: string;
  startDate: string;
}
