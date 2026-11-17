import { Injectable, NotFoundException, UnprocessableEntityException } from '@nestjs/common';
import { PreferencesRepository } from './preferences.repository.js';
import type { TPreferenceKind, TPreferencePatch } from './preferences.types.js';

@Injectable()
export class PreferencesService {
  constructor(private readonly repository: PreferencesRepository) {}

  forOwner(owner: string) {
    return this.repository.forOwner(owner);
  }

  async patch(owner: string, kind: TPreferenceKind, entityId: string, patch: TPreferencePatch) {
    const result = await this.repository.patch(owner, kind, entityId, patch);
    if (result === 'missing') throw new NotFoundException('Destination not found.');
    if (result === 'visit-required') {
      throw new UnprocessableEntityException({
        code: 'FAVORITE_REQUIRES_VISIT',
        message: 'Visit this destination before adding it to Favorites.',
      });
    }
    return { kind, entityId, ...result };
  }
}
