import { Controller, BadRequestException, Get, Header, Query, UseGuards } from '@nestjs/common';
import { AuthGuard } from '../auth/guards/auth.guard.js';
import { CurrentUser } from '../auth/decorators/current-user.decorator.js';
import type { ITripDexUser } from '../users/types/tripdex-user.js';
import { WikimediaPhotoResolver } from '../places/wikimedia-photo.resolver.js';
import type { IDexResponse } from './dex.types.js';
import { DexRepository } from './dex.repository.js';

@Controller('me/dex')
@UseGuards(AuthGuard)
export class DexController {
  constructor(
    private readonly dex: DexRepository,
    private readonly photos: WikimediaPhotoResolver,
  ) {}

  @Get('photos')
  @Header('Cache-Control', 'private, no-store')
  async getPhotos(@Query('collection') slug: unknown) {
    if (typeof slug !== 'string' || !/^[a-z0-9-]{1,128}$/.test(slug)) {
      throw new BadRequestException('A valid collection slug is required.');
    }
    const identities = await this.dex.photoIdentities(slug);
    const images = await this.photos.resolve([...identities.values()]);
    return Object.fromEntries([...identities].flatMap(([placeId, qid]) => {
      const image = images.get(qid);
      return image ? [[placeId, image]] : [];
    }));
  }

  @Get()
  @Header('Cache-Control', 'private, no-store')
  get(@CurrentUser() user: ITripDexUser): Promise<IDexResponse> {
    return this.dex.observeOwner(user.id);
  }
}
