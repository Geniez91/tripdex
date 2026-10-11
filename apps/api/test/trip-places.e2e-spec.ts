import { NotFoundException, UnprocessableEntityException } from '@nestjs/common';
import type { INestApplication } from '@nestjs/common';
import { jest } from '@jest/globals';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { AuthGuard } from '../src/auth/guards/auth.guard.js';
import { SupabaseAuthService } from '../src/auth/supabase-auth.service.js';
import { TripsJournalController } from '../src/trips/trips.journal.controller.js';
import { TripsService } from '../src/trips/trips.service.js';
import { UsersService } from '../src/users/users.service.js';

describe('Trip Place owner HTTP contract', () => {
  const tripId = '11111111-1111-4111-8111-111111111111';
  const placeId = '22222222-2222-4222-8222-222222222222';
  const otherPlaceId = '33333333-3333-4333-8333-333333333333';
  let app: INestApplication<App>;
  const addPlace = jest.fn<TripsService['addPlace']>();
  const removePlace = jest.fn<TripsService['removePlace']>();
  const detail = jest.fn<TripsService['detail']>();

  beforeAll(async () => {
    const module = await Test.createTestingModule({
      controllers: [TripsJournalController],
      providers: [
        { provide: TripsService, useValue: { addPlace, removePlace, detail } },
        AuthGuard,
        {
          provide: SupabaseAuthService,
          useValue: {
            verifyAccessToken: () =>
              Promise.resolve({
                supabaseAuthId: 'auth-id',
                email: 'test@example.invalid',
                requestedUsername: 'test-user',
              }),
          },
        },
        {
          provide: UsersService,
          useValue: {
            resolveOrCreateUser: () =>
              Promise.resolve({
                id: 'current-user',
                email: 'test@example.invalid',
                username: 'test-user',
              }),
          },
        },
      ],
    }).compile();
    app = module.createNestApplication();
    await app.init();
  });

  afterAll(async () => app.close());

  beforeEach(() => {
    jest.clearAllMocks();
    addPlace.mockResolvedValue({ placeId });
    removePlace.mockResolvedValue({ placeId });
  });

  it.each([
    ['post', `/me/trips/${tripId}/places`],
    ['delete', `/me/trips/${tripId}/places/${placeId}`],
  ] as const)('requires authentication for %s %s', async (method, path) => {
    const endpoint = request(app.getHttpServer())[method](path);
    if (method === 'post') endpoint.send({ placeId });

    await endpoint.expect(401);
    expect(addPlace).not.toHaveBeenCalled();
    expect(removePlace).not.toHaveBeenCalled();
  });

  it('adds a canonical Place and returns its ID', async () => {
    await request(app.getHttpServer())
      .post(`/me/trips/${tripId}/places`)
      .set('Authorization', 'Bearer test-token')
      .send({ placeId })
      .expect(200)
      .expect({ placeId });

    expect(addPlace).toHaveBeenCalledWith('current-user', tripId, { placeId });
  });

  it('rejects malformed path IDs and body input before owner service execution', async () => {
    await request(app.getHttpServer())
      .post('/me/trips/not-a-uuid/places')
      .set('Authorization', 'Bearer test-token')
      .send({ placeId })
      .expect(400);
    await request(app.getHttpServer())
      .post(`/me/trips/${tripId}/places`)
      .set('Authorization', 'Bearer test-token')
      .send({ placeId: 'not-a-uuid', cityId: 'not-accepted' })
      .expect(400);
    await request(app.getHttpServer())
      .delete(`/me/trips/${tripId}/places/not-a-uuid`)
      .set('Authorization', 'Bearer test-token')
      .expect(400);
    expect(addPlace).not.toHaveBeenCalled();
    expect(removePlace).not.toHaveBeenCalled();
  });

  it('preserves owner-scoped missing Trip and Country compatibility errors', async () => {
    addPlace
      .mockRejectedValueOnce(new NotFoundException('Trip not found.'))
      .mockRejectedValueOnce(
        new UnprocessableEntityException(
          'The Place must belong to a Trip country.',
        ),
      );

    await request(app.getHttpServer())
      .post(`/me/trips/${tripId}/places`)
      .set('Authorization', 'Bearer test-token')
      .send({ placeId })
      .expect(404);
    await request(app.getHttpServer())
      .post(`/me/trips/${tripId}/places`)
      .set('Authorization', 'Bearer test-token')
      .send({ placeId })
      .expect(422);
  });

  it('removes a canonical Place idempotently, without resolving it globally', async () => {
    removePlace
      .mockResolvedValueOnce({ placeId })
      .mockResolvedValueOnce({ placeId: otherPlaceId });

    await request(app.getHttpServer())
      .delete(`/me/trips/${tripId}/places/${placeId}`)
      .set('Authorization', 'Bearer test-token')
      .expect(200)
      .expect({ placeId });
    await request(app.getHttpServer())
      .delete(`/me/trips/${tripId}/places/${otherPlaceId}`)
      .set('Authorization', 'Bearer test-token')
      .expect(200)
      .expect({ placeId: otherPlaceId });

    expect(removePlace).toHaveBeenNthCalledWith(
      1,
      'current-user',
      tripId,
      placeId,
    );
    expect(removePlace).toHaveBeenNthCalledWith(
      2,
      'current-user',
      tripId,
      otherPlaceId,
    );
  });
});
