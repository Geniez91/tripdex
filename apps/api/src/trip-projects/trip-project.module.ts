import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module.js';
import { TripProjectController } from './trip-project.controller.js';
import { TripProjectRepository } from './trip-project.repository.js';
import { TripProjectService } from './trip-project.service.js';
import { TripProjectActivityRepository } from './trip-project-activity.repository.js';

@Module({
  imports: [AuthModule],
  controllers: [TripProjectController],
  providers: [TripProjectRepository, TripProjectService, TripProjectActivityRepository],
})
export class TripProjectModule {}
