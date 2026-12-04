import { jest } from '@jest/globals';
import { Test } from '@nestjs/testing';
import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { PlacesController } from '../src/places/places.controller.js';
import { PlacesService } from '../src/places/places.service.js';
import { EPlaceDiscoveryGroup } from '../src/places/types/place-discovery.js';
import { AuthGuard } from '../src/auth/guards/auth.guard.js';
import { SupabaseAuthService } from '../src/auth/supabase-auth.service.js';
import { UsersService } from '../src/users/users.service.js';

describe('Place discovery HTTP contract', () => {
  let app: INestApplication<App>;
  const discover = jest.fn<PlacesService['discover']>();
  const search = jest.fn<PlacesService['search']>();
  const materialize = jest.fn<PlacesService['materialize']>();

  beforeAll(async () => {
    const module = await Test.createTestingModule({
      controllers: [PlacesController],
      providers: [
        { provide: PlacesService, useValue: { discover, search, materialize } },
        AuthGuard,
        {
          provide: SupabaseAuthService,
          useValue: {
            verifyAccessToken: () => Promise.resolve({
              supabaseAuthId: 'auth-id', email: 'test@example.invalid', requestedUsername: 'test-user',
            }),
          },
        },
        {
          provide: UsersService,
          useValue: {
            resolveOrCreateUser: () => Promise.resolve({ id: 'current-user', email: 'test@example.invalid', username: 'test-user' }),
          },
        },
      ],
    }).compile();
    app = module.createNestApplication();
    await app.init();
  });
  afterAll(async () => app.close());
  beforeEach(() => jest.clearAllMocks());

  it('accepts canonical destination discovery scope', async () => {
    discover.mockResolvedValue({
      groups: { [EPlaceDiscoveryGroup.SIGHTS_LANDMARKS]: [] },
      unavailableGroups: [EPlaceDiscoveryGroup.HERITAGE],
    });
    await request(app.getHttpServer())
      .get('/places/discover?countryId=country-es&cityId=city-barcelona')
      .expect(200)
      .expect({
        groups: { [EPlaceDiscoveryGroup.SIGHTS_LANDMARKS]: [] },
        unavailableGroups: [EPlaceDiscoveryGroup.HERITAGE],
      });
    expect(discover).toHaveBeenCalledWith({ countryId: 'country-es', cityId: 'city-barcelona' });
  });

  it('requires a City for Discovery before service execution', async () => {
    await request(app.getHttpServer()).get('/places/discover?countryId=country-es').expect(400);
    await request(app.getHttpServer()).get('/places/discover?countryId=country-es&cityId=').expect(400);
    await request(app.getHttpServer())
      .get(`/places/discover?countryId=country-es&cityId=${'a'.repeat(129)}`)
      .expect(400);
    expect(discover).not.toHaveBeenCalled();
  });

  it('keeps country-only Search and its candidate contract unchanged', async () => {
    search.mockResolvedValue([{
      provider: 'geoapify', externalId: 'geoapify-country-search', name: 'Country result',
      latitude: 41.4, longitude: 2.1, countryId: 'country-es', requestedCityId: null,
      groups: [EPlaceDiscoveryGroup.SIGHTS_LANDMARKS], address: null,
    }]);
    await request(app.getHttpServer())
      .get('/places/search?countryId=country-es&q=result')
      .expect(200)
      .expect([{
        provider: 'geoapify', externalId: 'geoapify-country-search', name: 'Country result',
        latitude: 41.4, longitude: 2.1, countryId: 'country-es', requestedCityId: null,
        groups: [EPlaceDiscoveryGroup.SIGHTS_LANDMARKS], address: null,
      }]);
    expect(search).toHaveBeenCalledWith({ countryId: 'country-es', cityId: null, q: 'result' });
  });

  it('requires a meaningful search query', async () => {
    await request(app.getHttpServer()).get('/places/search?countryId=country-es&q=%20').expect(400);
    expect(search).not.toHaveBeenCalled();
  });

  it('requires authentication to materialize a Place', async () => {
    await request(app.getHttpServer())
      .post('/places/materialize')
      .send({ provider: 'geoapify', externalId: 'geo-id', expectedCountryId: 'country-es' })
      .expect(401);
    expect(materialize).not.toHaveBeenCalled();
  });

  it('materializes only the provider identity and expected Country constraint', async () => {
    materialize.mockResolvedValue({ placeId: 'place-canonical' });
    await request(app.getHttpServer())
      .post('/places/materialize')
      .set('Authorization', 'Bearer test-token')
      .send({ provider: 'geoapify', externalId: 'geo-id', expectedCountryId: 'country-es' })
      .expect(200)
      .expect({ placeId: 'place-canonical' });
    expect(materialize).toHaveBeenCalledWith({
      provider: 'geoapify', externalId: 'geo-id', expectedCountryId: 'country-es',
    });
  });

  it.each([
    { provider: 'other', externalId: 'geo-id', expectedCountryId: 'country-es' },
    { provider: 'geoapify', externalId: ' ', expectedCountryId: 'country-es' },
    { provider: 'geoapify', externalId: 'geo-id' },
    { provider: 'geoapify', externalId: 'geo-id', expectedCountryId: '', cityId: 'attacker-city' },
  ])('rejects invalid materialization input %#', async (body) => {
    await request(app.getHttpServer())
      .post('/places/materialize')
      .set('Authorization', 'Bearer test-token')
      .send(body)
      .expect(400);
    expect(materialize).not.toHaveBeenCalled();
  });
});
