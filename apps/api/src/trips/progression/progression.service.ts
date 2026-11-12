import { Injectable } from '@nestjs/common';
import type { IProgressionResponseDto } from './dto/progression-response.dto.js';
import { utcToday } from '../travel-date.js';
import { calculateProgression } from './progression-calculations.js';
import { ProgressionRepository } from './progression.repository.js';

@Injectable()
export class ProgressionService {
  constructor(private readonly progression: ProgressionRepository) {}

  async forUser(userId: string): Promise<IProgressionResponseDto> {
    const today = utcToday();
    const snapshot = await this.progression.snapshot(userId);
    return calculateProgression(snapshot, today);
  }
}
