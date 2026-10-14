import type { EPlaceDiscoveryGroup } from '../types/place-discovery.js';

export interface IPlaceCandidateResponseDto {
  provider: 'geoapify';
  externalId: string;
  name: string;
  latitude: number;
  longitude: number;
  countryId: string;
  requestedCityId: string | null;
  groups: EPlaceDiscoveryGroup[];
  address: string | null;
}

export interface IPlaceDiscoveryCandidateResponseDto {
  provider: 'geoapify';
  externalId: string;
  name: string;
  latitude: number;
  longitude: number;
  countryId: string;
  requestedCityId: string;
  groups: EPlaceDiscoveryGroup[];
  address: string | null;
}

export type TPlaceDiscoveryGroupsResponseDto = Partial<Record<
  EPlaceDiscoveryGroup,
  IPlaceDiscoveryCandidateResponseDto[]
>>;

export interface IPlaceDiscoveryResponseDto {
  groups: TPlaceDiscoveryGroupsResponseDto;
  unavailableGroups: EPlaceDiscoveryGroup[];
}
