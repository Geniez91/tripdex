import { PlacesModule } from '../places/places.module.js';
import { TripsModule } from '../trips/trips.module.js';
import { TravelerProfileController, ProfileViewerGuard } from './traveler-profile.controller.js';
import { TravelerProfileRepository } from './traveler-profile.repository.js';
import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module.js';
import { DatabaseModule } from '../prisma/database.module.js';
import { RelationshipsRepository } from './relationships.repository.js';
import { RelationshipsController } from './relationships.controller.js';

@Module({
  imports: [PlacesModule, AuthModule, DatabaseModule, TripsModule],
  controllers: [TravelerProfileController, RelationshipsController],
  providers: [TravelerProfileRepository, ProfileViewerGuard, RelationshipsRepository],
})
export class RelationshipsModule {}
