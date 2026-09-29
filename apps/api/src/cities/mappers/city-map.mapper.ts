import type { ICityMapResponseDto } from '../dto/city-map-response.dto.js';
import type { ICityRecord } from '../types/city-record.js';

export class CityMapMapper {
  static toResponse(city: ICityRecord): ICityMapResponseDto {
    return {
      id: city.id,
      countryId: city.countryId,
      name: city.name,
      slug: city.slug,
      latitude: city.latitude,
      longitude: city.longitude,
    };
  }
}
