import type {
  ICityResponseDto,
  ICountryResponseDto,
  IPlaceResponseDto,
  ITripResponseDto,
} from '../dto/trip-response.dto.js';
import type {
  ICityRecord,
  ICountryRecord,
  IPlaceRecord,
} from '../types/trip-records.js';
import type { ITripResponseParts } from '../types/trip-response-parts.js';

export class TripMapper {
  static toCountryDto(country: ICountryRecord): ICountryResponseDto {
    return {
      id: country.id,
      iso2: country.iso2,
      iso3: country.iso3,
      name: country.name,
      slug: country.slug,
      continentCode: country.continentCode,
    };
  }

  static toCityDto(city: ICityRecord): ICityResponseDto {
    return {
      id: city.id,
      countryId: city.countryId,
      name: city.name,
      slug: city.slug,
      latitude: city.latitude,
      longitude: city.longitude,
    };
  }

  static toPlaceDto(place: IPlaceRecord): IPlaceResponseDto {
    return {
      id: place.id,
      countryId: place.countryId,
      cityId: place.cityId,
      name: place.name,
      latitude: place.latitude,
      longitude: place.longitude,
      ...(place.image ? { image: place.image } : {}),
    };
  }

  static toResponse(parts: ITripResponseParts): ITripResponseDto {
    const response: ITripResponseDto = {
      id: parts.trip.id,
      title: parts.trip.title,
      startDate: parts.trip.startDate,
      endDate: parts.trip.endDate,
      rating: parts.trip.rating,
      review: parts.trip.review,
      coverStoragePath: parts.trip.coverStoragePath,
      coverUrl: parts.coverUrl,
      visibility: parts.trip.visibility,
      countries: parts.countries.map((country) => ({
        country: this.toCountryDto(country.country),
        position: country.position,
        isRevisit: country.isRevisit,
      })),
      containsRevisit: parts.containsRevisit,
    };
    if (parts.cities) {
      response.cities = parts.cities.map((city) => this.toCityDto(city));
    }
    if (parts.places) {
      response.places = parts.places.map((place) => this.toPlaceDto(place));
    }
    return response;
  }
}
