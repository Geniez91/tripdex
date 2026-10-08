import { jest } from '@jest/globals';
import { CitiesController } from './cities.controller.js';

describe('CitiesController', () => {
  it('forwards the optional map country scope without changing the map response contract', async () => {
    const response = [{
      id: 'city-a', countryId: 'country-a', name: 'A', slug: 'a',
      latitude: 1, longitude: 2, mapTier: 'major' as const,
    }];
    const cities = {
      listForMap: jest.fn().mockResolvedValue(response),
      list: jest.fn(),
    };
    const controller = new CitiesController(cities);

    await expect(controller.listMap({ countryId: 'country-a' })).resolves.toEqual(response);
    expect(cities.listForMap).toHaveBeenCalledWith('country-a');
  });
});
