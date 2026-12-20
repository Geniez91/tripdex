import { WikimediaPhotoResolver } from '../src/places/wikimedia-photo.resolver.js';
import { PreferencesRepository } from '../src/preferences/preferences.repository.js';
import { DexRepository } from '../src/dex/dex.repository.js';
import { jest } from '@jest/globals';
import { Test } from '@nestjs/testing';
import { UnauthorizedException } from '@nestjs/common';
import type { INestApplication } from '@nestjs/common';
import type { App } from 'supertest/types.js';
import request from 'supertest';
import { AppModule } from '../src/app.module.js';
import { CountriesService } from '../src/countries/countries.service.js';
import { SupabaseAuthService } from '../src/auth/supabase-auth.service.js';
import { UsersService } from '../src/users/users.service.js';
import { TripsService } from '../src/trips/trips.service.js';
import { ProgressionService } from '../src/trips/progression/progression.service.js';
import { AchievementsService } from '../src/achievements/achievements.service.js';
import { achievementDefinitions } from '../src/achievements/achievement-definitions.js';

describe('Milestone HTTP contract', () => {
  let app: INestApplication<App>;
  const dexForOwner = jest.fn<DexRepository['observeOwner']>();
  const dexPhotoIdentities = jest.fn<DexRepository['photoIdentities']>();
  const resolvePhotos = jest.fn<WikimediaPhotoResolver['resolve']>();
  const patchPreference = jest.fn<PreferencesRepository['patch']>();
  const preferencesForOwner = jest.fn<PreferencesRepository['forOwner']>();
  const country = {
    id: 'japan',
    iso2: 'JP',
    iso3: 'JPN',
    name: 'Japan',
    slug: 'japan',
    continentCode: 'AS',
  };
  const userId = jest.fn<() => Promise<string>>();
  const create = jest.fn<TripsService['create']>();
  const visited = jest.fn<TripsService['visitedCountries']>();
  const visitedCities = jest.fn<TripsService['visitedCities']>();
  const journal = jest.fn<TripsService['journal']>();
  const detail = jest.fn<TripsService['detail']>();
  const updateVisibility = jest.fn<TripsService['updateVisibility']>();
  const countryHistory = jest.fn<TripsService['countryHistory']>();
  const addCity = jest.fn<TripsService['addCity']>();
  const progressionForUser = jest.fn<ProgressionService['forUser']>();
  const achievementsForUser = jest.fn<AchievementsService['forUser']>();
  const payload = {
    title: 'Japan 2026',
    startDate: '2026-04-01',
    countryIds: ['japan'],
  };

  beforeAll(async () => {
    const module = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(SupabaseAuthService)
      .useValue({
        verifyAccessToken: () =>
          Promise.resolve({
            supabaseAuthId: 'auth-id',
            email: 'test@example.invalid',
            requestedUsername: 'test-user',
          }),
      })
      .overrideProvider(UsersService)
      .useValue({
        resolveOrCreateUser: async () => ({
          id: await userId(),
          email: 'test@example.invalid',
          username: 'test-user',
        }),
      })
      .overrideProvider(PreferencesRepository)
      .useValue({ patch: patchPreference, forOwner: preferencesForOwner })
      .overrideProvider(DexRepository)
      .useValue({ observeOwner: dexForOwner, photoIdentities: dexPhotoIdentities })
      .overrideProvider(WikimediaPhotoResolver)
      .useValue({ resolve: resolvePhotos })
      .overrideProvider(CountriesService)
      .useValue({ list: () => [country] })
      .overrideProvider(TripsService)
      .useValue({ create, visitedCountries: visited, visitedCities, journal, detail, updateVisibility, addCity, countryHistory })
      .overrideProvider(ProgressionService)
      .useValue({ forUser: progressionForUser })
      .overrideProvider(AchievementsService)
      .useValue({ forUser: achievementsForUser })
      .compile();
    app = module.createNestApplication();
    await app.init();
  });
  it('serves private preferences and validates owner-authenticated partial mutations', async () => {
    const endpoint = '/me/preferences';
    const target = endpoint + '/places/park';
    const authorization = 'Bearer test-token';
    userId.mockResolvedValue('current-user');
    const entries = { countries: [], cities: [], places: [{
      entityId: 'park', name: 'Park', countrySlug: 'japan', countryIso2: 'JP', city: null,
      favorite: false, wantToGo: true,
    }] };
    preferencesForOwner.mockResolvedValue(entries);
    await request(app.getHttpServer()).get(endpoint).expect(401);
    await request(app.getHttpServer()).patch(target).send({ wantToGo: true }).expect(401);
    await request(app.getHttpServer()).get(endpoint + '?userId=another')
      .set('Authorization', authorization).expect(200)
      .expect('Cache-Control', 'private, no-store').expect(entries);
    expect(preferencesForOwner.mock.calls).toEqual([['current-user']]);

    for (const payload of [{}, { favorite: null }, { userId: 'another', wantToGo: true }]) {
      await request(app.getHttpServer()).patch(target)
        .set('Authorization', authorization).send(payload).expect(400);
    }
    await request(app.getHttpServer()).patch(endpoint + '/regions/park')
      .set('Authorization', authorization).send({ wantToGo: true }).expect(400);
    await request(app.getHttpServer()).patch(endpoint + '/places/bad%20id')
      .set('Authorization', authorization).send({ wantToGo: true }).expect(400);
    expect(patchPreference).not.toHaveBeenCalled();

    patchPreference.mockResolvedValueOnce('missing').mockResolvedValueOnce('visit-required')
      .mockResolvedValue({ favorite: false, wantToGo: true });
    await request(app.getHttpServer()).patch(target)
      .set('Authorization', authorization).send({ wantToGo: true }).expect(404);
    const denied = await request(app.getHttpServer()).patch(target)
      .set('Authorization', authorization).send({ favorite: true }).expect(422);
    expect(denied.body.code).toBe('FAVORITE_REQUIRES_VISIT');
    for (const attempt of [1, 2]) {
      await request(app.getHttpServer()).patch(target + '?userId=another')
        .set('Authorization', authorization).send({ wantToGo: true }).expect(200)
        .expect({ kind: 'places', entityId: 'park', favorite: false, wantToGo: true });
      expect(patchPreference).toHaveBeenNthCalledWith(attempt + 2, 'current-user', 'places', 'park', { wantToGo: true });
    }
  });

  it('serves Dex privately for the authenticated owner', async () => {
    const collection = {
      id: 'collection', slug: 'universal-theme-parks', name: 'Universal Theme Parks',
      inclusionRule: 'Opened parks', visitedCount: 1, totalCount: 1, completed: true,
      members: [{ placeId: 'park', name: 'Park', country: 'United States', countryIso2: 'US', city: null, visited: true }],
    };
    userId.mockResolvedValue('current-user');
    const payload = { collections: [
      { ...collection, id: 'disney', slug: 'disney-parks', name: 'Disney Parks', totalCount: 12, completed: false },
      { ...collection, id: 'universal', slug: 'universal-theme-parks', name: 'Universal Theme Parks', totalCount: 9, completed: false },
    ] };
    dexForOwner.mockResolvedValue(payload);
    await request(app.getHttpServer()).get('/me/dex').expect(401);
    await request(app.getHttpServer()).get('/me/dex?userId=another')
      .set('Authorization', 'Bearer test-token').expect(200)
      .expect('Cache-Control', 'private, no-store').expect(payload);
    expect(dexForOwner.mock.calls).toEqual([['current-user']]);
  });

  it('serves Dex photos privately and omits unresolved images and provider identities', async () => {
    const url = '/me/dex/photos?collection=disney-parks';
    const image = {
      thumbnailUrl: 'https://example.invalid/park.jpg',
      attributionUrl: 'https://example.invalid/credit',
      attributionText: 'Photographer - CC BY',
    };
    userId.mockResolvedValue('current-user');
    dexPhotoIdentities.mockResolvedValue(new Map([
      ['park-with-image', 'Q1880820'],
      ['park-without-image', 'Q2583112'],
    ]));
    resolvePhotos.mockResolvedValue(new Map([['Q1880820', image]]));

    await request(app.getHttpServer()).get(url).expect(401);
    expect(dexPhotoIdentities).not.toHaveBeenCalled();
    expect(resolvePhotos).not.toHaveBeenCalled();

    await request(app.getHttpServer()).get(url)
      .set('Authorization', 'Bearer test-token').expect(200)
      .expect('Cache-Control', 'private, no-store')
      .expect({ 'park-with-image': image });
    expect(dexPhotoIdentities).toHaveBeenCalledWith('disney-parks');
    expect(resolvePhotos.mock.calls).toEqual([[['Q1880820', 'Q2583112']]]);

    resolvePhotos.mockResolvedValueOnce(new Map());
    await request(app.getHttpServer()).get(url)
      .set('Authorization', 'Bearer test-token').expect(200)
      .expect('Cache-Control', 'private, no-store').expect({});
  });

  it('keeps country history private and passes the owner and country to the read model', async () => {
    const url = '/me/trips/country-history?countryId=japan';
    const history = {
      countryId: 'japan', visitedCityCount: 0, savedPlaceCount: 0,
      trips: [{ id: 'trip', title: 'Japan', startDate: '2026-01-01', endDate: null,
        rating: null, cities: [], coverUrl: 'https://example.test/signed-cover.jpg' }],
    };
    countryHistory.mockResolvedValue(history);
    await request(app.getHttpServer()).get(url).expect(401);
    await request(app.getHttpServer()).get('/me/trips/country-history')
      .set('Authorization', 'Bearer test-token').expect(400);
    await request(app.getHttpServer()).get(url)
      .set('Authorization', 'Bearer test-token').expect(200)
      .expect('Cache-Control', 'private, no-store').expect(history);
    expect(countryHistory).toHaveBeenCalledTimes(1);
    expect(countryHistory).toHaveBeenCalledWith('current-user', 'japan');
  });

  it('updates trip visibility through the authenticated journal route', async () => {
    const tripId = '06591f0e-f400-4ed1-b773-b53fd2a9c101';
    const url = '/me/trips/' + tripId + '/visibility';
    userId.mockResolvedValue('current-user');

    await request(app.getHttpServer()).patch(url).send({ visibility: 'public' }).expect(401);
    for (const payload of [{}, { visibility: null }, { visibility: 'PUBLIC' }, { visibility: 'public', userId: 'another' }]) {
      await request(app.getHttpServer()).patch(url)
        .set('Authorization', 'Bearer test-token').send(payload).expect(400);
    }
    await request(app.getHttpServer()).patch('/me/trips/invalid/visibility')
      .set('Authorization', 'Bearer test-token').send({ visibility: 'friends' }).expect(400);
    expect(updateVisibility).not.toHaveBeenCalled();

    for (const visibility of ['private', 'friends', 'public'] as const) {
      updateVisibility.mockResolvedValueOnce({ visibility });
      await request(app.getHttpServer()).patch(url + '?userId=another')
        .set('Authorization', 'Bearer test-token').send({ visibility }).expect(200)
        .expect('Cache-Control', 'private, no-store').expect({ visibility });
    }
    expect(updateVisibility.mock.calls).toEqual([
      ['current-user', tripId, { visibility: 'private' }],
      ['current-user', tripId, { visibility: 'friends' }],
      ['current-user', tripId, { visibility: 'public' }],
    ]);
  });

  it('accepts an authenticated City addition and validates both IDs', async () => {
    const tripId = '06591f0e-f400-4ed1-b773-b53fd2a9c101';
    const cityId = 'canonical-city-id';
    const url = '/me/trips/' + tripId + '/cities';
    const city = { id: cityId, countryId: country.id, name: 'Tokyo', slug: 'tokyo', latitude: 35.6, longitude: 139.7 };
    addCity.mockResolvedValue(city);

    await request(app.getHttpServer()).post(url).send({ cityId }).expect(401);
    await request(app.getHttpServer()).post(url).set('Authorization', 'Bearer test-token')
      .send({ cityId: 42 }).expect(400);
    await request(app.getHttpServer()).post('/me/trips/invalid/cities').set('Authorization', 'Bearer test-token')
      .send({ cityId }).expect(400);
    expect(addCity).not.toHaveBeenCalled();
    await request(app.getHttpServer()).post(url).set('Authorization', 'Bearer test-token')
      .send({ cityId }).expect(200).expect(city);
    expect(addCity).toHaveBeenCalledWith('current-user', tripId, cityId);
  });

  beforeEach(() => {
    jest.clearAllMocks();
    userId.mockResolvedValue('current-user');
    visited.mockResolvedValue([country]);
    visitedCities.mockResolvedValue({
      countryId: country.id,
      visitedCities: [{ cityId: 'city-tokyo', visitCount: 2, city: { id: 'city-tokyo', countryId: country.id, name: 'Tokyo', slug: 'tokyo', latitude: 35.6762, longitude: 139.6503, wikidataId: 'Q1490' } }],
    });
    create.mockResolvedValue({
      id: 'new-trip',
      title: 'Japan 2026',
      startDate: '2026-04-01T00:00:00.000Z',
      endDate: null,
      countries: [{ country, position: 0, isRevisit: false }],
      cities: [],
      rating: null,
      review: null,
      visibility: 'private',
      containsRevisit: false,
      coverStoragePath: null,
      coverUrl: null,
    });
    journal.mockResolvedValue([]);
    detail.mockResolvedValue({
      id: 'new-trip',
      title: 'Japan 2026',
      startDate: '2026-04-01T00:00:00.000Z',
      endDate: null,
      countries: [{ country, position: 0, isRevisit: false }],
      cities: [],
      rating: 5,
      review: 'First trip',
      visibility: 'private',
      containsRevisit: false,
      coverStoragePath: null,
      coverUrl: null,
    });
    progressionForUser.mockResolvedValue({
      summary: {
        visitedCountries: 1,
        totalCountries: 1,
        worldCompletionPercentage: 100,
        exploredContinents: 1,
        revisitedCountries: 0,
        totalRevisits: 0,
        totalTravelDays: 1,
      },
      continents: [
        {
          continentCode: 'AS',
          visitedCountries: 1,
          totalCountries: 1,
          completionPercentage: 100,
        },
      ],
      revisits: [],
      timeline: {
        countries: [{ year: 2026, visitedCountries: 1 }],
        travelDays: [{ year: 2026, travelDays: 1 }],
        yearlyVisits: [{ year: 2026, newCountries: 1, revisits: 0 }],
      },
    });
    achievementsForUser.mockResolvedValue({
      achievements: achievementDefinitions.map((definition) => ({
        code: definition.code,
        name: definition.name,
        description: definition.description,
        category: definition.category,
        unlocked: definition.code === 'PREMIER_VOYAGE',
        current: definition.code === 'PREMIER_VOYAGE' ? 1 : 0,
        target: definition.target,
        community: { percentage: 50, rarity: 'COMMON' },
      })),
    });
  });
  afterAll(async () => {
    await app.close();
  });

  it('serves country IDs and ISO3 codes', async () => {
    await request(app.getHttpServer())
      .get('/countries')
      .expect(200)
      .expect([country]);
  });
  it('creates with the server identity and normalized dates', async () => {
    await request(app.getHttpServer())
      .post('/trips')
      .set('Authorization', 'Bearer test-token')
      .send(payload)
      .expect(201);
    expect(create).toHaveBeenCalledWith('current-user', {
      ...payload,
      startDate: '2026-04-01T00:00:00.000Z',
      endDate: null,
      cityIds: [],
      placeIds: [],
      rating: null,
      review: null,
      visibility: 'private',
    });
  });
  it.each([
    { ...payload, countryIds: [] },
    { ...payload, startDate: '2026-02-30' },
    { ...payload, userId: 'attacker-selected-user' },
    { ...payload, coverStoragePath: 'users/attacker/cover.png' },
  ])('rejects invalid requests before writes %#', async (body) => {
    await request(app.getHttpServer())
      .post('/trips')
      .set('Authorization', 'Bearer test-token')
      .send(body)
      .expect(400);
    expect(create).not.toHaveBeenCalled();
  });
  it('scopes visited countries to the current user', async () => {
    await request(app.getHttpServer())
      .get('/me/visited-countries')
      .set('Authorization', 'Bearer test-token')
      .expect(200)
      .expect([country]);
    expect(visited).toHaveBeenCalledWith('current-user');
  });
  it('scopes explicit city visits to the current user and requested country', async () => {
    await request(app.getHttpServer())
      .get('/me/visited-cities')
      .set('Authorization', 'Bearer test-token')
      .query({ countryId: country.id })
      .expect(200)
      .expect({ countryId: country.id, visitedCities: [{ cityId: 'city-tokyo', visitCount: 2, city: { id: 'city-tokyo', countryId: country.id, name: 'Tokyo', slug: 'tokyo', latitude: 35.6762, longitude: 139.6503, wikidataId: 'Q1490' } }] });
    expect(visitedCities).toHaveBeenCalledWith('current-user', country.id);
  });
  it('rejects owner city visits without a country scope', async () => {
    await request(app.getHttpServer())
      .get('/me/visited-cities')
      .set('Authorization', 'Bearer test-token')
      .expect(400);
    expect(visitedCities).not.toHaveBeenCalled();
  });

  it('serves progression only for the authenticated user', async () => {
    await request(app.getHttpServer())
      .get('/me/progression')
      .set('Authorization', 'Bearer test-token')
      .expect(200)
      .expect((response) => {
        expect(response.body.summary.visitedCountries).toBe(1);
        expect(response.body.timeline.yearlyVisits).toEqual([
          { year: 2026, newCountries: 1, revisits: 0 },
        ]);
      });
    expect(progressionForUser).toHaveBeenCalledWith('current-user');
  });
  it('serves personal achievements only for the authenticated user', async () => {
    await request(app.getHttpServer())
      .get('/me/achievements')
      .set('Authorization', 'Bearer test-token')
      .expect('Cache-Control', 'private, no-store')
      .expect(200)
      .expect((response) => {
        expect(response.body.achievements).toHaveLength(19);
        expect(response.body.achievements.map((item: { code: string }) => item.code))
          .toEqual(achievementDefinitions.map((definition) => definition.code));
        expect(response.body.achievements[0]).toEqual({
          code: 'PREMIER_VOYAGE', name: 'Premier voyage',
          description: 'Logger ton premier voyage.', category: 'JOURNAL',
          unlocked: true, current: 1, target: 1,
          community: { percentage: 50, rarity: 'COMMON' },
        });
      });
    expect(achievementsForUser).toHaveBeenCalledWith('current-user');
  });
  it('serves the private journal and trip detail through the current identity', async () => {
    await request(app.getHttpServer())
      .get('/me/trips')
      .set('Authorization', 'Bearer test-token')
      .expect(200)
      .expect([]);
    await request(app.getHttpServer())
      .get('/me/trips/new-trip')
      .set('Authorization', 'Bearer test-token')
      .expect(200);
    expect(journal).toHaveBeenCalledWith('current-user');
    expect(detail).toHaveBeenCalledWith('current-user', 'new-trip');
  });
  it('rejects private endpoints when no identity is available', async () => {
    userId.mockRejectedValue(new UnauthorizedException());
    await request(app.getHttpServer()).post('/trips').send(payload).expect(401);
    await request(app.getHttpServer()).get('/me/visited-countries').expect(401);
    await request(app.getHttpServer()).get('/me/visited-cities').query({ countryId: country.id }).expect(401);
    await request(app.getHttpServer()).get('/me/progression').expect(401);
    await request(app.getHttpServer()).get('/me/achievements').expect(401);
    expect(create).not.toHaveBeenCalled();
    expect(visited).not.toHaveBeenCalled();
    expect(progressionForUser).not.toHaveBeenCalled();
    expect(achievementsForUser).not.toHaveBeenCalled();
  });
});
