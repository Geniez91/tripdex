import { Inject, Injectable } from '@nestjs/common';
import type { ICityMapResponseDto } from './dto/city-map-response.dto.js';
import type { ICityResponseDto } from './dto/city-response.dto.js';
import { CityMapMapper } from './mappers/city-map.mapper.js';
import { cityMapTierFor } from './types/city-map-tiers.js';
import { CityMapper } from './mappers/city.mapper.js';
import {
  CITY_REPOSITORY,
  type ICityRepositoryPort,
} from './types/city-repository.port.js';

@Injectable()
export class CitiesService {
  constructor(
    @Inject(CITY_REPOSITORY) private readonly cities: ICityRepositoryPort,
  ) {}

  async listForMap(countryId?: string): Promise<ICityMapResponseDto[]> {
    const cities = await this.cities.findAllForMap(countryId);
    return cities.map((city) => CityMapMapper.toResponse(city, cityMapTierFor(city.id)));
  }

  async list(countryId?: string, query?: string): Promise<ICityResponseDto[]> {
    const normalizedQuery = query?.trim();
    const cities = countryId
      ? normalizedQuery
        ? await this.cities.findAllByCountryAndQuery(countryId, normalizedQuery)
        : await this.cities.findAllForCountry(countryId)
      : await this.cities.findAll(normalizedQuery);
    return cities.map((city) => CityMapper.toResponse(city));
  }
}
