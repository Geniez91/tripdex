import type { TGeoapifyPlaceDetailsErrorCode } from './types/place-materialization.js';

export type { TGeoapifyPlaceDetailsErrorCode } from './types/place-materialization.js';

export class GeoapifyPlaceDetailsError extends Error {
  constructor(readonly code: TGeoapifyPlaceDetailsErrorCode) {
    super('Geoapify Place details are invalid.');
  }
}
