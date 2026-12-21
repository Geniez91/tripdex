import { Body, Controller, Delete, Get, Header, HttpCode, HttpStatus, Param, ParseUUIDPipe, Patch, Post, UseGuards } from '@nestjs/common';
import { CurrentUser } from '../auth/decorators/current-user.decorator.js';
import { AuthGuard } from '../auth/guards/auth.guard.js';
import type { ITripDexUser } from '../users/types/tripdex-user.js';
import type { ITripProjectInput } from './trip-project.dto.js';
import { CreateTripProjectPipe, UpdateTripProjectPipe } from './trip-project-input.pipe.js';
import { TripProjectService } from './trip-project.service.js';

@Controller('me/trip-projects')
@UseGuards(AuthGuard)
export class TripProjectController {
  constructor(private readonly projects: TripProjectService) {}

  @Get()
  @Header('Cache-Control', 'private, no-store')
  list(@CurrentUser() user: ITripDexUser) {
    return this.projects.list(user.id);
  }

  @Get(':projectId')
  @Header('Cache-Control', 'private, no-store')
  detail(@CurrentUser() user: ITripDexUser, @Param('projectId', ParseUUIDPipe) projectId: string) {
    return this.projects.detail(user.id, projectId);
  }

  @Post()
  @Header('Cache-Control', 'private, no-store')
  create(@CurrentUser() user: ITripDexUser, @Body(CreateTripProjectPipe) input: ITripProjectInput) {
    return this.projects.create(user.id, input);
  }

  @Patch(':projectId')
  @Header('Cache-Control', 'private, no-store')
  update(
    @CurrentUser() user: ITripDexUser,
    @Param('projectId', ParseUUIDPipe) projectId: string,
    @Body(UpdateTripProjectPipe) input: Partial<ITripProjectInput>,
  ) {
    return this.projects.update(user.id, projectId, input);
  }

  @Delete(':projectId')
  @Header('Cache-Control', 'private, no-store')
  @HttpCode(HttpStatus.NO_CONTENT)
  delete(@CurrentUser() user: ITripDexUser, @Param('projectId', ParseUUIDPipe) projectId: string) {
    return this.projects.delete(user.id, projectId);
  }
}
