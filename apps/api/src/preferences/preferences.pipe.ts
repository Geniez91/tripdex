import { BadRequestException, Injectable } from '@nestjs/common';
import type { PipeTransform } from '@nestjs/common';
import type { TPreferencePatch } from './preferences.types.js';

@Injectable()
export class PreferencePatchPipe implements PipeTransform<unknown, TPreferencePatch> {
  transform(value: unknown): TPreferencePatch {
    if (!value || typeof value !== 'object' || Array.isArray(value)) {
      throw new BadRequestException('Provide at least one preference.');
    }
    const entries = Object.entries(value);
    if (!entries.length || entries.some(([key, flag]) =>
      (key !== 'favorite' && key !== 'wantToGo') || typeof flag !== 'boolean'
    )) {
      throw new BadRequestException('Only boolean favorite and wantToGo fields are accepted.');
    }
    return Object.fromEntries(entries);
  }
}
