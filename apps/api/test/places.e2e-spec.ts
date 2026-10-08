import { jest } from '@jest/globals';
import { Test } from '@nestjs/testing';
import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { PlacesController } from '../src/places/places.controller.js';
import { PlacesService } from '../src/places/places.service.js';

describe('Place discovery HTTP contract', () => {
  let app: INestApplication<App>;
  const discover = jest.fn<PlacesService['discover']>();
  const search = jest.fn<PlacesService['search']>();

  beforeAll(async () => {
    const module = await Test.createTestingModule({
      controllers: [PlacesController],
      providers: [{ provide: PlacesService, useValue: { discover, search } }],
    }).compile();
    app = module.createNestApplication();
    await app.init();
  });
  afterAll(async () => app.close());
  beforeEach(() => jest.clearAllMocks());

  it('accepts canonical destination discovery scope', async () => {
    discover.mockResolvedValue([]);
    await request(app.getHttpServer())
      .get('/places/discover?countryId=country-es&cityId=city-barcelona')
      .expect(200)
      .expect([]);
    expect(discover).toHaveBeenCalledWith({ countryId: 'country-es', cityId: 'city-barcelona' });
  });

  it('requires a meaningful search query', async () => {
    await request(app.getHttpServer()).get('/places/search?countryId=country-es&q=%20').expect(400);
    expect(search).not.toHaveBeenCalled();
  });
});
