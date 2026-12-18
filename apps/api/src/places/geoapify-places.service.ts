import { Injectable } from '@nestjs/common';
import { GeoapifyPlaceDetailsError } from './geoapify-place-details.error.js';
import { GeoapifyProviderError } from './geoapify-provider-error.js';
import type {
  IGeoapifyPlacesResponse,
  IPlaceDiscoveryScope,
} from './types/place-discovery.js';
import type { IGeoapifyPlaceDetails } from './types/place-materialization.js';

const GEOAPIFY_PLACES_URL = 'https://api.geoapify.com/v2/places';
const GEOAPIFY_FORWARD_GEOCODING_URL = 'https://api.geoapify.com/v1/geocode/search';
const GEOAPIFY_PLACE_DETAILS_URL = 'https://api.geoapify.com/v2/place-details';
export const GEOAPIFY_DISCOVERY_LIMIT = 8;
export const GEOAPIFY_CITY_RADIUS_METERS = 15_000;

export interface IGeoapifyPlacesRequest {
  categories: string[];
  scope: IPlaceDiscoveryScope;
}

interface IGeoapifyGeocodingRequest {
  query: string;
  scope: IPlaceDiscoveryScope;
}

@Injectable()
export class GeoapifyPlacesService {
  async details(externalId: string): Promise<IGeoapifyPlaceDetails> {
    const apiKey = process.env.GEOAPIFY_API_KEY;
    if (!apiKey) throw new GeoapifyProviderError('configuration', null);
    const url = new URL(GEOAPIFY_PLACE_DETAILS_URL);
    url.searchParams.set('id', externalId);
    url.searchParams.set('apiKey', apiKey);
    const response = await this.fetchResponse(url);
    return this.normalizeDetails(response.features);
  }

  async search(request: IGeoapifyPlacesRequest): Promise<IGeoapifyPlacesResponse> {
    const apiKey = process.env.GEOAPIFY_API_KEY;
    if (!apiKey) {
      throw new GeoapifyProviderError('configuration', null);
    }
    const url = new URL(GEOAPIFY_PLACES_URL);
    url.searchParams.set('categories', request.categories.join(','));
    url.searchParams.set('filter', this.placesFilterFor(request.scope));
    url.searchParams.set('limit', String(GEOAPIFY_DISCOVERY_LIMIT));
    url.searchParams.set('apiKey', apiKey);
    return this.fetchResponse(url);
  }

  async geocode(request: IGeoapifyGeocodingRequest): Promise<IGeoapifyPlacesResponse> {
    const apiKey = process.env.GEOAPIFY_API_KEY;
    if (!apiKey) {
      throw new GeoapifyProviderError('configuration', null);
    }
    const url = new URL(GEOAPIFY_FORWARD_GEOCODING_URL);
    url.searchParams.set('text', request.query);
    url.searchParams.set('filter', this.placesFilterFor(request.scope));
    url.searchParams.set('format', 'geojson');
    url.searchParams.set('limit', String(GEOAPIFY_DISCOVERY_LIMIT));
    const bias = this.geocodingBiasFor(request.scope);
    if (bias) url.searchParams.set('bias', bias);
    url.searchParams.set('apiKey', apiKey);
    return this.fetchResponse(url);
  }

  private async fetchResponse(url: URL): Promise<IGeoapifyPlacesResponse> {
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

  private placesFilterFor(scope: IPlaceDiscoveryScope): string {
    const country = this.countryFilterFor(scope);
    if (scope.latitude === null || scope.longitude === null) return country;
    return `${country}|circle:${scope.longitude},${scope.latitude},${GEOAPIFY_CITY_RADIUS_METERS}`;
  }

  private countryFilterFor(scope: IPlaceDiscoveryScope): string {
    return `countrycode:${scope.countryIso2.toLowerCase()}`;
  }

  private geocodingBiasFor(scope: IPlaceDiscoveryScope): string | null {
    if (scope.latitude === null || scope.longitude === null) return null;
    return `proximity:${scope.longitude},${scope.latitude}`;
  }

  private failureClassFor(error: unknown): 'timeout' | 'network' {
    if (error instanceof DOMException && (error.name === 'AbortError' || error.name === 'TimeoutError')) {
      return 'timeout';
    }
    return 'network';
  }

  private normalizeDetails(features: unknown[]): IGeoapifyPlaceDetails {
    const feature = features.find((item) => {
      const properties = this.asRecord(this.asRecord(item)?.properties);
      return properties?.feature_type === 'details';
    });
    const properties = this.asRecord(this.asRecord(feature)?.properties);
    if (!properties) throw new GeoapifyPlaceDetailsError('missing-details');
    const name = properties.name;
    if (typeof name !== 'string' || !name.trim()) {
      throw new GeoapifyProviderError('invalid-payload', null);
    }
    const latitude = properties.lat;
    const longitude = properties.lon;
    if (
      typeof latitude !== 'number' || !Number.isFinite(latitude) || latitude < -90 || latitude > 90 ||
      typeof longitude !== 'number' || !Number.isFinite(longitude) || longitude < -180 || longitude > 180
    ) throw new GeoapifyProviderError('invalid-payload', null);
    const countryCode = properties.country_code;
    if (typeof countryCode !== 'string' || !/^[A-Za-z]{2}$/.test(countryCode)) {
      throw new GeoapifyPlaceDetailsError('invalid-country');
    }
    return {
      name: name.trim(),
      latitude,
      longitude,
      countryIso2: countryCode.toUpperCase(),
      wikidataQid: this.extractWikidataQid(properties),
    };
  }

  private extractWikidataQid(properties: Record<string, unknown>): string | null {
    const wikiAndMedia = this.asRecord(properties.wiki_and_media);
    const datasource = this.asRecord(properties.datasource);
    const datasourceRaw = this.asRecord(datasource?.raw);
    for (const value of [wikiAndMedia?.wikidata, datasourceRaw?.wikidata]) {
      if (typeof value === 'string' && /^Q\d+$/i.test(value.trim())) return value.trim().toUpperCase();
    }
    return null;
  }

  private asRecord(value: unknown): Record<string, unknown> | null {
    return value && typeof value === 'object' && !Array.isArray(value)
      ? value as Record<string, unknown>
      : null;
  }
}
