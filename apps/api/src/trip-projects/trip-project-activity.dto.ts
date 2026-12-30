import { BadRequestException, Injectable, ParseUUIDPipe, type PipeTransform } from '@nestjs/common';

export interface ITripProjectActivityInput {
  title: string;
  description: string;
  location: string;
  imageUrl: string | null;
  placeId: string | null;
  day: number;
  position: number;
  startTime: string | null;
  endTime: string | null;
  timeZone: string;
}

@Injectable()
export class TripProjectActivityPipe implements PipeTransform<unknown, Promise<ITripProjectActivityInput>> {
  async transform(value: unknown): Promise<ITripProjectActivityInput> {
    if (!value || typeof value !== 'object' || Array.isArray(value)) {
      throw new BadRequestException('Invalid activity.');
    }
    const body = value as Record<string, unknown>;
    const string = (key: string, limit: number, optional = false) => {
      const field = body[key] ?? (optional ? '' : undefined);
      if (typeof field !== 'string' || field.trim().length > limit) throw new BadRequestException('Invalid activity text.');
      return field.trim();
    };
    const time = (key: string) => {
      const field = string(key, 5, true);
      if (field && !/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(field)) throw new BadRequestException('Invalid activity time.');
      return field || null;
    };
    const day = body.day;
    const position = body.position;
    if (typeof day !== 'number' || !Number.isInteger(day) || day < 1 || day > 3660
      || typeof position !== 'number' || !Number.isInteger(position) || position < 0 || position > 2147483647) {
      throw new BadRequestException('Invalid activity position.');
    }
    const title = string('title', 160);
    const startTime = time('startTime');
    const endTime = time('endTime');
    if (!title || (endTime && (!startTime || endTime <= startTime))) throw new BadRequestException('Invalid title or time range.');
    const timeZone = string('timeZone', 100);
    try { new Intl.DateTimeFormat('en', { timeZone }); }
    catch { throw new BadRequestException('Invalid time zone.'); }
    const placeId = string('placeId', 36, true) || null;
    if (placeId) await new ParseUUIDPipe().transform(placeId, { type: 'body', data: 'placeId' });
    const imageUrl = string('imageUrl', 2048, true) || null;
    if (imageUrl) {
      try {
        const url = new URL(imageUrl);
        if (url.protocol !== 'https:' || url.username || url.password) throw new Error();
      } catch { throw new BadRequestException('Invalid image URL.'); }
    }
    return {
      title, day, position, startTime, endTime, timeZone, placeId, imageUrl,
      description: string('description', 2000, true), location: string('location', 200, true),
    };
  }
}
