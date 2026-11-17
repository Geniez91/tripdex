import { Controller, Get, Header, UseGuards } from '@nestjs/common';
import { AuthGuard } from '../auth/guards/auth.guard.js';
import { CurrentUser } from '../auth/decorators/current-user.decorator.js';
import type { ITripDexUser } from '../users/types/tripdex-user.js';
import { DexRepository } from './dex.repository.js';

@Controller('me/dex')
@UseGuards(AuthGuard)
export class DexController {
  constructor(private readonly dex: DexRepository) {}

  @Get()
  @Header('Cache-Control', 'private, no-store')
  get(@CurrentUser() user: ITripDexUser) {
    return this.dex.forOwner(user.id);
  }
}
