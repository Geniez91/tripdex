import { BadRequestException, Logger, NotFoundException, ServiceUnavailableException } from '@nestjs/common';
import { jest } from '@jest/globals';
import { GeoapifyPlacesService } from './geoapify-places.service.js';
import { PLACE_DISCOVERY_GROUPS } from './place-discovery.categories.js';
import { EPlaceDiscoveryGroup, type IGeoapifyPlacesResponse } from './types/place-discovery.js';
import type { IPlaceDiscoveryRepositoryPort } from './types/place-discovery-repository.port.js';
import { PlacesService } from './places.service.js';

class FakeGeoapifyPlacesService extends GeoapifyPlacesService {
  override search = jest.fn<GeoapifyPlacesService['search']>();
}

describe('PlacesService', () => {
  const countryScope = {
    countryId: 'country-es', countryIso2: 'ES', cityId: null, latitude: null, longitude: null,
  };
  const cityScope = {
    ...countryScope, cityId: 'city-barcelona', latitude: 41.3874, longitude: 2.1686,
  };
  const geography: jest.Mocked<IPlaceDiscoveryRepositoryPort> = {
    findCountryScope: jest.fn(),
    findCityScope: jest.fn(),
  };
  const geoapify = new FakeGeoapifyPlacesService();
  const service = new PlacesService(geography, geoapify);
  const namedFeature = {
    properties: { place_id: 'geoapify-sagrada', name: 'Sagrada Família', country_code: 'es', formatted: 'Barcelona, Spain' },
    geometry: { coordinates: [2.1744, 41.4036] },
  };

  beforeEach(() => {
    jest.clearAllMocks();
    geography.findCountryScope.mockResolvedValue(countryScope);
    geography.findCityScope.mockResolvedValue(cityScope);
    geoapify.search.mockResolvedValue({ features: [namedFeature] });
  });

  it('uses bounded provider categories for each TripDex discovery group without a rank or score', async () => {
    const candidates = await service.discover({ countryId: countryScope.countryId, cityId: null });

    expect(geoapify.search).toHaveBeenCalledTimes(4);
    expect(geoapify.search).toHaveBeenNthCalledWith(1, expect.objectContaining({
      categories: ['tourism.sights', 'tourism.attraction'], scope: countryScope,
    }));
    expect(geoapify.search).toHaveBeenNthCalledWith(2, expect.objectContaining({
      categories: ['entertainment.museum'], scope: countryScope,
    }));
    expect(geoapify.search).toHaveBeenNthCalledWith(3, expect.objectContaining({
      categories: ['leisure.park'], scope: countryScope,
    }));
    expect(geoapify.search).toHaveBeenNthCalledWith(4, expect.objectContaining({
      categories: ['heritage.unesco', 'religion.place_of_worship'], scope: countryScope,
    }));
    expect(candidates).toEqual([{
      provider: 'geoapify', externalId: 'geoapify-sagrada', name: 'Sagrada Família',
      latitude: 41.4036, longitude: 2.1744, countryId: countryScope.countryId,
      cityId: null,
      groups: [
        EPlaceDiscoveryGroup.SIGHTS_LANDMARKS,
        EPlaceDiscoveryGroup.CULTURE_MUSEUMS,
        EPlaceDiscoveryGroup.NATURE_PARKS,
        EPlaceDiscoveryGroup.HERITAGE,
      ],
      address: 'Barcelona, Spain',
    }]);
    expect(candidates[0]).not.toHaveProperty('rank');
    expect(candidates[0]).not.toHaveProperty('score');
  });

  it('uses canonical City context and filters malformed, wrong-country, and duplicate provider results', async () => {
    geoapify.search.mockResolvedValue({
      features: [
        namedFeature,
        namedFeature,
        { properties: { place_id: '   ', name: 'Whitespace identity', country_code: 'es' }, geometry: { coordinates: [2, 41] } },
        { properties: { place_id: '  normalized-id  ', name: 'Normalized identity', country_code: 'es' }, geometry: { coordinates: [2, 41] } },
        { properties: { place_id: 'normalized-id', name: 'Normalized duplicate', country_code: 'es' }, geometry: { coordinates: [2, 41] } },
        { properties: { place_id: 'unnamed', country_code: 'es' }, geometry: { coordinates: [2, 41] } },
        { properties: { name: 'Missing identity', country_code: 'es' }, geometry: { coordinates: [2, 41] } },
        { properties: { place_id: 'no-coordinates', name: 'No coordinates', country_code: 'es' }, geometry: {} },
        { properties: { place_id: 'wrong-country', name: 'Elsewhere', country_code: 'fr' }, geometry: { coordinates: [2, 41] } },
      ],
    } satisfies IGeoapifyPlacesResponse);

    const candidates = await service.search({ countryId: countryScope.countryId, cityId: cityScope.cityId, q: 'Sagrada Família' });

    expect(geoapify.search).toHaveBeenCalledWith(expect.objectContaining({
      scope: cityScope,
      query: 'Sagrada Família',
    }));
    expect(candidates).toEqual([
      expect.objectContaining({ externalId: 'geoapify-sagrada', cityId: cityScope.cityId }),
      expect.objectContaining({ externalId: 'normalized-id', cityId: cityScope.cityId }),
    ]);
  });

  it('starts all discovery-group requests before any provider response settles', async () => {
    const resolvers: Array<(response: IGeoapifyPlacesResponse) => void> = [];
    geoapify.search.mockImplementation(() => new Promise((resolve) => resolvers.push(resolve)));

    const discovery = service.discover({ countryId: countryScope.countryId, cityId: null });
    await new Promise<void>((resolve) => setImmediate(resolve));

    expect(geoapify.search).toHaveBeenCalledTimes(4);
    for (const resolve of resolvers) resolve({ features: [namedFeature] });

    await expect(discovery).resolves.toEqual([expect.objectContaining({
      externalId: 'geoapify-sagrada',
      groups: PLACE_DISCOVERY_GROUPS,
    })]);
  });

  it('logs one provider failure for a failed discovery operation', async () => {
    const loggerError = jest.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
    geoapify.search.mockRejectedValue(new ServiceUnavailableException('Place discovery is temporarily unavailable.'));

    await expect(service.discover({ countryId: countryScope.countryId, cityId: null }))
      .rejects.toThrow(ServiceUnavailableException);

    expect(geoapify.search).toHaveBeenCalledTimes(4);
    expect(loggerError).toHaveBeenCalledTimes(1);
    loggerError.mockRestore();
  });

  it('rejects unavailable Country and cross-country City scopes before calling Geoapify', async () => {
    geography.findCountryScope.mockResolvedValueOnce(null);
    await expect(service.discover({ countryId: 'missing', cityId: null })).rejects.toThrow(NotFoundException);

    geography.findCityScope.mockResolvedValueOnce({ ...cityScope, countryId: 'country-fr', countryIso2: 'FR' });
    await expect(service.discover({ countryId: countryScope.countryId, cityId: cityScope.cityId })).rejects.toThrow(BadRequestException);
    expect(geoapify.search).not.toHaveBeenCalled();
  });
});
