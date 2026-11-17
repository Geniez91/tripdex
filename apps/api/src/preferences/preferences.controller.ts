import { BadRequestException, Body, Controller, Get, Header, Param, Patch, UseGuards } from '@nestjs/common';
import { CurrentUser } from '../auth/decorators/current-user.decorator.js';
import { AuthGuard } from '../auth/guards/auth.guard.js';
import type { ITripDexUser } from '../users/types/tripdex-user.js';
import { PreferencePatchPipe } from './preferences.pipe.js';
import { PreferencesService } from './preferences.service.js';
import type { TPreferencePatch } from './preferences.types.js';

@Controller('me/preferences')
@UseGuards(AuthGuard)
export class PreferencesController {
  constructor(private readonly preferences: PreferencesService) {}

  @Get()
  @Header('Cache-Control', 'private, no-store')
  get(@CurrentUser() user: ITripDexUser) {
    return this.preferences.forOwner(user.id);
  }

  @Patch(':kind/:entityId')
  @Header('Cache-Control', 'private, no-store')
  patch(
    @CurrentUser() user: ITripDexUser,
    @Param('kind') kind: string,
    @Param('entityId') entityId: string,
    @Body(PreferencePatchPipe) patch: TPreferencePatch,
  ) {
    if (kind !== 'countries' && kind !== 'cities' && kind !== 'places') {
      throw new BadRequestException('Invalid preference kind.');
    }
    if (!/^[A-Za-z0-9_-]{1,128}$/.test(entityId)) {
      throw new BadRequestException('Invalid destination ID.');
    }
    return this.preferences.patch(user.id, kind, entityId, patch);
  }
}
