import { BadRequestException, Injectable } from '@nestjs/common';
import type { PipeTransform } from '@nestjs/common';
import type {
  ITripIdParamsDto,
  ITripPlaceInputDto,
  ITripPlaceParamsDto,
} from './dto/trip-place.dto.js';

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function uuid(value: unknown, field: string): string {
  if (typeof value !== 'string' || !UUID_PATTERN.test(value)) {
    throw new BadRequestException(`${field} must be a UUID.`);
  }
  return value;
}

@Injectable()
export class TripPlaceInputPipe
  implements PipeTransform<unknown, ITripPlaceInputDto>
{
  transform(value: unknown): ITripPlaceInputDto {
    if (!value || typeof value !== 'object' || Array.isArray(value)) {
      throw new BadRequestException('Trip Place input is required.');
    }
    const input = value as Record<string, unknown>;
    if (Object.keys(input).length !== 1 || !('placeId' in input)) {
      throw new BadRequestException('Only placeId is accepted.');
    }
    return { placeId: uuid(input.placeId, 'placeId') };
  }
}

@Injectable()
export class TripPlaceParamsPipe
  implements PipeTransform<unknown, ITripPlaceParamsDto>
{
  transform(value: unknown): ITripPlaceParamsDto {
    if (!value || typeof value !== 'object' || Array.isArray(value)) {
      throw new BadRequestException('Trip Place parameters are required.');
    }
    const params = value as Record<string, unknown>;
    return {
      tripId: uuid(params.tripId, 'tripId'),
      placeId: uuid(params.placeId, 'placeId'),
    };
  }
}

@Injectable()
export class TripIdParamsPipe implements PipeTransform<unknown, ITripIdParamsDto> {
  transform(value: unknown): ITripIdParamsDto {
    if (!value || typeof value !== 'object' || Array.isArray(value)) {
      throw new BadRequestException('Trip parameters are required.');
    }
    const params = value as Record<string, unknown>;
    return { tripId: uuid(params.tripId, 'tripId') };
  }
}
