import type { ICityMapResponseDto } from '../dto/city-map-response.dto.js';
import type { ICityRecord } from '../types/city-record.js';
import type { TCityMapTier } from '../types/city-map-tier.js';

export class CityMapMapper {
  static toResponse(
    city: ICityRecord,
    mapTier: TCityMapTier,
  ): ICityMapResponseDto {
    return {
      id: city.id,
      countryId: city.countryId,
      name: city.name,
      slug: city.slug,
      latitude: city.latitude,
      longitude: city.longitude,
      mapTier,
    };
  }
}
