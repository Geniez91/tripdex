import { Test } from '@nestjs/testing';
import { jest } from '@jest/globals';
import type { INestApplication } from '@nestjs/common';
import type { App } from 'supertest/types.js';
import request from 'supertest';
import { PlacesController } from '../src/places/places.controller.js';
import { PlacesService } from '../src/places/places.service.js';
import { GeoapifyPlacesService } from '../src/places/geoapify-places.service.js';
import { WikimediaPhotoResolver } from '../src/places/wikimedia-photo.resolver.js';
import { PlaceIdentityConflictError } from '../src/places/place-identity-conflict.error.js';
import { PlaceMaterializationConflictError } from '../src/places/place-materialization-conflict.error.js';
import { PLACE_DISCOVERY_REPOSITORY } from '../src/places/types/place-discovery-repository.port.js';
import { PLACE_MATERIALIZATION_REPOSITORY, type IPlaceMaterializationRepositoryPort } from '../src/places/types/place-materialization-repository.port.js';
import { AuthGuard } from '../src/auth/guards/auth.guard.js';

describe('Place materialization HTTP conflict contracts', () => {
  let app: INestApplication<App>;
  const details = jest.fn<GeoapifyPlacesService['details']>();
  const persistence: jest.Mocked<IPlaceMaterializationRepositoryPort> = {
    findCountry: jest.fn(), findCountryByIso2: jest.fn(), findProviderMapping: jest.fn(), createWithMapping: jest.fn(),
  };
  const input = { provider: 'geoapify', externalId: 'submitted', expectedCountryId: 'es' };
  beforeAll(async () => {
    const module = await Test.createTestingModule({ controllers: [PlacesController], providers: [
      PlacesService,
      { provide: PLACE_DISCOVERY_REPOSITORY, useValue: {} },
      { provide: PLACE_MATERIALIZATION_REPOSITORY, useValue: persistence },
      { provide: GeoapifyPlacesService, useValue: { details } },
      { provide: WikimediaPhotoResolver, useValue: {} },
    ] }).overrideGuard(AuthGuard).useValue({ canActivate: () => true }).compile();
    app = module.createNestApplication();
    await app.init();
  });
  afterAll(async () => app.close());
  beforeEach(() => {
    jest.resetAllMocks();
    persistence.findCountry.mockResolvedValue({ id: 'es', iso2: 'ES' });
    persistence.findCountryByIso2.mockResolvedValue({ id: 'es', iso2: 'ES' });
    persistence.findProviderMapping.mockResolvedValue(null);
    details.mockResolvedValue({ name: 'Trusted place', countryIso2: 'ES', latitude: 41.4, longitude: 2.1, wikidataQid: 'Q48435' });
  });

  it('returns a safe 409 for a concurrent Wikidata identity collision', async () => {
    persistence.createWithMapping.mockRejectedValue(new PlaceIdentityConflictError());
    await request(app.getHttpServer()).post('/places/materialize').send(input).expect(409)
      .expect({ statusCode: 409, message: 'Place identity is already mapped to another Place.', error: 'Conflict' });
  });

  it('returns the committed winner for the same Geoapify identity', async () => {
    persistence.createWithMapping.mockRejectedValue(new PlaceMaterializationConflictError());
    persistence.findProviderMapping.mockResolvedValueOnce(null)
      .mockResolvedValueOnce({ placeId: 'provider-winner', countryId: 'es' });
    await request(app.getHttpServer()).post('/places/materialize').send(input).expect(200)
      .expect({ placeId: 'provider-winner' });
  });

  it('keeps Country verification on a concurrent provider winner', async () => {
    persistence.createWithMapping.mockRejectedValue(new PlaceMaterializationConflictError());
    persistence.findProviderMapping.mockResolvedValueOnce(null)
      .mockResolvedValueOnce({ placeId: 'other-country', countryId: 'fr' });
    await request(app.getHttpServer()).post('/places/materialize').send(input).expect(422);
  });
});
