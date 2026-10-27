import { Injectable } from '@nestjs/common';
import { DatabaseService } from '../../prisma/database.service.js';
import type { ICityRecord } from '../types/city-record.js';
import type { ICityRepositoryPort } from '../types/city-repository.port.js';

@Injectable()
export class CityRepository implements ICityRepositoryPort {
  constructor(private readonly database: DatabaseService) {}

  private cityRecords() {
    return this.database.client.orm.public.City.select(
      'id',
      'countryId',
      'name',
      'slug',
      'latitude',
      'longitude',
      'wikidataId',
    );
  }

  async findAllForMap(countryId?: string): Promise<ICityRecord[]> {
    let cities = this.database.client.orm.public.City.select(
      'id',
      'countryId',
      'name',
      'slug',
      'latitude',
      'longitude',
      'wikidataId',
    );
    if (countryId) cities = cities.where({ countryId });
    return await cities.orderBy((city) => city.id.asc()).all();
  }

  async findAll(query?: string): Promise<ICityRecord[]> {
    let cities = this.cityRecords();
    if (query) cities = cities.where((city) => city.name.ilike(`%${query}%`));
    return await cities
      .orderBy((city) => city.name.asc())
      .limit(50)
      .all();
  }

  async findAllForCountry(countryId: string): Promise<ICityRecord[]> {
    return await this.cityRecords()
      .where({ countryId })
      .orderBy((city) => city.name.asc())
      .all();
  }

  async findAllByCountryAndQuery(
    countryId: string,
    query: string,
  ): Promise<ICityRecord[]> {
    return await this.cityRecords()
      .where({ countryId })
      .where((city) => city.name.ilike(`%${query}%`))
      .orderBy((city) => city.name.asc())
      .limit(50)
      .all();
  }
}
