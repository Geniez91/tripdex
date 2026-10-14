export class PlaceIdentityConflictError extends Error {
  constructor() {
    super('The external Place identity is already mapped to another Place.');
  }
}