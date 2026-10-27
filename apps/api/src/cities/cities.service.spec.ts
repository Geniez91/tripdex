import { jest } from '@jest/globals';
import { CitiesService } from './cities.service.js';
import type { ICityRepositoryPort } from './types/city-repository.port.js';

const mapCities = [
  { id: 'a5649e5d-6edb-4fc4-8d03-af1e38cc7524', countryId: 'country-ad', name: 'Andorra la Vella', slug: 'andorra-la-vella', latitude: 42.50779, longitude: 1.52109, wikidataId: 'Q1863' },
  { id: '16355450-8c32-4c75-8b67-95b52e16c6a3', countryId: 'country-ae', name: 'Ajman', slug: 'ajman', latitude: 25.40177, longitude: 55.47878, wikidataId: 'Q530171' },
  { id: '8c967894-86f6-4b4c-864c-7914c4e28026', countryId: 'country-ae', name: 'Al Sajaah', slug: 'al-sajaah', latitude: 25.31532, longitude: 55.63211, wikidataId: null },
];

describe('CitiesService', () => {
  it('returns compact map records with their offline-owned cartographic tiers', async () => {
    const findAll = jest.fn<ICityRepositoryPort['findAll']>();
    const findAllForCountry = jest.fn<ICityRepositoryPort['findAllForCountry']>();
    const findAllByCountryAndQuery = jest.fn<ICityRepositoryPort['findAllByCountryAndQuery']>();
    const findAllForMap = jest.fn<ICityRepositoryPort['findAllForMap']>();
    findAllForMap.mockResolvedValue(mapCities);
    const service = new CitiesService({ findAll, findAllForCountry, findAllByCountryAndQuery, findAllForMap });

    const mapResponse = await service.listForMap();
    expect(mapResponse).toEqual(mapCities.map(({ wikidataId: _wikidataId, ...city }, index) => ({
      ...city,
      mapTier: ['major', 'regional', 'local'][index],
    })));
    expect(mapResponse[0]).not.toHaveProperty('wikidataId');
    expect(findAllForMap).toHaveBeenCalledWith(undefined);
    expect(findAll).not.toHaveBeenCalled();
  });

  it('scopes map records through the repository without changing their offline-owned tiers', async () => {
    const findAll = jest.fn<ICityRepositoryPort['findAll']>();
    const findAllForCountry = jest.fn<ICityRepositoryPort['findAllForCountry']>();
    const findAllByCountryAndQuery = jest.fn<ICityRepositoryPort['findAllByCountryAndQuery']>();
    const findAllForMap = jest.fn<ICityRepositoryPort['findAllForMap']>();
    findAllForMap.mockResolvedValue([mapCities[1]]);
    const service = new CitiesService({ findAll, findAllForCountry, findAllByCountryAndQuery, findAllForMap });

    const { wikidataId: _wikidataId, ...city } = mapCities[1];
    await expect(service.listForMap('country-ae')).resolves.toEqual([
      { ...city, mapTier: 'regional' },
    ]);
    expect(findAllForMap).toHaveBeenCalledWith('country-ae');
    expect(findAll).not.toHaveBeenCalled();
  });

  it('fails rather than fabricating a local tier when static coverage drifts', async () => {
    const findAll = jest.fn<ICityRepositoryPort['findAll']>();
    const findAllForCountry = jest.fn<ICityRepositoryPort['findAllForCountry']>();
    const findAllByCountryAndQuery = jest.fn<ICityRepositoryPort['findAllByCountryAndQuery']>();
    const findAllForMap = jest.fn<ICityRepositoryPort['findAllForMap']>();
    findAllForMap.mockResolvedValue([{ ...mapCities[0], id: 'missing-tier' }]);
    const service = new CitiesService({ findAll, findAllForCountry, findAllByCountryAndQuery, findAllForMap });

    await expect(service.listForMap()).rejects.toThrow('Missing static city map tier: missing-tier.');
  });

  it('uses the bounded country search when both scope and query are supplied', async () => {
    const findAll = jest.fn<ICityRepositoryPort['findAll']>();
    const findAllForCountry = jest.fn<ICityRepositoryPort['findAllForCountry']>();
    const findAllByCountryAndQuery = jest.fn<ICityRepositoryPort['findAllByCountryAndQuery']>();
    const findAllForMap = jest.fn<ICityRepositoryPort['findAllForMap']>();
    findAllByCountryAndQuery.mockResolvedValue([mapCities[0]]);
    const service = new CitiesService({ findAll, findAllForCountry, findAllByCountryAndQuery, findAllForMap });

    await expect(service.list('country-ad', '  and  ')).resolves.toEqual([mapCities[0]]);
    expect(findAllByCountryAndQuery).toHaveBeenCalledWith('country-ad', 'and');
  });
  it('uses complete deterministic country listing when only the country scope is supplied', async () => {
    const findAll = jest.fn<ICityRepositoryPort['findAll']>();
    const findAllForCountry = jest.fn<ICityRepositoryPort['findAllForCountry']>();
    const findAllByCountryAndQuery = jest.fn<ICityRepositoryPort['findAllByCountryAndQuery']>();
    const findAllForMap = jest.fn<ICityRepositoryPort['findAllForMap']>();
    findAllForCountry.mockResolvedValue([...mapCities].reverse());
    const service = new CitiesService({ findAll, findAllForCountry, findAllByCountryAndQuery, findAllForMap });

    await expect(service.list('country-ae')).resolves.toEqual([...mapCities].reverse());
    expect(findAllForCountry).toHaveBeenCalledWith('country-ae');
    expect(findAll).not.toHaveBeenCalled();
    expect(findAllByCountryAndQuery).not.toHaveBeenCalled();
  });
  it('keeps generic listing and generic search on the bounded repository path', async () => {
    const findAll = jest.fn<ICityRepositoryPort['findAll']>();
    const findAllForCountry = jest.fn<ICityRepositoryPort['findAllForCountry']>();
    const findAllByCountryAndQuery = jest.fn<ICityRepositoryPort['findAllByCountryAndQuery']>();
    const findAllForMap = jest.fn<ICityRepositoryPort['findAllForMap']>();
    findAll.mockResolvedValue([]);
    const service = new CitiesService({ findAll, findAllForCountry, findAllByCountryAndQuery, findAllForMap });

    await expect(service.list()).resolves.toEqual([]);
    expect(findAll).toHaveBeenCalledWith(undefined);
    await service.list(undefined, ' Tokyo ');
    expect(findAll).toHaveBeenLastCalledWith('Tokyo');
  });
});
