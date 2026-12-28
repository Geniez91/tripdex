import {
  Body, Controller, Delete, Get, Header, HttpCode, HttpStatus, Param, ParseUUIDPipe, Patch, Post, Put, Query, UseGuards,
} from '@nestjs/common';
import { CurrentUser } from '../auth/decorators/current-user.decorator.js';
import { AuthGuard } from '../auth/guards/auth.guard.js';
import type { ITripDexUser } from '../users/types/tripdex-user.js';
import {
  type IPersonalCollectionName, PersonalCollectionNamePipe, PersonalCollectionOffsetPipe, PersonalCollectionSearchPipe,
} from './personal-collection.dto.js';
import { PersonalCollectionService } from './personal-collection.service.js';

@Controller('me/dex/personal-collections')
@UseGuards(AuthGuard)
export class PersonalCollectionController {
  constructor(private readonly collections: PersonalCollectionService) {}

  @Get()
  @Header('Cache-Control', 'private, no-store')
  list(@CurrentUser() user: ITripDexUser, @Query('offset', PersonalCollectionOffsetPipe) offset: number) {
    return this.collections.list(user.id, offset);
  }

  @Get('places')
  @Header('Cache-Control', 'private, no-store')
  search(@Query('q', PersonalCollectionSearchPipe) query: string) {
    return this.collections.search(query);
  }

  @Get(':id')
  @Header('Cache-Control', 'private, no-store')
  detail(@CurrentUser() user: ITripDexUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.collections.detail(user.id, id);
  }

  @Post()
  @Header('Cache-Control', 'private, no-store')
  create(@CurrentUser() user: ITripDexUser, @Body(PersonalCollectionNamePipe) input: IPersonalCollectionName) {
    return this.collections.create(user.id, input.name);
  }

  @Patch(':id')
  @Header('Cache-Control', 'private, no-store')
  rename(
    @CurrentUser() user: ITripDexUser, @Param('id', ParseUUIDPipe) id: string,
    @Body(PersonalCollectionNamePipe) input: IPersonalCollectionName,
  ) {
    return this.collections.rename(user.id, id, input.name);
  }

  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @Header('Cache-Control', 'private, no-store')
  delete(@CurrentUser() user: ITripDexUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.collections.delete(user.id, id);
  }

  @Put(':id/places/:placeId')
  @HttpCode(HttpStatus.NO_CONTENT)
  @Header('Cache-Control', 'private, no-store')
  add(@CurrentUser() user: ITripDexUser, @Param('id', ParseUUIDPipe) id: string, @Param('placeId', ParseUUIDPipe) placeId: string) {
    return this.collections.updateMember(user.id, id, placeId, true);
  }

  @Delete(':id/places/:placeId')
  @HttpCode(HttpStatus.NO_CONTENT)
  @Header('Cache-Control', 'private, no-store')
  remove(@CurrentUser() user: ITripDexUser, @Param('id', ParseUUIDPipe) id: string, @Param('placeId', ParseUUIDPipe) placeId: string) {
    return this.collections.updateMember(user.id, id, placeId, false);
  }
}
