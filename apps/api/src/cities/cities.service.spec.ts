import { jest } from '@jest/globals';
import { CitiesService } from './cities.service.js';
import type { ICityRepositoryPort } from './types/city-repository.port.js';

describe('CitiesService', () => {
  const mapCity = {
    id: 'city-jp-tokyo',
    countryId: 'country-jp',
    name: 'Tokyo',
    slug: 'tokyo',
    latitude: 35.6762,
    longitude: 139.6503,
  };

  it('returns the complete compact public map representation', async () => {
    const findAll = jest.fn<ICityRepositoryPort['findAll']>();
    const findAllForMap = jest.fn<ICityRepositoryPort['findAllForMap']>();
    findAllForMap.mockResolvedValue([mapCity]);
    const service = new CitiesService({ findAll, findAllForMap });

    const result = await service.listForMap();

    expect(result).toEqual([mapCity]);
    expect(findAllForMap).toHaveBeenCalledTimes(1);
    expect(findAll).not.toHaveBeenCalled();
  });

  it('trims the search query before querying and maps city records', async () => {
    const findAll = jest.fn<ICityRepositoryPort['findAll']>();
    const findAllForMap = jest.fn<ICityRepositoryPort['findAllForMap']>();
    findAll.mockResolvedValue([mapCity]);
    const service = new CitiesService({ findAll, findAllForMap });

    const result = await service.list('country-jp', '  tok  ');

    expect(result).toEqual([mapCity]);
    expect(findAll).toHaveBeenCalledWith('country-jp', 'tok');
  });

  it('passes an absent query as undefined', async () => {
    const findAll = jest.fn<ICityRepositoryPort['findAll']>();
    const findAllForMap = jest.fn<ICityRepositoryPort['findAllForMap']>();
    findAll.mockResolvedValue([]);
    const service = new CitiesService({ findAll, findAllForMap });

    const result = await service.list();

    expect(result).toEqual([]);
    expect(findAll).toHaveBeenCalledWith(undefined, undefined);
  });
});
