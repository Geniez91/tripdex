import { Module } from '@nestjs/common';
import { GeoapifyPlacesService } from './geoapify-places.service.js';
import { PlacesController } from './places.controller.js';
import { PlaceDiscoveryRepository } from './place-discovery.repository.js';
import { PlacesService } from './places.service.js';
import { PLACE_DISCOVERY_REPOSITORY } from './types/place-discovery-repository.port.js';

@Module({
  controllers: [PlacesController],
  providers: [
    PlacesService,
    GeoapifyPlacesService,
    { provide: PLACE_DISCOVERY_REPOSITORY, useClass: PlaceDiscoveryRepository },
  ],
})
export class PlacesModule {}
