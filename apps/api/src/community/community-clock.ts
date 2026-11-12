import { utcToday } from '../trips/travel-date.js';
import { Injectable } from '@nestjs/common';

@Injectable()
export class CommunityClock {
  today(): string {
    return utcToday();
  }
}
