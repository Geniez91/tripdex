import { BadRequestException, Injectable, type PipeTransform } from '@nestjs/common';
import type { ITripVisibilityDto } from './dto/trip-visibility.dto.js';

@Injectable()
export class TripVisibilityPipe implements PipeTransform<unknown, ITripVisibilityDto> {
  transform(value: unknown): ITripVisibilityDto {
    if (
      !value || typeof value !== 'object' || Array.isArray(value) ||
      Object.keys(value).length !== 1 || !Object.hasOwn(value, 'visibility') ||
      !('visibility' in value)
    ) {
      throw new BadRequestException('Only visibility is accepted.');
    }

    const { visibility } = value;
    if (visibility !== 'private' && visibility !== 'friends' && visibility !== 'public') {
      throw new BadRequestException('Invalid trip visibility.');
    }

    return { visibility };
  }
}
