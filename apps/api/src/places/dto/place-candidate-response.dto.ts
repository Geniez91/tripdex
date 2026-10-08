import type { EPlaceDiscoveryGroup } from '../types/place-discovery.js';

export interface IPlaceCandidateResponseDto {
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
