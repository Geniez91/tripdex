import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  Header,
  HttpCode,
  Param,
  Post,
  Query,
  Put,
  UseGuards,
} from '@nestjs/common';
import { AuthGuard } from '../auth/guards/auth.guard.js';
import { CurrentUser } from '../auth/decorators/current-user.decorator.js';
import type { ITripDexUser } from '../users/types/tripdex-user.js';
import { RelationshipsRepository } from './relationships.repository.js';

@Controller('me')
@UseGuards(AuthGuard)
export class RelationshipsController {
  constructor(private readonly connections: RelationshipsRepository) {}
  @Get('travelers')
  @Header('Cache-Control', 'private, no-store')
  search(
    @CurrentUser() user: ITripDexUser,
    @Query('q') input: unknown,
    @Query('after') after?: unknown,
  ) {
    const prefix = typeof input === 'string' ? input.trim().toLowerCase() : '';
    if (!/^[a-z0-9_]{3,30}$/.test(prefix))
      throw new BadRequestException('Préfixe de pseudo invalide.');
    if (after !== undefined && (typeof after !== 'string' ||
        !/^[a-z0-9_]{3,30}$/.test(after) || !after.startsWith(prefix)))
      throw new BadRequestException('Pagination invalide.');
    return this.connections.search(user.id, prefix, after ?? '');
  }

  @Get('relationships')
  @Header('Cache-Control', 'private, no-store')
  list(@CurrentUser() user: ITripDexUser) {
    return this.connections.list(user.id);
  }

  @Get('blocks')
  @Header('Cache-Control', 'private, no-store')
  blocks(@CurrentUser() user: ITripDexUser) {
    return this.connections.blocks(user.id);
  }

  @Get('profile-visibility')
  @Header('Cache-Control', 'private, no-store')
  privacy(@CurrentUser() user: ITripDexUser) {
    return this.connections.privacy(user.id);
  }

  @Post('relationships/:username')
  @Header('Cache-Control', 'private, no-store')
  @HttpCode(204)
  request(
    @CurrentUser() user: ITripDexUser,
    @Param('username') username: string,
  ) {
    return this.connections.change(user.id, username, 'request');
  }

  @Post('relationships/:username/accept')
  @Header('Cache-Control', 'private, no-store')
  @HttpCode(204)
  accept(
    @CurrentUser() user: ITripDexUser,
    @Param('username') username: string,
  ) {
    return this.connections.change(user.id, username, 'accept');
  }

  @Delete('relationships/:username')
  @Header('Cache-Control', 'private, no-store')
  @HttpCode(204)
  remove(
    @CurrentUser() user: ITripDexUser,
    @Param('username') username: string,
  ) {
    return this.connections.change(user.id, username, 'remove');
  }

  @Put('blocks/:username')
  @Header('Cache-Control', 'private, no-store')
  @HttpCode(204)
  block(
    @CurrentUser() user: ITripDexUser,
    @Param('username') username: string,
  ) {
    return this.connections.change(user.id, username, 'block');
  }

  @Delete('blocks/:username')
  @Header('Cache-Control', 'private, no-store')
  @HttpCode(204)
  unblock(
    @CurrentUser() user: ITripDexUser,
    @Param('username') username: string,
  ) {
    return this.connections.change(user.id, username, 'unblock');
  }

  @Put('profile-visibility')
  @HttpCode(204)
  @Header('Cache-Control', 'private, no-store')
  setPrivacy(
    @CurrentUser() user: ITripDexUser,
    @Body('profileVisibility') value: unknown,
  ) {
    if (value !== 'PRIVATE' && value !== 'FRIENDS' && value !== 'PUBLIC')
      throw new BadRequestException('Visibilité invalide.');
    return this.connections.setPrivacy(user.id, value);
  }
}
