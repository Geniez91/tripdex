import { BadRequestException, Injectable } from '@nestjs/common';
import type { PipeTransform } from '@nestjs/common';

@Injectable()
export class TripCityIdPipe implements PipeTransform<unknown, string> {
  transform(value: unknown): string {
    if (typeof value !== 'string' || !value.trim() || value.length > 128) {
      throw new BadRequestException('A valid cityId is required.');
    }
    return value;
  }
}
