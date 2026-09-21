import {
  BadRequestException,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Query,
  UseGuards,
} from '@nestjs/common';
import { AuthGuard } from '../auth/guards/auth.guard.js';
import { CurrentUser } from '../auth/decorators/current-user.decorator.js';
import type { ITripDexUser } from '../users/types/tripdex-user.js';
import type { IVisitedCityQueryDto } from './dto/visited-city-query.dto.js';
import type { IVisitedCitiesResponseDto } from './dto/visited-city-response.dto.js';
import { TripsService } from './trips.service.js';

@Controller('me')
@UseGuards(AuthGuard)
export class VisitedCitiesController {
  constructor(private readonly trips: TripsService) {}

  @Get('visited-cities')
  @HttpCode(HttpStatus.OK)
  list(
    @CurrentUser() user: ITripDexUser,
    @Query() query: IVisitedCityQueryDto,
  ): Promise<IVisitedCitiesResponseDto> {
    if (!query.countryId) {
      throw new BadRequestException('countryId is required.');
    }
    return this.trips.visitedCities(user.id, query.countryId);
  }
}
