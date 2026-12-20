import {
  BadRequestException,
  Injectable,
  Logger,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';
import type { ICountryHistoryResponseDto, ICountryHistoryTripDto } from './dto/country-history-response.dto.js';
import type { ICreateTripDto } from './dto/create-trip.dto.js';
import type { ITripVisibilityDto } from './dto/trip-visibility.dto.js';
import type {
  ITripPlaceInputDto,
  ITripPlaceResponseDto,
} from './dto/trip-place.dto.js';
import type {
  ICityResponseDto,
  ICountryResponseDto,
  ITripResponseDto,
} from './dto/trip-response.dto.js';
import type { IVisitedCitiesResponseDto, IVisitedCityResponseDto } from './dto/visited-city-response.dto.js';
import { CityMapper } from '../cities/mappers/city.mapper.js';
import { hasTripStarted, utcToday } from './travel-date.js';
import { TripMapper } from './mappers/trip.mapper.js';
import { TripRepository } from './repositories/trip.repository.js';
import type { IPlaceRecord, ITripRecord } from './types/trip-records.js';
import { TripCoversService } from './trip-covers.service.js';
import { LOGGER_CONTEXT } from '../logger.constants.js';
import { WikimediaPhotoResolver } from '../places/wikimedia-photo.resolver.js';
import type { IPlaceImage } from '../places/types/place-discovery.js';

@Injectable()
export class TripsService {
  private readonly logger = new Logger(LOGGER_CONTEXT.TRIPS_SERVICE);

  constructor(
    private readonly trips: TripRepository,
    private readonly covers: TripCoversService,
    private readonly wikimedia: WikimediaPhotoResolver,
  ) {}

  async create(userId: string, input: ICreateTripDto): Promise<ITripResponseDto> {
    const placeIds = input.placeIds ?? [];
    const countries = await this.trips.findCountries(input.countryIds);
    if (countries.length !== input.countryIds.length) {
      throw new BadRequestException('One or more countries do not exist.');
    }
    const places = await this.trips.findPlaces(placeIds);
    if (places.length !== placeIds.length) {
      throw new BadRequestException('One or more places do not exist.');
    }
    const placeCityIds = places.flatMap((place) =>
      place.cityId ? [place.cityId] : [],
    );
    // Look up canonical Place cities for validation only. The repository writes only input.cityIds.
    const cities = await this.trips.findCities([...new Set([...input.cityIds, ...placeCityIds])]);
    const citiesById = new Map(cities.map((city) => [city.id, city]));
    if (input.cityIds.some((cityId) => !citiesById.has(cityId))) {
      throw new BadRequestException('One or more cities do not exist.');
    }
    const selectedCountryIds = new Set(input.countryIds);
    if (
      input.cityIds.some(
        (cityId) => !selectedCountryIds.has(citiesById.get(cityId)!.countryId),
      )
    ) {
      throw new BadRequestException(
        'Each city must belong to a selected country.',
      );
    }
    if (places.some((place) => !selectedCountryIds.has(place.countryId))) {
      throw new BadRequestException(
        'Each place must belong to a selected country.',
      );
    }
    if (
      places.some((place) => {
        if (!place.cityId) return false;
        return citiesById.get(place.cityId)?.countryId !== place.countryId;
      })
    ) {
      throw new BadRequestException('Each place city must belong to its country.');
    }

    const trip = await this.trips.create(userId, input);
    this.logger.log('Trip created.');
    return this.toResponse(userId, trip, true);
  }

  async journal(userId: string, today = utcToday()): Promise<ITripResponseDto[]> {
    const trips = await this.trips.listByUser(userId);
    return Promise.all(
      trips.map((trip) => this.toResponse(userId, trip, false, today)),
    );
  }

  async detail(userId: string, tripId: string): Promise<ITripResponseDto> {
    const trip = await this.ownedTrip(userId, tripId);
    return this.toResponse(userId, trip, true);
  }

  async updateVisibility(
    userId: string,
    tripId: string,
    input: ITripVisibilityDto,
  ): Promise<ITripVisibilityDto> {
    const updated = await this.trips.updateVisibility(userId, tripId, input.visibility);
    if (!updated) throw new NotFoundException('Trip not found.');
    this.logger.log('Trip visibility saved.');
    return { visibility: input.visibility };
  }

  async addCity(userId: string, tripId: string, cityId: string): Promise<ICityResponseDto> {
    const result = await this.trips.addCity(userId, tripId, cityId);
    if (result === 'trip-not-found') throw new NotFoundException('Trip not found.');
    if (result === 'city-not-found') throw new NotFoundException('City not found.');
    if (result === 'outside-trip') {
      throw new UnprocessableEntityException('The City must belong to a Trip country.');
    }
    return TripMapper.toCityDto(result);
  }

  async addPlace(
    userId: string,
    tripId: string,
    input: ITripPlaceInputDto,
  ): Promise<ITripPlaceResponseDto> {
    const trip = await this.ownedTrip(userId, tripId);
    const [place] = await this.trips.findPlaces([input.placeId]);
    if (!place) throw new NotFoundException('Place not found.');

    const countryLinks = await this.trips.findCountryLinks(trip.id);
    if (!countryLinks.some((link) => link.countryId === place.countryId)) {
      throw new UnprocessableEntityException(
        'The Place must belong to a Trip country.',
      );
    }

    if (place.cityId) {
      const [city] = await this.trips.findCities([place.cityId]);
      if (!city || city.countryId !== place.countryId) {
        throw new UnprocessableEntityException(
          'Each Place City must belong to its Country.',
        );
      }
    }

    await this.trips.addPlace(trip.id, place.id);
    return { placeId: place.id };
  }

  async removePlace(
    userId: string,
    tripId: string,
    placeId: string,
  ): Promise<ITripPlaceResponseDto> {
    const trip = await this.ownedTrip(userId, tripId);
    await this.trips.removePlace(trip.id, placeId, userId);
    return { placeId };
  }

  async visitedCountries(userId: string): Promise<ICountryResponseDto[]> {
    const countries = await this.trips.findVisitedCountries(userId);
    return countries.map((country) => TripMapper.toCountryDto(country));
  }

  async countryHistory(userId: string, countryId: string): Promise<ICountryHistoryResponseDto> {
    const rows = await this.trips.countryHistory(userId, countryId);
    const trips = new Map<string, ICountryHistoryTripDto>();
    const coverPaths = new Map<string, string>();
    const visitedCities = new Set<string>();
    for (const row of rows) {
      let trip = trips.get(row.tripId);
      if (!trip) {
        trip = {
          id: row.tripId,
          title: row.title,
          startDate: row.startDate,
          endDate: row.endDate,
          rating: row.rating,
          coverUrl: null,
          cities: [],
        };
        trips.set(trip.id, trip);
        if (row.coverStoragePath) coverPaths.set(trip.id, row.coverStoragePath);
      }
      if (row.cityId !== null && row.cityName !== null) {
        trip.cities.push({ id: row.cityId, name: row.cityName });
        visitedCities.add(row.cityId);
      }
    }
    const covers = [...coverPaths];
    const batchSize = 4;
    for (let offset = 0; offset < covers.length; offset += batchSize) {
      await Promise.all(covers.slice(offset, offset + batchSize).map(async ([tripId, path]) => {
        const trip = trips.get(tripId);
        if (trip) trip.coverUrl = await this.covers.readUrl(userId, tripId, path);
      }));
    }
    return {
      countryId,
      trips: [...trips.values()],
      visitedCityCount: visitedCities.size,
      savedPlaceCount: rows[0]?.savedPlaceCount ?? 0,
    };
  }

  async visitedCities(
    userId: string,
    countryId: string,
  ): Promise<IVisitedCitiesResponseDto> {
    const visitedCities = await this.trips.findVisitedCities(userId, countryId);
    const qids = [...new Set(visitedCities.flatMap((city) => city.wikidataId ? [city.wikidataId] : []))];
    let images = new Map<string, IPlaceImage>();
    try {
      images = await this.wikimedia.resolve(qids);
    } catch {
      images = new Map();
    }
    const response: IVisitedCityResponseDto[] = visitedCities.map((city) => ({
      cityId: city.cityId,
      visitCount: city.visitCount,
      city: CityMapper.toResponse(city),
      ...(city.wikidataId && images.get(city.wikidataId)
        ? { image: images.get(city.wikidataId) }
        : {}),
    }));
    return { countryId, visitedCities: response };
  }

  private async ownedTrip(userId: string, tripId: string): Promise<ITripRecord> {
    const trip = await this.trips.findOwned(userId, tripId);
    if (!trip) throw new NotFoundException('Trip not found.');
    return trip;
  }

  private async toResponse(
    userId: string,
    trip: ITripRecord,
    includeCities: boolean,
    today = utcToday(),
  ): Promise<ITripResponseDto> {
    const countryLinks = await this.trips.findCountryLinks(trip.id);
    const countryIds = countryLinks.map((link) => link.countryId);
    const countries = await this.trips.findCountries(countryIds);
    const countriesById = new Map(
      countries.map((country) => [country.id, country]),
    );
    const revisitedCountryIds = new Set(
      hasTripStarted(trip.startDate, today)
        ? await this.trips.findRevisitedCountryIds(userId, trip.startDate, countryIds)
        : [],
    );
    const tripCountries = countryLinks.map((link) => {
      const country = countriesById.get(link.countryId);
      if (!country) {
        throw new Error('Trip country relation refers to a missing country.');
      }
      return {
        country,
        position: link.position,
        isRevisit: revisitedCountryIds.has(link.countryId),
      };
    });
    const cityIds = includeCities ? await this.trips.findCityIds(trip.id) : [];
    const cities = includeCities
      ? await this.trips.findCities(cityIds)
      : undefined;
    const placeIds = includeCities
      ? await this.trips.findPlaceIds(trip.id)
      : [];
    const places = includeCities
      ? await this.trips.findPlaces(placeIds)
      : undefined;
    const placesWithImages = places ? await this.enrichPlaceImages(places) : undefined;

    return TripMapper.toResponse({
      trip,
      countries: tripCountries,
      cities,
      places: placesWithImages,
      coverUrl: await this.covers.readUrl(
        userId,
        trip.id,
        trip.coverStoragePath,
      ),
      containsRevisit: tripCountries.some((country) => country.isRevisit),
    });
  }

  private async enrichPlaceImages(places: IPlaceRecord[]): Promise<IPlaceRecord[]> {
    const mappings = await this.trips.findPlaceProviderMappings(
      places.map((place) => place.id),
      'wikidata',
    );
    const qids = [...new Set(mappings.map((mapping) => mapping.externalId))];
    let images: Map<string, IPlaceImage> = new Map();
    try {
      images = await this.wikimedia.resolve(qids);
    } catch {
      images = new Map();
    }
    const imagesByPlace = new Map(
      mappings.flatMap((mapping) => {
        const image = images.get(mapping.externalId);
        return image ? [[mapping.placeId, image] as const] : [];
      }),
    );
    return places.map((place) => {
      const image = imagesByPlace.get(place.id);
      return image ? { ...place, image } : place;
    });
  }
}
