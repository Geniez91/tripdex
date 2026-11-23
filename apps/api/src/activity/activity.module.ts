import { InspirationRepository } from './inspiration.repository.js';
import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module.js';
import { TripsModule } from '../trips/trips.module.js';
import { AchievementsModule } from '../achievements/achievements.module.js';
import { DexModule } from '../dex/dex.module.js';
import { ActivityRepository } from './activity.repository.js';
import { ActivityController } from './activity.controller.js';

@Module({
  imports: [AuthModule, TripsModule, AchievementsModule, DexModule],
  controllers: [ActivityController],
  providers: [ActivityRepository, InspirationRepository],
})
export class ActivityModule {}
