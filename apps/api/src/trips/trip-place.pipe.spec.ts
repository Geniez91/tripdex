import { BadRequestException } from '@nestjs/common';
import { TripIdParamsPipe, TripPlaceInputPipe, TripPlaceParamsPipe } from './trip-place.pipe.js';

describe('TripPlace pipes', () => {
  const tripId = '11111111-1111-4111-8111-111111111111';
  const placeId = '22222222-2222-4222-8222-222222222222';

  it('accepts only a canonical Place ID in the add request', () => {
    expect(new TripPlaceInputPipe().transform({ placeId })).toEqual({ placeId });
  });

  it.each([
    undefined,
    {},
    { placeId: '' },
    { placeId: 'not-a-uuid' },
    { placeId, cityId: 'attacker-controlled' },
  ])('rejects invalid add input %#', (input) => {
    expect(() => new TripPlaceInputPipe().transform(input)).toThrow(
      BadRequestException,
    );
  });

  it('requires UUID path identifiers', () => {
    expect(new TripIdParamsPipe().transform({ tripId })).toEqual({ tripId });
    expect(new TripPlaceParamsPipe().transform({ tripId, placeId })).toEqual({
      tripId,
      placeId,
    });
    expect(() => new TripPlaceParamsPipe().transform({ tripId, placeId: 'bad' })).toThrow(
      BadRequestException,
    );
  });
});
