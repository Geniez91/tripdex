export interface IVisitedCityResponseDto {
  cityId: string;
  visitCount: number;
}

export interface IVisitedCitiesResponseDto {
  countryId: string;
  visitedCities: IVisitedCityResponseDto[];
}
