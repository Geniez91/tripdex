import type { IPlaceImage } from '../../places/types/place-discovery.js';
import type { ICityResponseDto } from '../../cities/dto/city-response.dto.js';

export interface IVisitedCityResponseDto {
  cityId: string;
  visitCount: number;
  city: ICityResponseDto;
  image?: IPlaceImage;
}

export interface IVisitedCitiesResponseDto {
  countryId: string;
  visitedCities: IVisitedCityResponseDto[];
}
