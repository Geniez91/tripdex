import { jest } from '@jest/globals';
import { CitiesController } from './cities.controller.js';
import { CitiesService } from './cities.service.js';
import { Test } from '@nestjs/testing';

describe('CitiesController', () => {
  it('forwards the optional map country scope without changing the map response contract', async () => {
    const response = [{
      id: 'city-a', countryId: 'country-a', name: 'A', slug: 'a',
      latitude: 1, longitude: 2, mapTier: 'major' as const,
    }];
    const cities = {
      listForMap: jest.fn<CitiesService['listForMap']>().mockResolvedValue(response),
      list: jest.fn<CitiesService['list']>(),
    };
    const module = await Test.createTestingModule({
      controllers: [CitiesController],
      providers: [{ provide: CitiesService, useValue: cities }],
    }).compile();
    const controller = module.get(CitiesController);

    await expect(controller.listMap({ countryId: 'country-a' })).resolves.toEqual(response);
    expect(cities.listForMap).toHaveBeenCalledWith('country-a');
    await module.close();
  });
});
