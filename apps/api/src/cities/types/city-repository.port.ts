import type { ICityRecord } from './city-record.js';

export const CITY_REPOSITORY = Symbol('CITY_REPOSITORY');

export interface ICityRepositoryPort {
  findAllForMap(countryId?: string): Promise<ICityRecord[]>;
  findAll(countryId?: string, query?: string): Promise<ICityRecord[]>;
}
