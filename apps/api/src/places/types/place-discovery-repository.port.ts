import type {
  IPlaceCityDiscoveryScope,
  IPlaceDiscoveryScope,
} from './place-discovery.js';

export const PLACE_DISCOVERY_REPOSITORY = Symbol('PLACE_DISCOVERY_REPOSITORY');

export interface IPlaceDiscoveryRepositoryPort {
  findCountryScope(countryId: string): Promise<IPlaceDiscoveryScope | null>;
  findCityScope(cityId: string): Promise<IPlaceCityDiscoveryScope | null>;
}
