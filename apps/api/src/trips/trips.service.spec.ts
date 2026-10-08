import { BadRequestException } from '@nestjs/common';
import { jest } from '@jest/globals';
import { Test } from '@nestjs/testing';
import { TripCoversService } from './trip-covers.service.js';
import { TripRepository } from './repositories/trip.repository.js';
import { TripsService } from './trips.service.js';

describe('TripsService places', () => {
  const country = {
    id: 'country-es',
    iso2: 'ES',
    iso3: 'ESP',
    name: 'Spain',
    slug: 'spain',
    continentCode: 'EU',
  };
  const city = {
    id: 'city-barcelona',
    countryId: country.id,
    name: 'Barcelona',
    slug: 'barcelona',
    latitude: 41.3874,
    longitude: 2.1686,
  };
  const place = {
    id: 'place-sagrada',
    countryId: country.id,
    cityId: city.id,
    name: 'Sagrada Familia',
    latitude: 41.4036,
    longitude: 2.1744,
  };
  const trips = {
    findCountries: jest.fn(),
    findPlaces: jest.fn(),
    findCities: jest.fn(),
    create: jest.fn(),
    findCountryLinks: jest.fn(),
    findRevisitedCountryIds: jest.fn(),
    findCityIds: jest.fn(),
    findPlaceIds: jest.fn(),
  };
  const covers = { readUrl: jest.fn() };
  let service: TripsService;

  beforeAll(async () => {
    const module = await Test.createTestingModule({
      providers: [
        TripsService,
        { provide: TripRepository, useValue: trips },
        { provide: TripCoversService, useValue: covers },
      ],
    }).compile();
    service = module.get(TripsService);
  });

  beforeEach(() => {
    jest.clearAllMocks();
    trips.findCountries.mockResolvedValue([country]);
    trips.findPlaces.mockImplementation(async (ids: string[]) =>
      ids.includes(place.id) ? [place] : [],
    );
    trips.findCities.mockImplementation(async (ids: string[]) =>
      ids.includes(city.id) ? [city] : [],
    );
    trips.create.mockResolvedValue({
      id: 'trip-spain',
      title: 'Spain 2026',
      startDate: '2026-04-01T00:00:00.000Z',
      endDate: null,
      rating: null,
      review: null,
      coverStoragePath: null,
      visibility: 'private',
    });
    trips.findCountryLinks.mockResolvedValue([
      { tripId: 'trip-spain', countryId: country.id, position: 0 },
    ]);
    trips.findRevisitedCountryIds.mockResolvedValue([]);
    trips.findCityIds.mockResolvedValue([]);
    trips.findPlaceIds.mockResolvedValue([place.id]);
    covers.readUrl.mockResolvedValue(null);
  });

  const input = {
    title: 'Spain 2026',
    startDate: '2026-04-01T00:00:00.000Z',
    endDate: null,
    countryIds: [country.id],
    cityIds: [],
    placeIds: [place.id],
    rating: null,
    review: null,
    visibility: 'private' as const,
  };

  it('records a canonical Place without inferring a TripCity and returns it to the owner', async () => {
    const result = await service.create('owner', input);

    expect(trips.create).toHaveBeenCalledWith('owner', input);
    expect(trips.findCityIds).toHaveBeenCalledWith('trip-spain');
    expect(result.cities).toEqual([]);
    expect(result.places).toEqual([place]);
  });

  it('rejects an unknown Place before writing the Trip', async () => {
    trips.findPlaces.mockResolvedValue([]);

    await expect(service.create('owner', input)).rejects.toThrow(
      new BadRequestException('One or more places do not exist.'),
    );
    expect(trips.create).not.toHaveBeenCalled();
  });

  it('rejects a Place outside the selected Trip countries before writing', async () => {
    trips.findPlaces.mockResolvedValue([{ ...place, countryId: 'country-fr' }]);

    await expect(service.create('owner', input)).rejects.toThrow(
      new BadRequestException('Each place must belong to a selected country.'),
    );
    expect(trips.create).not.toHaveBeenCalled();
  });

  it('rejects a Place whose City does not belong to its Country before writing', async () => {
    trips.findCities.mockImplementation(async (ids: string[]) =>
      ids.includes(city.id) ? [{ ...city, countryId: 'country-fr' }] : [],
    );

    await expect(service.create('owner', input)).rejects.toThrow(
      new BadRequestException('Each place city must belong to its country.'),
    );
    expect(trips.create).not.toHaveBeenCalled();
  });
});
