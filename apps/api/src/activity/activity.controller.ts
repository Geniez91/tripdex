import {
  BadRequestException,
  Controller,
  Get,
  Header,
  NotFoundException,
  Param,
  Query,
  UseGuards,
} from '@nestjs/common';
import { AuthGuard } from '../auth/guards/auth.guard.js';
import { CurrentUser } from '../auth/decorators/current-user.decorator.js';
import type { ITripDexUser } from '../users/types/tripdex-user.js';
import { utcToday } from '../trips/travel-date.js';
import { AchievementsService } from '../achievements/achievements.service.js';
import { DexRepository } from '../dex/dex.repository.js';
import { TripCoversService } from '../trips/trip-covers.service.js';
import { ActivityRepository } from './activity.repository.js';

import { WikimediaPhotoResolver } from '../places/wikimedia-photo.resolver.js';
import { InspirationRepository } from './inspiration.repository.js';

function destinationKind(value: unknown) {
  if (value === 'countries' || value === 'cities' || value === 'places')
    return value;
  throw new BadRequestException('Catégorie invalide.');
}

function pageOffset(value: unknown) {
  if (value === undefined) return 0;
  if (typeof value !== 'string' || !/^\d{1,9}$/.test(value))
    throw new BadRequestException('Pagination invalide.');
  return Number(value);
}

@Controller('me/activity')
@UseGuards(AuthGuard)
export class ActivityController {
  constructor(
    private readonly photos: WikimediaPhotoResolver,
    private readonly inspiration: InspirationRepository,
    private readonly activity: ActivityRepository,
    private readonly achievements: AchievementsService,
    private readonly dex: DexRepository,
    private readonly covers: TripCoversService,
  ) {}
  @Get()
  @Header('Cache-Control', 'private, no-store')
  async personal(
    @CurrentUser() user: ITripDexUser,
    @Query('offset') value?: string,
  ) {
    const offset = pageOffset(value),
      today = utcToday();
    const [progress] = await Promise.all([
      this.achievements.observe(user.id, today),
      this.dex.observeOwner(user.id, today),
    ]);
    return this.activity.personal(
      user.id,
      today,
      offset,
      progress.filter((item) => item.unlocked).map((item) => item.code),
    );
  }

  private async socialPage(
    viewer: string,
    offset: number,
    tripId: string | null,
  ) {
    const rows = await this.activity.friends(
      viewer,
      utcToday(),
      offset,
      tripId,
    );
    const items = await Promise.all(
      rows.slice(0, 12).map(async ({ userId, coverStoragePath, ...trip }) => ({
        ...trip,
        kind: 'TRIP_STARTED',
        coverUrl: await this.covers.readUrl(userId, trip.id, coverStoragePath),
      })),
    );
    return { items, nextOffset: rows.length > 12 ? offset + 12 : null };
  }

  @Get('inspiration/:kind')
  @Header('Cache-Control', 'private, no-store')
  async suggestions(
    @CurrentUser() user: ITripDexUser,
    @Param('kind') kind: string,
    @Query('offset') offset?: string,
  ) {
    const page = await this.inspiration.suggestions(
      user.id,
      utcToday(),
      destinationKind(kind),
      pageOffset(offset),
    );
    const photos = await this.photos.resolve(page.items.flatMap(item => item.qid ? [item.qid] : []));
    return {
      ...page,
      items: page.items.map(({ qid, countryId, ...item }) => ({
        ...item,
        ...(countryId ? { countryId } : {}),
        ...(qid && photos.has(qid) ? { image: photos.get(qid) } : {}),
      })),
    };
  }

  @Get('inspiration/:kind/:id/trips')
  @Header('Cache-Control', 'private, no-store')
  sources(
    @CurrentUser() user: ITripDexUser,
    @Param('kind') kind: string,
    @Param('id') id: string,
    @Query('offset') offset?: string,
  ) {
    return this.inspiration.sources(
      user.id,
      utcToday(),
      destinationKind(kind),
      id,
      pageOffset(offset),
    );
  }

  @Get('friends')
  @Header('Cache-Control', 'private, no-store')
  friends(@CurrentUser() user: ITripDexUser, @Query('offset') value?: string) {
    return this.socialPage(user.id, pageOffset(value), null);
  }

  @Get('friends/:id')
  @Header('Cache-Control', 'private, no-store')
  async friendTrip(@CurrentUser() user: ITripDexUser, @Param('id') id: string) {
    const page = await this.socialPage(user.id, 0, id);
    if (!page.items.length) throw new NotFoundException('Voyage indisponible.');
    return page.items[0];
  }
}
