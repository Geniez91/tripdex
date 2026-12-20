import {
  BadRequestException,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { jest } from '@jest/globals';
import { Test } from '@nestjs/testing';
import { TripCoversService } from './trip-covers.service.js';
import { TripRepository } from './repositories/trip.repository.js';
import { TripsService } from './trips.service.js';
import { WikimediaPhotoResolver } from '../places/wikimedia-photo.resolver.js';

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
    findCountries: jest.fn<TripRepository['findCountries']>(),
    findPlaces: jest.fn<TripRepository['findPlaces']>(),
    findPlaceProviderMappings: jest.fn<TripRepository['findPlaceProviderMappings']>(),
    findCities: jest.fn<TripRepository['findCities']>(),
    create: jest.fn<TripRepository['create']>(),
    findCountryLinks: jest.fn<TripRepository['findCountryLinks']>(),
    findRevisitedCountryIds: jest.fn<TripRepository['findRevisitedCountryIds']>(),
    findCityIds: jest.fn<TripRepository['findCityIds']>(),
    findPlaceIds: jest.fn<TripRepository['findPlaceIds']>(),
    listByUser: jest.fn<TripRepository['listByUser']>(),
    findOwned: jest.fn<TripRepository['findOwned']>(),
    updateVisibility: jest.fn<TripRepository['updateVisibility']>(),
    findVisitedCities: jest.fn<TripRepository['findVisitedCities']>(),
    countryHistory: jest.fn<TripRepository['countryHistory']>(),
    addCity: jest.fn<TripRepository['addCity']>(),
    addPlace: jest.fn<TripRepository['addPlace']>(),
    removePlace: jest.fn<TripRepository['removePlace']>(),
  };
  const covers = { readUrl: jest.fn<TripCoversService['readUrl']>() };
  const wikimedia = { resolve: jest.fn<WikimediaPhotoResolver['resolve']>() };
  let service: TripsService;

  beforeAll(async () => {
    const module = await Test.createTestingModule({
      providers: [
        TripsService,
        { provide: TripRepository, useValue: trips },
        { provide: TripCoversService, useValue: covers },
        { provide: WikimediaPhotoResolver, useValue: wikimedia },
      ],
    }).compile();
    service = module.get(TripsService);
  });

  it('returns 404 when no trip belongs to the authenticated owner', async () => {
    trips.updateVisibility.mockResolvedValueOnce(false);

    await expect(service.updateVisibility('owner', 'other-trip', { visibility: 'public' }))
      .rejects.toBeInstanceOf(NotFoundException);
    expect(trips.updateVisibility).toHaveBeenLastCalledWith('owner', 'other-trip', 'public');
  });

  it('groups Country history by Trip and deduplicates cities across repeat visits', async () => {
    const row = {
      tripId: 'recent', title: 'Recent', startDate: '2026-04-01',
      endDate: null, rating: 4.5, coverStoragePath: 'owner/recent/cover.jpg', cityId: city.id, cityName: city.name, savedPlaceCount: 1,
    };
    trips.countryHistory.mockResolvedValue([
      row,
      { ...row, cityId: 'other-city', cityName: 'Other city' },
      { ...row, tripId: 'repeat', coverStoragePath: 'owner/repeat/cover.jpg' },
      { ...row, tripId: 'legacy', coverStoragePath: null, cityId: null, cityName: null },
    ]);
    const coverUrl = 'https://example.test/signed-cover.jpg';
    covers.readUrl.mockResolvedValueOnce(coverUrl).mockResolvedValueOnce(null);
    const result = await service.countryHistory('owner', country.id);
    expect(trips.countryHistory).toHaveBeenCalledWith('owner', country.id);
    expect(covers.readUrl.mock.calls).toEqual([
      ['owner', 'recent', 'owner/recent/cover.jpg'],
      ['owner', 'repeat', 'owner/repeat/cover.jpg'],
    ]);
    expect(result.trips.map((trip) => trip.coverUrl)).toEqual([coverUrl, null, null]);
    for (const trip of result.trips) expect(trip).not.toHaveProperty('coverStoragePath');
    expect(result).toMatchObject({ visitedCityCount: 2, savedPlaceCount: 1 });
    expect(result.trips.map(({ id, cities }) => [id, cities.map((item) => item.id)])).toEqual([
      ['recent', [city.id, 'other-city']], ['repeat', [city.id]], ['legacy', []],
    ]);
    trips.countryHistory.mockResolvedValue([]);
    await expect(service.countryHistory('owner', 'other-country')).resolves.toEqual({
      countryId: 'other-country', visitedCityCount: 0, savedPlaceCount: 0, trips: [],
    });
  });

  it('returns the associated City and reads it back from persisted TripCity ids', async () => {
    trips.findCityIds.mockReturnValue(Promise.resolve([]));
    expect((await service.detail('owner', 'trip-a')).cities).toEqual([]);
    trips.addCity.mockImplementation(async () => {
      trips.findCityIds.mockReturnValue(Promise.resolve([city.id]));
      return city;
    });

    wikimedia.resolve.mockClear();
    const saved = await service.addCity('owner', 'trip-a', city.id);
    expect(trips.addCity).toHaveBeenCalledWith('owner', 'trip-a', city.id);
    expect(saved).toMatchObject(city);
    expect(wikimedia.resolve).not.toHaveBeenCalled();
    expect((await service.detail('owner', 'trip-a')).cities).toEqual([saved]);
  });

  it.each([
    ['trip-not-found', NotFoundException],
    ['city-not-found', NotFoundException],
    ['outside-trip', UnprocessableEntityException],
  ] as const)('maps repository outcome %s to the journal HTTP exception', async (result, exception) => {
    trips.addCity.mockResolvedValue(result);
    await expect(service.addCity('owner', 'trip-a', city.id)).rejects.toBeInstanceOf(exception);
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
    trips.findPlaceProviderMappings.mockResolvedValue([]);
    trips.findOwned.mockResolvedValue({
      id: 'trip-spain',
      title: 'Spain 2026',
      startDate: '2026-04-01T00:00:00.000Z',
      endDate: null,
      rating: null,
      review: null,
      coverStoragePath: null,
      visibility: 'private',
    });
    covers.readUrl.mockResolvedValue(null);
    wikimedia.resolve.mockResolvedValue(new Map());
    trips.findVisitedCities.mockResolvedValue([]);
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

  it('enriches explicit visited cities from persisted QIDs in one deduplicated batch', async () => {
    const image = {
      thumbnailUrl: 'https://upload.wikimedia.org/miami.jpg',
      attributionUrl: 'https://commons.wikimedia.org/wiki/File:Miami.jpg',
      attributionText: 'Author - CC BY-SA 4.0',
    };
    trips.findVisitedCities.mockResolvedValue([
      { ...city, cityId: city.id, visitCount: 2, wikidataId: 'Q8652' },
      { ...city, id: 'city-other', cityId: 'city-other', name: 'Other', visitCount: 1, wikidataId: 'Q8652' },
      { ...city, id: 'city-no-qid', cityId: 'city-no-qid', name: 'No QID', visitCount: 1, wikidataId: null },
    ]);
    wikimedia.resolve.mockResolvedValue(new Map([['Q8652', image]]));

    const result = await service.visitedCities('owner', country.id);

    expect(trips.findVisitedCities).toHaveBeenCalledWith('owner', country.id);
    expect(wikimedia.resolve).toHaveBeenCalledTimes(1);
    expect(wikimedia.resolve).toHaveBeenCalledWith(['Q8652']);
    expect(result.visitedCities).toMatchObject([
      { cityId: city.id, visitCount: 2, city: { wikidataId: 'Q8652' }, image },
      { cityId: 'city-other', visitCount: 1, image },
      { cityId: 'city-no-qid', visitCount: 1, city: { wikidataId: null } },
    ]);
    expect(result.visitedCities[2]).not.toHaveProperty('image');
  });

  it('keeps every explicit visit when Wikimedia has no image or fails', async () => {
    trips.findVisitedCities.mockResolvedValue([
      { ...city, cityId: city.id, visitCount: 1, wikidataId: 'Q8652' },
    ]);

    const missing = await service.visitedCities('owner', country.id);
    expect(missing.visitedCities).toHaveLength(1);
    expect(missing.visitedCities[0]).not.toHaveProperty('image');

    wikimedia.resolve.mockRejectedValue(new Error('Wikimedia unavailable'));
    const unavailable = await service.visitedCities('owner', country.id);
    expect(unavailable.visitedCities).toHaveLength(1);
    expect(unavailable.visitedCities[0]).not.toHaveProperty('image');
  });

  it('keeps a future Trip in the Journal without marking it a revisit', async () => {
    const future = {
      id: 'future', title: 'Future', startDate: '2026-11-13', endDate: null,
      rating: null, review: null, coverStoragePath: null, visibility: 'private' as const,
    };
    trips.listByUser.mockResolvedValue([future]);
    const journal = await service.journal('owner', '2026-11-12');
    expect(journal).toEqual([expect.objectContaining({
      id: 'future', visibility: 'private', containsRevisit: false,
    })]);
    expect(trips.findRevisitedCountryIds).not.toHaveBeenCalled();
  });

  it('records a canonical Place without inferring a TripCity and returns it to the owner', async () => {
    const result = await service.create('owner', input);

    expect(trips.create).toHaveBeenCalledWith('owner', input);
    expect(trips.findCityIds).toHaveBeenCalledWith('trip-spain');
    expect(result.cities).toEqual([]);
    expect(result.places).toEqual([place]);
  });

  it('enriches Trip Places from persisted Wikidata mappings in one deduplicated resolution', async () => {
    const image = {
      thumbnailUrl: 'https://upload.wikimedia.org/thumb.jpg',
      attributionUrl: 'https://commons.wikimedia.org/wiki/File:Example.jpg',
      attributionText: 'Author - CC BY-SA 4.0',
    };
    trips.findPlaceProviderMappings.mockResolvedValue([
      { placeId: place.id, externalId: 'Q48435' },
      { placeId: 'place-other', externalId: 'Q48435' },
    ]);
    wikimedia.resolve.mockResolvedValue(new Map([['Q48435', image]]));
    trips.findPlaces.mockResolvedValue([place, { ...place, id: 'place-other', name: 'Other place' }]);

    const result = await service.detail('owner', 'trip-spain');

    expect(trips.findPlaceProviderMappings).toHaveBeenCalledWith(['place-sagrada', 'place-other'], 'wikidata');
    expect(wikimedia.resolve).toHaveBeenCalledWith(['Q48435']);
    expect(result.places).toEqual([
      { ...place, image },
      { ...place, id: 'place-other', name: 'Other place', image },
    ]);
  });

  it('keeps Trip detail available when Wikimedia resolution fails', async () => {
    trips.findPlaceProviderMappings.mockResolvedValue([{ placeId: place.id, externalId: 'Q48435' }]);
    wikimedia.resolve.mockRejectedValue(new Error('Wikimedia unavailable'));

    await expect(service.detail('owner', 'trip-spain')).resolves.toMatchObject({ places: [place] });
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

  it('adds a Place in a Trip Country idempotently without inferring a TripCity', async () => {
    const result = await service.addPlace('owner', 'trip-spain', {
      placeId: place.id,
    });

    expect(result).toEqual({ placeId: place.id });
    expect(trips.addPlace).toHaveBeenCalledWith('trip-spain', place.id);
    expect(trips.findCityIds).not.toHaveBeenCalled();
  });

  it('delegates repeated add retries to the composite TripPlace persistence operation', async () => {
    await Promise.all([
      service.addPlace('owner', 'trip-spain', { placeId: place.id }),
      service.addPlace('owner', 'trip-spain', { placeId: place.id }),
    ]);

    expect(trips.addPlace).toHaveBeenCalledTimes(2);
    expect(trips.addPlace).toHaveBeenNthCalledWith(
      1,
      'trip-spain',
      place.id,
    );
    expect(trips.addPlace).toHaveBeenNthCalledWith(
      2,
      'trip-spain',
      place.id,
    );
  });

  it('accepts a Place with no canonical City', async () => {
    trips.findPlaces.mockResolvedValueOnce([{ ...place, cityId: null }]);

    await expect(
      service.addPlace('owner', 'trip-spain', { placeId: place.id }),
    ).resolves.toEqual({ placeId: place.id });
    expect(trips.findCities).not.toHaveBeenCalled();
    expect(trips.addPlace).toHaveBeenCalledWith('trip-spain', place.id);
  });

  it('rejects an unknown Place without creating an association', async () => {
    trips.findPlaces.mockResolvedValueOnce([]);

    await expect(
      service.addPlace('owner', 'trip-spain', { placeId: place.id }),
    ).rejects.toThrow(new NotFoundException('Place not found.'));
    expect(trips.addPlace).not.toHaveBeenCalled();
  });

  it('rejects a Place outside the Trip Countries without creating an association', async () => {
    trips.findPlaces.mockResolvedValueOnce([{ ...place, countryId: 'country-fr' }]);

    await expect(
      service.addPlace('owner', 'trip-spain', { placeId: place.id }),
    ).rejects.toThrow(
      new UnprocessableEntityException(
        'The Place must belong to a Trip country.',
      ),
    );
    expect(trips.addPlace).not.toHaveBeenCalled();
  });

  it('keeps missing owner Trips scoped for add and remove', async () => {
    trips.findOwned.mockResolvedValueOnce(null).mockResolvedValueOnce(null);

    await expect(
      service.addPlace('owner', 'other-trip', { placeId: place.id }),
    ).rejects.toThrow(new NotFoundException('Trip not found.'));
    await expect(
      service.removePlace('owner', 'other-trip', place.id),
    ).rejects.toThrow(new NotFoundException('Trip not found.'));
    expect(trips.addPlace).not.toHaveBeenCalled();
    expect(trips.removePlace).not.toHaveBeenCalled();
  });

  it('removes only the requested TripPlace association idempotently', async () => {
    await expect(
      service.removePlace('owner', 'trip-spain', place.id),
    ).resolves.toEqual({ placeId: place.id });
    await expect(
      service.removePlace('owner', 'trip-spain', 'place-absent'),
    ).resolves.toEqual({ placeId: 'place-absent' });
    expect(trips.removePlace).toHaveBeenNthCalledWith(
      1,
      'trip-spain',
      place.id,
      'owner',
    );
    expect(trips.removePlace).toHaveBeenNthCalledWith(
      2,
      'trip-spain',
      'place-absent',
      'owner',
    );
  });

  it('uses the existing owner detail projection after add and remove', async () => {
    const linkedPlaceIds: string[] = [];
    trips.findPlaceIds.mockImplementation(async () => linkedPlaceIds);
    trips.addPlace.mockImplementation(async (_tripId: string, placeId: string) => {
      if (!linkedPlaceIds.includes(placeId)) linkedPlaceIds.push(placeId);
    });
    trips.removePlace.mockImplementation(async (_tripId: string, placeId: string) => {
      const index = linkedPlaceIds.indexOf(placeId);
      if (index >= 0) linkedPlaceIds.splice(index, 1);
    });

    await service.addPlace('owner', 'trip-spain', { placeId: place.id });
    await expect(service.detail('owner', 'trip-spain')).resolves.toMatchObject({
      places: [place],
    });
    await service.removePlace('owner', 'trip-spain', place.id);
    await expect(service.detail('owner', 'trip-spain')).resolves.toMatchObject({
      places: [],
    });
  });
});
