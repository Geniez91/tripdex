import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module.js';
import { GeoapifyPlacesService } from './geoapify-places.service.js';
import { PlacesController } from './places.controller.js';
import { PlaceDiscoveryRepository } from './place-discovery.repository.js';
import { PlaceMaterializationRepository } from './place-materialization.repository.js';
import { PlacesService } from './places.service.js';
import { WikimediaPhotoResolver } from './wikimedia-photo.resolver.js';
import { PLACE_DISCOVERY_REPOSITORY } from './types/place-discovery-repository.port.js';
import { PLACE_MATERIALIZATION_REPOSITORY } from './types/place-materialization-repository.port.js';

@Module({
  imports: [AuthModule],
  controllers: [PlacesController],
  providers: [
    PlacesService,
    GeoapifyPlacesService,
    WikimediaPhotoResolver,
    { provide: PLACE_DISCOVERY_REPOSITORY, useClass: PlaceDiscoveryRepository },
    { provide: PLACE_MATERIALIZATION_REPOSITORY, useClass: PlaceMaterializationRepository },
  ],
  exports: [WikimediaPhotoResolver],
})
export class PlacesModule {}
