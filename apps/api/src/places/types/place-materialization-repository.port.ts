import type {
  ICanonicalCountry,
  IPlaceMaterializationCreateInput,
  IProviderPlaceMapping,
} from './place-materialization.js';

export const PLACE_MATERIALIZATION_REPOSITORY = Symbol('PLACE_MATERIALIZATION_REPOSITORY');

export interface IPlaceMaterializationRepositoryPort {
  findCountry(countryId: string): Promise<ICanonicalCountry | null>;
  findCountryByIso2(iso2: string): Promise<ICanonicalCountry | null>;
  findProviderMapping(provider: string, externalId: string): Promise<IProviderPlaceMapping | null>;
  createWithMapping(input: IPlaceMaterializationCreateInput): Promise<IProviderPlaceMapping>;
}
