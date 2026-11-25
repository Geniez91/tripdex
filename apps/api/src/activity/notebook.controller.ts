import {
  BadRequestException,
  Controller,
  Get,
  NotFoundException,
  Param,
  Query,
  Req,
  UnauthorizedException,
  UseGuards,
} from '@nestjs/common';
import { authenticatedUser, type IAuthRequest } from '../auth/auth-request.js';
import { ProfileViewerGuard } from '../relationships/traveler-profile.controller.js';
import { achievementDefinitions } from '../achievements/achievement-definitions.js';
import { AchievementsService } from '../achievements/achievements.service.js';
import { DexRepository } from '../dex/dex.repository.js';
import { TripCoversService } from '../trips/trip-covers.service.js';
import { utcToday } from '../trips/travel-date.js';
import { ActivityRepository } from './activity.repository.js';

@Controller('community/notebook')
@UseGuards(ProfileViewerGuard)
export class NotebookController {
  constructor(
    private readonly activity: ActivityRepository,
    private readonly covers: TripCoversService,
    private readonly achievements: AchievementsService,
    private readonly dex: DexRepository,
  ) {}

  @Get()
  async list(
    @Req() req: IAuthRequest,
    @Query('filter') filter = 'all',
    @Query('cursor') cursor?: string,
    @Query('featuredContestId') featuredContestId = '',
  ) {
    const viewer = req[authenticatedUser]?.id ?? '';
    if (!['all', 'public', 'friends', 'personal'].includes(filter))
      throw new BadRequestException('Filtre invalide.');
    if (!viewer && (filter === 'friends' || filter === 'personal'))
      throw new UnauthorizedException();
    if (typeof featuredContestId !== 'string' || featuredContestId.length > 128 || featuredContestId.includes('\0'))
      throw new BadRequestException('Concours invalide.');
    let after = ['infinity', '', ''];
    if (cursor !== undefined) {
      if (typeof cursor !== 'string' || cursor.length > 700 || cursor.includes('\0'))
        throw new BadRequestException('Pagination invalide.');
      after = cursor.split('|');
      if (
        after.length !== 3 || after[0].startsWith('0000-') ||
        !/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{6}Z$/.test(after[0]) ||
        !Number.isFinite(Date.parse(after[0])) ||
        new Date(after[0]).toISOString().slice(0, 19) !==
          after[0].slice(0, 19) ||
        ![
          'TRIP_STARTED',
          'ACHIEVEMENT_UNLOCKED',
          'COLLECTION_COMPLETED',
          'PHOTO_CONTEST_OPENED',
        ].includes(after[1]) ||
        !after[2]
      )
        throw new BadRequestException('Pagination invalide.');
    }
    const today = utcToday();
    let unlocked: string[] = [];
    if (viewer && (filter === 'personal' || filter === 'all')) {
      const [progress] = await Promise.all([
        this.achievements.observe(viewer, today),
        this.dex.observeOwner(viewer, today),
      ]);
      unlocked = progress.filter((a) => a.unlocked).map((a) => a.code);
    }
    const rows = await this.activity.notebook(
      viewer,
      filter,
      today,
      unlocked,
      after,
      '',
      featuredContestId,
    );
    const items = await Promise.all(
      rows.slice(0, 12).map((row) => this.present(row, viewer)),
    );
    const last = rows[11];
    return {
      items,
      nextCursor:
        rows.length > 12 ? [last.date, last.kind, last.id].join('|') : null,
    };
  }

  @Get(':id')
  async detail(@Req() req: IAuthRequest, @Param('id') id: string) {
    if (!id || id.includes('\0')) throw new NotFoundException();
    const viewer = req[authenticatedUser]?.id ?? '';
    const [row] = await this.activity.notebook(
      viewer,
      'all',
      utcToday(),
      [],
      ['infinity', '', ''],
      id,
    );
    if (!row) throw new NotFoundException();
    return this.present(row, viewer);
  }

  private async present(
    row: Awaited<ReturnType<ActivityRepository['notebook']>>[number],
    viewer: string,
  ) {
    const { userId, coverStoragePath, ...item } = row;
    return {
      ...item,
      title:
        row.kind === 'ACHIEVEMENT_UNLOCKED'
          ? (achievementDefinitions.find((a) => a.code === row.id)?.name ??
            row.title)
          : row.title,
      mine: userId === viewer,
      coverUrl: userId
        ? await this.covers.readUrl(userId, row.id, coverStoragePath)
        : null,
    };
  }
}
