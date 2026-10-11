import { Injectable } from '@nestjs/common';
import { GeoapifyProviderError } from './geoapify-provider-error.js';
import type {
  IGeoapifyPlacesResponse,
  IPlaceDiscoveryScope,
} from './types/place-discovery.js';

const GEOAPIFY_PLACES_URL = 'https://api.geoapify.com/v2/places';
export const GEOAPIFY_DISCOVERY_LIMIT = 8;
export const GEOAPIFY_CITY_RADIUS_METERS = 15_000;

export interface IGeoapifyPlacesRequest {
  categories: string[];
  scope: IPlaceDiscoveryScope;
  query?: string;
}

@Injectable()
export class GeoapifyPlacesService {
  async search(request: IGeoapifyPlacesRequest): Promise<IGeoapifyPlacesResponse> {
    const apiKey = process.env.GEOAPIFY_API_KEY;
    if (!apiKey) {
      throw new GeoapifyProviderError('configuration', null);
    }
    const url = new URL(GEOAPIFY_PLACES_URL);
    url.searchParams.set('categories', request.categories.join(','));
    url.searchParams.set('filter', this.filterFor(request.scope));
    url.searchParams.set('limit', String(GEOAPIFY_DISCOVERY_LIMIT));
    url.searchParams.set('apiKey', apiKey);
    if (request.query) url.searchParams.set('name', request.query);
    try {
      const response = await fetch(url, { signal: AbortSignal.timeout(10_000) });
      if (!response.ok) throw new GeoapifyProviderError('provider-http', response.status);
      const payload = await this.decodeResponse(response);
      if (!this.isResponse(payload)) throw new GeoapifyProviderError('invalid-payload', null);
      return payload;
    } catch (error) {
      if (error instanceof GeoapifyProviderError) throw error;
      throw new GeoapifyProviderError(this.failureClassFor(error), null);
    }
  }

  private async decodeResponse(response: Response): Promise<unknown> {
    try {
      return await response.json();
    } catch {
      throw new GeoapifyProviderError('invalid-json', null);
    }
  }

  private isResponse(payload: unknown): payload is IGeoapifyPlacesResponse {
    return !!payload && typeof payload === 'object' &&
      Array.isArray((payload as { features?: unknown }).features);
  }

  private filterFor(scope: IPlaceDiscoveryScope): string {
    const country = `countrycode:${scope.countryIso2.toLowerCase()}`;
    if (scope.latitude === null || scope.longitude === null) return country;
    return `${country}|circle:${scope.longitude},${scope.latitude},${GEOAPIFY_CITY_RADIUS_METERS}`;
  }

  private failureClassFor(error: unknown): 'timeout' | 'network' {
    if (error instanceof DOMException && (error.name === 'AbortError' || error.name === 'TimeoutError')) {
      return 'timeout';
    }
    return 'network';
  }
}
