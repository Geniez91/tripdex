import { Injectable } from '@nestjs/common';
import { DatabaseService } from '../prisma/database.service.js';
import type { IPlaceDiscoveryRepositoryPort } from './types/place-discovery-repository.port.js';
import type {
  IPlaceCityDiscoveryScope,
  IPlaceDiscoveryScope,
} from './types/place-discovery.js';

@Injectable()
export class PlaceDiscoveryRepository implements IPlaceDiscoveryRepositoryPort {
  constructor(private readonly database: DatabaseService) {}

  async findCountryScope(countryId: string): Promise<IPlaceDiscoveryScope | null> {
    const country = await this.database.client.orm.public.Country.where({ id: countryId })
      .select('id', 'iso2')
      .first();
    if (!country) return null;
    return {
      countryId: country.id,
      countryIso2: country.iso2,
      cityId: null,
      latitude: null,
      longitude: null,
    };
  }

  async findCityScope(cityId: string): Promise<IPlaceCityDiscoveryScope | null> {
    const city = await this.database.client.orm.public.City.where({ id: cityId })
      .select('id', 'countryId', 'latitude', 'longitude')
      .first();
    if (!city) return null;
    const country = await this.database.client.orm.public.Country.where({ id: city.countryId })
      .select('iso2')
      .first();
    if (!country) return null;
    return {
      countryId: city.countryId,
      countryIso2: country.iso2,
      cityId: city.id,
      latitude: city.latitude,
      longitude: city.longitude,
    };
  }
}
