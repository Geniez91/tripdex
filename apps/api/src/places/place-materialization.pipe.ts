import { BadRequestException, Injectable } from '@nestjs/common';
import type { PipeTransform } from '@nestjs/common';
import type { IPlaceMaterializationDto } from './dto/place-materialization.dto.js';

function record(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new BadRequestException('Place materialization input is required.');
  }
  return value as Record<string, unknown>;
}

function identifier(value: unknown, field: string, maxLength: number): string {
  if (typeof value !== 'string' || !value.trim() || value.length > maxLength) {
    throw new BadRequestException(`${field} must be a valid identifier.`);
  }
  return value.trim();
}

@Injectable()
export class PlaceMaterializationPipe implements PipeTransform<unknown, IPlaceMaterializationDto> {
  transform(value: unknown): IPlaceMaterializationDto {
    const input = record(value);
    if (Object.keys(input).some((key) => !['provider', 'externalId', 'expectedCountryId'].includes(key))) {
      throw new BadRequestException('Unknown Place materialization input field.');
    }
    if (input.provider !== 'geoapify') {
      throw new BadRequestException('Unsupported Place provider.');
    }
    return {
      provider: 'geoapify',
      externalId: identifier(input.externalId, 'externalId', 512),
      expectedCountryId: identifier(input.expectedCountryId, 'expectedCountryId', 128),
    };
  }
}
