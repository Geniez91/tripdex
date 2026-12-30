import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module.js';
import { DatabaseModule } from '../prisma/database.module.js';
import { PlacesModule } from '../places/places.module.js';
import { DexController } from './dex.controller.js';
import { DexRepository } from './dex.repository.js';
import { PersonalCollectionController } from './personal-collection.controller.js';
import { PersonalCollectionRepository } from './personal-collection.repository.js';
import { PersonalCollectionService } from './personal-collection.service.js';

@Module({
  imports: [AuthModule, DatabaseModule, PlacesModule],
  controllers: [DexController, PersonalCollectionController],
  exports: [DexRepository],
  providers: [DexRepository, PersonalCollectionRepository, PersonalCollectionService],
})
export class DexModule {}
