import { jest } from '@jest/globals';
import { GeoapifyProviderError } from './geoapify-provider-error.js';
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

  it('sends localized query text with a canonical Country and City filter while keeping the key server-side', async () => {
    fetchMock.mockResolvedValue(new Response(JSON.stringify({ features: [] }), { status: 200 }));
    const service = new GeoapifyPlacesService();

    await expect(service.search({ categories: ['tourism.sights'], scope, query: 'Sagrada Família' })).resolves.toEqual({ features: [] });

    const [url] = fetchMock.mock.calls[0];
    const requestUrl = new URL(String(url));
    expect(requestUrl.searchParams.get('name')).toBe('Sagrada Família');
    expect(requestUrl.searchParams.get('filter')).toBe('countrycode:es|circle:2.1686,41.3874,15000');
    expect(requestUrl.searchParams.get('categories')).toBe('tourism.sights');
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
});
