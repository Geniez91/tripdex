import { BadRequestException, Logger, NotFoundException, ServiceUnavailableException, UnprocessableEntityException } from '@nestjs/common';
import { jest } from '@jest/globals';
import { GeoapifyProviderError } from './geoapify-provider-error.js';
import { GeoapifyPlaceDetailsError } from './geoapify-place-details.error.js';
import { PlaceMaterializationConflictError } from './place-materialization-conflict.error.js';
import { PlaceIdentityConflictError } from './place-identity-conflict.error.js';
import { GeoapifyPlacesService } from './geoapify-places.service.js';
import {
  GEOAPIFY_CATEGORIES_BY_DISCOVERY_GROUP,
  PLACE_DISCOVERY_GROUPS,
} from './place-discovery.categories.js';
import { EPlaceDiscoveryGroup } from './types/place-discovery.js';
import type { IGeoapifyPlacesResponse } from './types/place-discovery.js';
import type { IPlaceDiscoveryRepositoryPort } from './types/place-discovery-repository.port.js';
import type { IPlaceMaterializationRepositoryPort } from './types/place-materialization-repository.port.js';
import { PlacesService } from './places.service.js';
import { WikimediaPhotoResolver } from './wikimedia-photo.resolver.js';

class FakeGeoapifyPlacesService extends GeoapifyPlacesService {
  override search = jest.fn<GeoapifyPlacesService['search']>();
  override geocode = jest.fn<GeoapifyPlacesService['geocode']>();
  override details = jest.fn<GeoapifyPlacesService['details']>();
}

class FakeWikimediaPhotoResolver extends WikimediaPhotoResolver {
  override resolve = jest.fn<WikimediaPhotoResolver['resolve']>();
  override resolveEnrichment = jest.fn<WikimediaPhotoResolver['resolveEnrichment']>();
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
  const materialization: jest.Mocked<IPlaceMaterializationRepositoryPort> = {
    findCountry: jest.fn(),
    findCountryByIso2: jest.fn(),
    findProviderMapping: jest.fn(),
    createWithMapping: jest.fn(),
  };
  const wikimedia = new FakeWikimediaPhotoResolver();
  const service = new PlacesService(geography, geoapify, materialization, wikimedia);
  const namedFeature = {
    properties: { place_id: 'geoapify-sagrada', name: 'Sagrada Família', country_code: 'es', formatted: 'Otsu, Japan' },
    geometry: { coordinates: [2.1744, 41.4036] },
  };

  beforeEach(() => {
    jest.clearAllMocks();
    geography.findCountryScope.mockResolvedValue(countryScope);
    geography.findCityScope.mockResolvedValue(cityScope);
    geoapify.search.mockResolvedValue({ features: [namedFeature] });
    geoapify.geocode.mockResolvedValue({ features: [namedFeature] });
    materialization.findCountry.mockResolvedValue({ id: countryScope.countryId, iso2: 'ES' });
    materialization.findCountryByIso2.mockResolvedValue({ id: countryScope.countryId, iso2: 'ES' });
    materialization.findProviderMapping.mockResolvedValue(null);
    materialization.createWithMapping.mockResolvedValue({ placeId: 'place-new', countryId: countryScope.countryId });
    geoapify.details.mockResolvedValue({ name: 'Trusted place', latitude: 41.4, longitude: 2.1, countryIso2: 'ES', wikidataQid: null });
    wikimedia.resolve.mockResolvedValue(new Map());
    wikimedia.resolveEnrichment.mockResolvedValue(new Map());
  });

  it('returns all successful groups with requested City context and precise destination categories', async () => {
    const response = await service.discover({ countryId: countryScope.countryId, cityId: cityScope.cityId });

    expect(geoapify.search).toHaveBeenCalledTimes(4);
    expect(geoapify.search).toHaveBeenNthCalledWith(1, expect.objectContaining({
      categories: [
        'tourism.sights.archaeological_site',
        'tourism.sights.castle',
        'tourism.sights.fort',
        'tourism.sights.monastery',
        'tourism.sights.place_of_worship',
        'tourism.sights.ruines',
        'tourism.sights.tower',
        'entertainment.theme_park',
        'entertainment.water_park',
      ],
      scope: cityScope,
    }));
    expect(geoapify.search).toHaveBeenNthCalledWith(2, expect.objectContaining({
      categories: ['entertainment.museum'], scope: cityScope,
    }));
    expect(geoapify.search).toHaveBeenNthCalledWith(3, expect.objectContaining({
      categories: ['leisure.park', 'national_park', 'natural.protected_area'], scope: cityScope,
    }));
    expect(geoapify.search).toHaveBeenNthCalledWith(4, expect.objectContaining({
      categories: ['heritage.unesco'], scope: cityScope,
    }));
    expect(geoapify.search).not.toHaveBeenCalledWith(expect.objectContaining({
      categories: expect.arrayContaining(['religion.place_of_worship']),
    }));
    expect(GEOAPIFY_CATEGORIES_BY_DISCOVERY_GROUP).not.toEqual(expect.objectContaining({
      [EPlaceDiscoveryGroup.SIGHTS_LANDMARKS]: expect.arrayContaining([
        'tourism.sights',
        'tourism.attraction',
      ]),
    }));
    expect(Object.keys(response.groups)).toEqual(PLACE_DISCOVERY_GROUPS);
    expect(response.unavailableGroups).toEqual([]);
    for (const group of PLACE_DISCOVERY_GROUPS) {
      expect(response.groups[group]).toEqual([expect.objectContaining({
        groups: [group], requestedCityId: cityScope.cityId, address: 'Otsu, Japan',
      })]);
      expect(response.groups[group]?.[0]).not.toHaveProperty('cityId');
      expect(response.groups[group]?.[0]).not.toHaveProperty('rank');
    }
  });

  it('preserves provider order within each successful Discovery group', async () => {
    geoapify.search.mockResolvedValue({
      features: [
        namedFeature,
        {
          properties: { place_id: 'geoapify-park', name: 'Park Güell', country_code: 'es' },
          geometry: { coordinates: [2.1527, 41.4145] },
        },
      ],
    });

    const response = await service.discover({ countryId: countryScope.countryId, cityId: cityScope.cityId });

    expect(response.groups[EPlaceDiscoveryGroup.SIGHTS_LANDMARKS]).toEqual([
      expect.objectContaining({ externalId: 'geoapify-sagrada', requestedCityId: cityScope.cityId }),
      expect.objectContaining({ externalId: 'geoapify-park', requestedCityId: cityScope.cityId }),
    ]);
  });

  it('extracts a deterministic QID, deduplicates resolution, and keeps image data presentation-only', async () => {
    const image = {
      thumbnailUrl: 'https://upload.wikimedia.org/thumb.jpg',
      attributionUrl: 'https://commons.wikimedia.org/wiki/File:Example.jpg',
      attributionText: 'Example author - CC BY-SA 4.0',
    };
    wikimedia.resolveEnrichment.mockResolvedValue(new Map([['Q48435', {
      image,
      description: 'Basilique monumentale de Barcelone.',
    }]]));
    geoapify.search.mockResolvedValue({ features: [{
      ...namedFeature,
      properties: {
        ...namedFeature.properties,
        wiki_and_media: { wikidata: 'q48435' },
        datasource: { raw: { wikidata: 'Q99999' } },
      },
    }] });

    const response = await service.discover({ countryId: countryScope.countryId, cityId: cityScope.cityId });

    expect(wikimedia.resolveEnrichment).toHaveBeenCalledWith(['Q48435']);
    expect(response.groups[EPlaceDiscoveryGroup.SIGHTS_LANDMARKS]?.[0]).toEqual(expect.objectContaining({ image }));
    expect(response.groups[EPlaceDiscoveryGroup.SIGHTS_LANDMARKS]?.[0]).toHaveProperty('description', 'Basilique monumentale de Barcelone.');
    expect(response.groups[EPlaceDiscoveryGroup.SIGHTS_LANDMARKS]?.[0]).not.toHaveProperty('wikidataQid');
    expect(materialization.createWithMapping).not.toHaveBeenCalled();
  });

  it('falls back to datasource.raw and ignores invalid QIDs', async () => {
    geoapify.search.mockResolvedValue({ features: [
      { ...namedFeature, properties: { ...namedFeature.properties, wiki_and_media: { wikidata: 'invalid' }, datasource: { raw: { wikidata: 'Q48435' } } } },
      { ...namedFeature, properties: { ...namedFeature.properties, place_id: 'invalid-qid', wiki_and_media: { wikidata: 'not-a-qid' } } },
    ] });

    await service.discover({ countryId: countryScope.countryId, cityId: cityScope.cityId });

    expect(wikimedia.resolveEnrichment).toHaveBeenCalledWith(['Q48435']);
  });

  it('keeps Wikimedia failure best-effort and does not expose QIDs through Search', async () => {
    wikimedia.resolveEnrichment.mockRejectedValue(new Error('Wikimedia unavailable'));
    geoapify.geocode.mockResolvedValue({ features: [{
      ...namedFeature,
      properties: { ...namedFeature.properties, wiki_and_media: { wikidata: 'Q48435' } },
    }] });

    await expect(service.discover({ countryId: countryScope.countryId, cityId: cityScope.cityId }))
      .resolves.toEqual(expect.objectContaining({ groups: expect.any(Object) }));
    const search = await service.search({ countryId: countryScope.countryId, cityId: cityScope.cityId, q: 'Sagrada' });
    expect(search[0]).not.toHaveProperty('wikidataQid');
    expect(search[0]).not.toHaveProperty('image');
  });

  it('uses Forward Geocoding and preserves the candidate contract while filtering malformed provider results', async () => {
    geoapify.geocode.mockResolvedValue({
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

    expect(geoapify.geocode).toHaveBeenCalledWith({ query: 'Sagrada Família', scope: cityScope });
    expect(geoapify.search).not.toHaveBeenCalled();
    expect(candidates).toEqual([
      expect.objectContaining({ externalId: 'geoapify-sagrada', requestedCityId: cityScope.cityId }),
      expect.objectContaining({ externalId: 'normalized-id', requestedCityId: cityScope.cityId }),
    ]);
    expect(candidates[0]).not.toHaveProperty('cityId');
  });

  it('starts all discovery-group requests before any provider response settles', async () => {
    const resolvers: Array<(response: IGeoapifyPlacesResponse) => void> = [];
    geoapify.search.mockImplementation(() => new Promise((resolve) => resolvers.push(resolve)));

    const discovery = service.discover({ countryId: countryScope.countryId, cityId: cityScope.cityId });
    await new Promise<void>((resolve) => setImmediate(resolve));

    expect(geoapify.search).toHaveBeenCalledTimes(4);
    for (const resolve of resolvers) resolve({ features: [namedFeature] });

    await expect(discovery).resolves.toEqual(expect.objectContaining({
      groups: expect.objectContaining({
        [EPlaceDiscoveryGroup.CULTURE_MUSEUMS]: [expect.objectContaining({
          externalId: 'geoapify-sagrada',
          requestedCityId: cityScope.cityId,
        })],
      }),
      unavailableGroups: [],
    }));
  });

  it('returns successful and empty groups while marking failed groups unavailable with safe diagnostics', async () => {
    const loggerError = jest.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
    geoapify.search
      .mockResolvedValueOnce({ features: [namedFeature] })
      .mockRejectedValueOnce(new GeoapifyProviderError('provider-http', 429))
      .mockRejectedValueOnce(new GeoapifyProviderError('timeout', null))
      .mockResolvedValueOnce({ features: [] });

    const response = await service.discover({ countryId: countryScope.countryId, cityId: cityScope.cityId });

    expect(Object.keys(response.groups)).toEqual([
      EPlaceDiscoveryGroup.SIGHTS_LANDMARKS,
      EPlaceDiscoveryGroup.HERITAGE,
    ]);
    expect(response.groups[EPlaceDiscoveryGroup.HERITAGE]).toEqual([]);
    expect(response.unavailableGroups).toEqual([
      EPlaceDiscoveryGroup.CULTURE_MUSEUMS,
      EPlaceDiscoveryGroup.NATURE_PARKS,
    ]);
    expect(loggerError).toHaveBeenCalledTimes(2);
    expect(loggerError).toHaveBeenCalledWith(
      'Place provider request failed: operation=discover group=culture-museums failureClass=provider-http providerStatus=429',
    );
    expect(loggerError).toHaveBeenCalledWith(
      'Place provider request failed: operation=discover group=nature-parks failureClass=timeout',
    );
    loggerError.mockRestore();
  });

  it('returns safe 503 after all groups fail without aggregate duplicate logging', async () => {
    const loggerError = jest.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
    geoapify.search.mockRejectedValue(new GeoapifyProviderError('network', null));

    await expect(service.discover({ countryId: countryScope.countryId, cityId: cityScope.cityId }))
      .rejects.toThrow(ServiceUnavailableException);

    expect(geoapify.search).toHaveBeenCalledTimes(4);
    expect(loggerError).toHaveBeenCalledTimes(4);
    expect(loggerError).toHaveBeenCalledWith(
      'Place provider request failed: operation=discover group=heritage failureClass=network',
    );
    loggerError.mockRestore();
  });

  it('rejects unavailable Country and cross-country City scopes before calling Geoapify', async () => {
    geography.findCountryScope.mockResolvedValueOnce(null);
    await expect(service.discover({ countryId: 'missing', cityId: cityScope.cityId })).rejects.toThrow(NotFoundException);

    geography.findCityScope.mockResolvedValueOnce(null);
    await expect(service.discover({ countryId: countryScope.countryId, cityId: 'missing-city' }))
      .rejects.toThrow(NotFoundException);

    geography.findCityScope.mockResolvedValueOnce({ ...cityScope, countryId: 'country-fr', countryIso2: 'FR' });
    await expect(service.discover({ countryId: countryScope.countryId, cityId: cityScope.cityId })).rejects.toThrow(BadRequestException);
    expect(geoapify.search).not.toHaveBeenCalled();
  });

  it('reuses an existing provider mapping without resolving or changing its canonical City', async () => {
    materialization.findProviderMapping.mockResolvedValue({ placeId: 'place-existing', countryId: countryScope.countryId });

    await expect(service.materialize({ provider: 'geoapify', externalId: 'geo-id', expectedCountryId: countryScope.countryId }))
      .resolves.toEqual({ placeId: 'place-existing' });

    expect(geoapify.details).not.toHaveBeenCalled();
    expect(materialization.createWithMapping).not.toHaveBeenCalled();
  });

  it('creates a Country-verified Place from trusted details using the submitted provider identity', async () => {
    geoapify.details.mockResolvedValue({ name: 'Trusted place', latitude: 41.4, longitude: 2.1, countryIso2: 'ES', wikidataQid: 'Q48435' });
    await expect(service.materialize({ provider: 'geoapify', externalId: 'submitted-id', expectedCountryId: countryScope.countryId }))
      .resolves.toEqual({ placeId: 'place-new' });

    expect(geoapify.details).toHaveBeenCalledWith('submitted-id');
    expect(materialization.createWithMapping).toHaveBeenCalledWith({
      provider: 'geoapify', externalId: 'submitted-id', countryId: countryScope.countryId,
      name: 'Trusted place', latitude: 41.4, longitude: 2.1, wikidataQid: 'Q48435',
    });
  });

  it('reports a Wikidata identity collision without merging canonical Places', async () => {
    geoapify.details.mockResolvedValue({ name: 'Trusted place', latitude: 41.4, longitude: 2.1, countryIso2: 'ES', wikidataQid: 'Q48435' });
    materialization.createWithMapping.mockRejectedValue(new PlaceIdentityConflictError());

    await expect(service.materialize({ provider: 'geoapify', externalId: 'submitted-id', expectedCountryId: countryScope.countryId }))
      .rejects.toThrow('Place identity is already mapped to another Place.');
  });

  it('rejects existing and provider Country mismatches without writes', async () => {
    materialization.findProviderMapping.mockResolvedValueOnce({ placeId: 'place-fr', countryId: 'country-fr' });
    await expect(service.materialize({ provider: 'geoapify', externalId: 'geo-id', expectedCountryId: countryScope.countryId }))
      .rejects.toThrow(UnprocessableEntityException);
    expect(geoapify.details).not.toHaveBeenCalled();

    materialization.findProviderMapping.mockResolvedValueOnce(null);
    materialization.findCountryByIso2.mockResolvedValueOnce({ id: 'country-fr', iso2: 'FR' });
    await expect(service.materialize({ provider: 'geoapify', externalId: 'geo-id', expectedCountryId: countryScope.countryId }))
      .rejects.toThrow(UnprocessableEntityException);
    expect(materialization.createWithMapping).not.toHaveBeenCalled();
  });

  it('recovers the known mapping conflict by returning the winner without swallowing other errors', async () => {
    materialization.createWithMapping.mockRejectedValueOnce(new PlaceMaterializationConflictError());
    materialization.findProviderMapping.mockResolvedValueOnce(null).mockResolvedValueOnce({
      placeId: 'place-winner', countryId: countryScope.countryId,
    });
    await expect(service.materialize({ provider: 'geoapify', externalId: 'geo-id', expectedCountryId: countryScope.countryId }))
      .resolves.toEqual({ placeId: 'place-winner' });
  });

  it('keeps a known collision without a committed winner as a technical error', async () => {
    const conflict = new PlaceMaterializationConflictError();
    materialization.createWithMapping.mockRejectedValueOnce(conflict);
    materialization.findProviderMapping.mockResolvedValue(null);
    await expect(service.materialize({ provider: 'geoapify', externalId: 'geo-id', expectedCountryId: countryScope.countryId }))
      .rejects.toBe(conflict);
  });

  it('preserves provider Country verification as a semantic 422', async () => {
    geoapify.details.mockRejectedValue(new GeoapifyPlaceDetailsError('invalid-country'));

    await expect(service.materialize({ provider: 'geoapify', externalId: 'geo-id', expectedCountryId: countryScope.countryId }))
      .rejects.toThrow(UnprocessableEntityException);
    expect(materialization.createWithMapping).not.toHaveBeenCalled();
  });

  it('does not convert unrelated persistence failures into concurrency success', async () => {
    const persistenceFailure = new Error('persistence unavailable');
    materialization.createWithMapping.mockRejectedValue(persistenceFailure);

    await expect(service.materialize({ provider: 'geoapify', externalId: 'geo-id', expectedCountryId: countryScope.countryId }))
      .rejects.toThrow(persistenceFailure);
  });

  it('maps structurally invalid provider details to a safe 503', async () => {
    const loggerError = jest.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
    geoapify.details.mockRejectedValue(new GeoapifyProviderError('invalid-payload', null));

    await expect(service.materialize({ provider: 'geoapify', externalId: 'geo-id', expectedCountryId: countryScope.countryId }))
      .rejects.toThrow(ServiceUnavailableException);
    expect(loggerError).toHaveBeenCalledWith(
      'Place provider request failed: operation=materialize failureClass=invalid-payload',
    );
    loggerError.mockRestore();
  });

  it('maps a materialization provider failure to a safe 503 with one safe diagnostic', async () => {
    const loggerError = jest.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
    geoapify.details.mockRejectedValue(new GeoapifyProviderError('provider-http', 429));

    await expect(service.materialize({ provider: 'geoapify', externalId: 'geo-id', expectedCountryId: countryScope.countryId }))
      .rejects.toThrow(ServiceUnavailableException);

    expect(loggerError).toHaveBeenCalledTimes(1);
    expect(loggerError).toHaveBeenCalledWith(
      'Place provider request failed: operation=materialize failureClass=provider-http providerStatus=429',
    );
    loggerError.mockRestore();
  });
});
