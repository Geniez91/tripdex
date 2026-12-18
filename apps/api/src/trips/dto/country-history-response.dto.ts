export interface ICountryHistoryCityDto {
  id: string;
  name: string;
}

export interface ICountryHistoryTripDto {
  id: string;
  title: string;
  startDate: string;
  endDate: string | null;
  rating: number | null;
  coverUrl: string | null;
  cities: ICountryHistoryCityDto[];
}

export interface ICountryHistoryResponseDto {
  countryId: string;
  visitedCityCount: number;
  savedPlaceCount: number;
  trips: ICountryHistoryTripDto[];
}
