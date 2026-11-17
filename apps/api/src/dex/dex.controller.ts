import { Controller, Get, Header, UseGuards } from '@nestjs/common';
import { AuthGuard } from '../auth/guards/auth.guard.js';
import { CurrentUser } from '../auth/decorators/current-user.decorator.js';
import type { ITripDexUser } from '../users/types/tripdex-user.js';
import { WikimediaPhotoResolver } from '../places/wikimedia-photo.resolver.js';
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
  async getPhotos() {
    const identities = await this.dex.photoIdentities();
    const images = await this.photos.resolve([...identities.values()]);
    return Object.fromEntries([...identities].flatMap(([placeId, qid]) => {
      const image = images.get(qid);
      return image ? [[placeId, image]] : [];
    }));
  }

  @Get()
  @Header('Cache-Control', 'private, no-store')
  get(@CurrentUser() user: ITripDexUser) {
    return this.dex.forOwner(user.id);
  }
}
