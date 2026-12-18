import { Body, Controller, Get, HttpCode, HttpStatus, Post, Query, UseGuards } from '@nestjs/common';
import { AuthGuard } from '../auth/guards/auth.guard.js';
import type {
  IPlaceCandidateResponseDto,
  IPlaceDiscoveryResponseDto,
} from './dto/place-candidate-response.dto.js';
import type {
  IPlaceDiscoveryQueryDto,
  IPlaceSearchQueryDto,
} from './dto/place-discovery-query.dto.js';
import type {
  IPlaceMaterializationDto,
  IPlaceMaterializationResponseDto,
} from './dto/place-materialization.dto.js';
import { PlaceMaterializationPipe } from './place-materialization.pipe.js';
import {
  PlaceDiscoveryQueryPipe,
  PlaceSearchQueryPipe,
} from './place-discovery-query.pipe.js';
import { PlacesService } from './places.service.js';

@Controller('places')
export class PlacesController {
  constructor(private readonly places: PlacesService) {}

  @Get('discover')
  @HttpCode(HttpStatus.OK)
  discover(
    @Query(new PlaceDiscoveryQueryPipe()) query: IPlaceDiscoveryQueryDto,
  ): Promise<IPlaceDiscoveryResponseDto> {
    return this.places.discover(query);
  }

  @Get('search')
  @HttpCode(HttpStatus.OK)
  search(
    @Query(new PlaceSearchQueryPipe()) query: IPlaceSearchQueryDto,
  ): Promise<IPlaceCandidateResponseDto[]> {
    return this.places.search(query);
  }

  @Post('materialize')
  @UseGuards(AuthGuard)
  @HttpCode(HttpStatus.OK)
  materialize(
    @Body(PlaceMaterializationPipe) input: IPlaceMaterializationDto,
  ): Promise<IPlaceMaterializationResponseDto> {
    return this.places.materialize(input);
  }
}
