import type { ICityRecord } from './city-record.js';

export const CITY_REPOSITORY = Symbol('CITY_REPOSITORY');

export interface ICityRepositoryPort {
  findAllForMap(countryId?: string): Promise<ICityRecord[]>;
  findAll(query?: string): Promise<ICityRecord[]>;
  findAllForCountry(countryId: string): Promise<ICityRecord[]>;
  findAllByCountryAndQuery(
    countryId: string,
    query: string,
  ): Promise<ICityRecord[]>;
}
