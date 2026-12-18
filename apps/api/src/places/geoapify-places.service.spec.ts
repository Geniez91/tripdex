import { jest } from '@jest/globals';
import { GeoapifyProviderError } from './geoapify-provider-error.js';
import { GeoapifyPlaceDetailsError } from './geoapify-place-details.error.js';
import { GeoapifyPlacesService } from './geoapify-places.service.js';

describe('GeoapifyPlacesService', () => {
  const originalKey = process.env.GEOAPIFY_API_KEY;
  const fetchMock = jest.spyOn(globalThis, 'fetch');
  const scope = {
    countryId: 'country-es', countryIso2: 'ES', cityId: 'city-barcelona', latitude: 41.3874, longitude: 2.1686,
  };

  beforeEach(() => {
    process.env.GEOAPIFY_API_KEY = 'test-only-key';
    fetchMock.mockReset();
  });
  afterAll(() => {
    if (originalKey === undefined) delete process.env.GEOAPIFY_API_KEY;
    else process.env.GEOAPIFY_API_KEY = originalKey;
    fetchMock.mockRestore();
  });

  it('uses Forward Geocoding with Country filtering and City proximity bias for known-Place text search', async () => {
    fetchMock.mockResolvedValue(new Response(JSON.stringify({ features: [] }), { status: 200 }));
    const service = new GeoapifyPlacesService();

    await expect(service.geocode({ query: 'Sagrada Família', scope })).resolves.toEqual({ features: [] });

    const [url] = fetchMock.mock.calls[0];
    const requestUrl = new URL(String(url));
    expect(requestUrl.pathname).toBe('/v1/geocode/search');
    expect(requestUrl.searchParams.get('text')).toBe('Sagrada Família');
    expect(requestUrl.searchParams.get('filter')).toBe('countrycode:es|circle:2.1686,41.3874,15000');
    expect(requestUrl.searchParams.get('bias')).toBe('proximity:2.1686,41.3874');
    expect(requestUrl.searchParams.get('format')).toBe('geojson');
    expect(requestUrl.searchParams.get('name')).toBeNull();
    expect(requestUrl.searchParams.get('categories')).toBeNull();
  });

  it('classifies provider failures without exposing request configuration', async () => {
    delete process.env.GEOAPIFY_API_KEY;
    await expect(new GeoapifyPlacesService().search({ categories: ['tourism.sights'], scope }))
      .rejects.toMatchObject({ failureClass: 'configuration', providerStatus: null });
    expect(fetchMock).not.toHaveBeenCalled();

    process.env.GEOAPIFY_API_KEY = 'test-only-key';
    fetchMock.mockRejectedValueOnce(new Error('network unavailable'));
    await expect(new GeoapifyPlacesService().search({ categories: ['tourism.sights'], scope }))
      .rejects.toMatchObject({ failureClass: 'network', providerStatus: null });

    fetchMock.mockResolvedValueOnce(new Response(JSON.stringify({ features: 'invalid' }), { status: 200 }));
    await expect(new GeoapifyPlacesService().search({ categories: ['tourism.sights'], scope }))
      .rejects.toMatchObject({ failureClass: 'invalid-payload', providerStatus: null });

    fetchMock.mockResolvedValueOnce(new Response('', { status: 429 }));
    await expect(new GeoapifyPlacesService().search({ categories: ['tourism.sights'], scope }))
      .rejects.toMatchObject({ failureClass: 'provider-http', providerStatus: 429 });
  });

  it('resolves exact Place Details using provider fields rather than client candidate data', async () => {
    fetchMock.mockResolvedValue(new Response(JSON.stringify({
      features: [{ properties: {
        feature_type: 'details', place_id: 'returned-id', name: 'Trusted Place',
        lat: 41.4, lon: 2.1, country_code: 'es',
        wiki_and_media: { wikidata: 'q48435' },
      } }],
    }), { status: 200 }));

    await expect(new GeoapifyPlacesService().details('submitted-id')).resolves.toEqual({
      name: 'Trusted Place', latitude: 41.4, longitude: 2.1, countryIso2: 'ES', wikidataQid: 'Q48435',
    });
    const [url] = fetchMock.mock.calls[0];
    expect(new URL(String(url)).searchParams.get('id')).toBe('submitted-id');
  });

  it('rejects incomplete Place Details without exposing raw provider data', async () => {
    fetchMock.mockResolvedValue(new Response(JSON.stringify({
      features: [{ properties: { feature_type: 'details', name: 'Incomplete', lat: 41.4, lon: 2.1 } }],
    }), { status: 200 }));

    await expect(new GeoapifyPlacesService().details('submitted-id'))
      .rejects.toMatchObject({ code: 'invalid-country' } satisfies Partial<GeoapifyPlaceDetailsError>);
  });

  it.each([
    { name: '', lat: 41.4, lon: 2.1 },
    { name: 'Invalid coordinates', lat: 91, lon: 2.1 },
    { name: 'Invalid coordinates', lat: 41.4, lon: Number.NaN },
  ])('classifies invalid required Place fields as provider invalid payload', async (properties) => {
    fetchMock.mockResolvedValue(new Response(JSON.stringify({
      features: [{ properties: { feature_type: 'details', country_code: 'es', ...properties } }],
    }), { status: 200 }));

    await expect(new GeoapifyPlacesService().details('submitted-id'))
      .rejects.toMatchObject({ failureClass: 'invalid-payload', providerStatus: null });
  });
});
