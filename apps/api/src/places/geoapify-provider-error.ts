import type { TGeoapifyFailureClass } from './types/place-discovery.js';

export class GeoapifyProviderError extends Error {
  constructor(
    readonly failureClass: TGeoapifyFailureClass,
    readonly providerStatus: number | null,
  ) {
    super('Geoapify Place provider request failed.');
  }
}
