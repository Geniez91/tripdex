export class PlaceMaterializationConflictError extends Error {
  constructor() {
    super('Place provider mapping already exists.');
  }
}
