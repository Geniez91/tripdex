import { BadRequestException, Injectable } from '@nestjs/common';
import type { PipeTransform } from '@nestjs/common';
import type {
  IPlaceDiscoveryQueryDto,
  IPlaceSearchQueryDto,
} from './dto/place-discovery-query.dto.js';

function record(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new BadRequestException('Query parameters are required.');
  }
  return value as Record<string, unknown>;
}

function optionalCityId(value: unknown): string | null {
  if (value === undefined) return null;
  if (typeof value !== 'string' || !value.trim() || value.length > 128) {
    throw new BadRequestException('cityId must be a valid identifier.');
  }
  return value;
}

@Injectable()
export class PlaceDiscoveryQueryPipe
  implements PipeTransform<unknown, IPlaceDiscoveryQueryDto>
{
  transform(value: unknown): IPlaceDiscoveryQueryDto {
    const input = record(value);
    if (Object.keys(input).some((key) => !['countryId', 'cityId'].includes(key))) {
      throw new BadRequestException('Unknown Place discovery query parameter.');
    }
    if (
      typeof input.countryId !== 'string' ||
      !input.countryId.trim() ||
      input.countryId.length > 128
    ) {
      throw new BadRequestException('countryId must be a valid identifier.');
    }
    return { countryId: input.countryId, cityId: optionalCityId(input.cityId) };
  }
}

@Injectable()
export class PlaceSearchQueryPipe
  implements PipeTransform<unknown, IPlaceSearchQueryDto>
{
  transform(value: unknown): IPlaceSearchQueryDto {
    const input = record(value);
    if (Object.keys(input).some((key) => !['countryId', 'cityId', 'q'].includes(key))) {
      throw new BadRequestException('Unknown Place search query parameter.');
    }
    const scope = new PlaceDiscoveryQueryPipe().transform({
      countryId: input.countryId,
      cityId: input.cityId,
    });
    if (typeof input.q !== 'string' || !input.q.trim() || input.q.trim().length > 160) {
      throw new BadRequestException('q must contain between 1 and 160 characters.');
    }
    return { ...scope, q: input.q.trim() };
  }
}
