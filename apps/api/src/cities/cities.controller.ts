import { Controller, Get, HttpCode, HttpStatus, Query } from '@nestjs/common';
import type { ICityListQueryDto } from './dto/city-list-query.dto.js';
import type { ICityMapQueryDto } from './dto/city-map-query.dto.js';
import type { ICityMapResponseDto } from './dto/city-map-response.dto.js';
import type { ICityResponseDto } from './dto/city-response.dto.js';
import { CitiesService } from './cities.service.js';

@Controller('cities')
export class CitiesController {
  constructor(private readonly cities: CitiesService) {}

  @Get('map')
  @HttpCode(HttpStatus.OK)
  listMap(@Query() query: ICityMapQueryDto): Promise<ICityMapResponseDto[]> {
    return this.cities.listForMap(query.countryId);
  }

  @Get()
  @HttpCode(HttpStatus.OK)
  list(@Query() query: ICityListQueryDto): Promise<ICityResponseDto[]> {
    return this.cities.list(query.countryId, query.q);
  }
}
