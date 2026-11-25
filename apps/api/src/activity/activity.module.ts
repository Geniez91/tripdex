import { NotebookController } from './notebook.controller.js';
import { ProfileViewerGuard } from '../relationships/traveler-profile.controller.js';
import { PlacesModule } from '../places/places.module.js';
import { InspirationRepository } from './inspiration.repository.js';
import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module.js';
import { TripsModule } from '../trips/trips.module.js';
import { AchievementsModule } from '../achievements/achievements.module.js';
import { DexModule } from '../dex/dex.module.js';
import { ActivityRepository } from './activity.repository.js';
import { ActivityController } from './activity.controller.js';

@Module({
  imports: [PlacesModule, AuthModule, TripsModule, AchievementsModule, DexModule],
  controllers: [ActivityController, NotebookController],
  providers: [ProfileViewerGuard, ActivityRepository, InspirationRepository],
})
export class ActivityModule {}
