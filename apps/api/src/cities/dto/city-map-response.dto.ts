import type { TCityMapTier } from '../types/city-map-tier.js';

export interface ICityMapResponseDto {
  id: string;
  countryId: string;
  name: string;
  slug: string;
  latitude: number;
  longitude: number;
  mapTier: TCityMapTier;
}
