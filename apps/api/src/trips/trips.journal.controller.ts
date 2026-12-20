import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  Header,
  HttpCode,
  HttpStatus,
  Param,
  Patch,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { AuthGuard } from '../auth/guards/auth.guard.js';
import { CurrentUser } from '../auth/decorators/current-user.decorator.js';
import type { ICountryHistoryResponseDto } from './dto/country-history-response.dto.js';
import type { ITripDexUser } from '../users/types/tripdex-user.js';
import type {
  ITripIdParamsDto,
  ITripPlaceInputDto,
  ITripPlaceParamsDto,
  ITripPlaceResponseDto,
} from './dto/trip-place.dto.js';
import type { ICityResponseDto, ITripResponseDto } from './dto/trip-response.dto.js';
import {
  TripIdParamsPipe,
  TripPlaceInputPipe,
  TripPlaceParamsPipe,
} from './trip-place.pipe.js';
import { TripCityIdPipe } from './trip-city-id.pipe.js';
import type { ITripVisibilityDto } from './dto/trip-visibility.dto.js';
import { TripVisibilityPipe } from './trip-visibility.pipe.js';
import { TripsService } from './trips.service.js';

@Controller('me/trips')
@UseGuards(AuthGuard)
export class TripsJournalController {
  constructor(private readonly trips: TripsService) {}

  @Get()
  @HttpCode(HttpStatus.OK)
  @Header('Cache-Control', 'private, no-store')
  async list(@CurrentUser() user: ITripDexUser): Promise<ITripResponseDto[]> {
    return this.trips.journal(user.id);
  }

  @Get('country-history')
  @Header('Cache-Control', 'private, no-store')
  async countryHistory(
    @Query('countryId') countryId: unknown,
    @CurrentUser() user: ITripDexUser,
  ): Promise<ICountryHistoryResponseDto> {
    if (typeof countryId !== 'string' || !countryId.trim() || countryId.length > 128) {
      throw new BadRequestException('A valid countryId is required.');
    }
    return this.trips.countryHistory(user.id, countryId);
  }

  @Get(':id')
  @HttpCode(HttpStatus.OK)
  @Header('Cache-Control', 'private, no-store')
  async detail(
    @Param('id') id: string,
    @CurrentUser() user: ITripDexUser,
  ): Promise<ITripResponseDto> {
    return this.trips.detail(user.id, id);
  }

  @Patch(':tripId/visibility')
  @HttpCode(HttpStatus.OK)
  @Header('Cache-Control', 'private, no-store')
  updateVisibility(
    @Param(TripIdParamsPipe) params: ITripIdParamsDto,
    @Body(TripVisibilityPipe) input: ITripVisibilityDto,
    @CurrentUser() user: ITripDexUser,
  ): Promise<ITripVisibilityDto> {
    return this.trips.updateVisibility(user.id, params.tripId, input);
  }

  @Post(':tripId/cities')
  @HttpCode(HttpStatus.OK)
  @Header('Cache-Control', 'private, no-store')
  async addCity(
    @Param(TripIdParamsPipe) params: ITripIdParamsDto,
    @Body('cityId', TripCityIdPipe) cityId: string,
    @CurrentUser() user: ITripDexUser,
  ): Promise<ICityResponseDto> {
    return this.trips.addCity(user.id, params.tripId, cityId);
  }

  @Post(':tripId/places')
  @HttpCode(HttpStatus.OK)
  @Header('Cache-Control', 'private, no-store')
  async addPlace(
    @Param(TripIdParamsPipe) params: ITripIdParamsDto,
    @Body(TripPlaceInputPipe) input: ITripPlaceInputDto,
    @CurrentUser() user: ITripDexUser,
  ): Promise<ITripPlaceResponseDto> {
    return this.trips.addPlace(user.id, params.tripId, input);
  }

  @Delete(':tripId/places/:placeId')
  @HttpCode(HttpStatus.OK)
  @Header('Cache-Control', 'private, no-store')
  async removePlace(
    @Param(TripPlaceParamsPipe) params: ITripPlaceParamsDto,
    @CurrentUser() user: ITripDexUser,
  ): Promise<ITripPlaceResponseDto> {
    return this.trips.removePlace(user.id, params.tripId, params.placeId);
  }
}
