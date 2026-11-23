import {
  BadRequestException,
  UnauthorizedException,
  Controller,
  Get,
  Param,
  Query,
  Req,
} from '@nestjs/common';
import type { ExecutionContext, CanActivate } from '@nestjs/common';
import { Injectable, UseGuards } from '@nestjs/common';
import { AuthGuard } from '../auth/guards/auth.guard.js';
import { authenticatedUser, type IAuthRequest } from '../auth/auth-request.js';
import { TravelerProfileRepository } from './traveler-profile.repository.js';
import { TripCoversService } from '../trips/trip-covers.service.js';

@Injectable()
export class ProfileViewerGuard implements CanActivate {
  constructor(private readonly auth: AuthGuard) {}
  canActivate(ctx: ExecutionContext) {
    const http = ctx.switchToHttp();
    http.getResponse().setHeader('Cache-Control', 'private, no-store');
    return (
      http.getRequest<IAuthRequest>().headers.authorization === undefined ||
      this.auth.canActivate(ctx)
    );
  }
}

@Controller('profiles')
@UseGuards(ProfileViewerGuard)
export class TravelerProfileController {
  constructor(
    private readonly profiles: TravelerProfileRepository,
    private readonly covers: TripCoversService,
  ) {}
  @Get(':username/comparison')
  compare(@Param('username') username: string, @Req() req: IAuthRequest) {
    const viewer = req[authenticatedUser];
    if (!viewer) throw new UnauthorizedException();
    return this.profiles.compare(username, viewer.id);
  }

  @Get(':username')
  async read(
    @Param('username') username: string,
    @Req() req: IAuthRequest,
    @Query('offset') offset = '0',
  ) {
    if (!/^\d{1,9}$/.test(offset))
      throw new BadRequestException('Pagination invalide.');
    const { owner, relationship, trips } = await this.profiles.read(
      username,
      req[authenticatedUser]?.id,
      Number(offset),
    );
    const visible = trips.slice(0, 12);
    return {
      username: owner.username,
      relationship,
      nextOffset: trips.length > 12 ? Number(offset) + 12 : null,
      trips: await Promise.all(
        visible.map(
          async ({ id, title, startDate, endDate, coverStoragePath }) => ({
            id,
            title,
            startDate,
            endDate,
            coverUrl: await this.covers.readUrl(owner.id, id, coverStoragePath),
          }),
        ),
      ),
    };
  }
}
