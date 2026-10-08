import type { ICityMapResponse } from "~/types/interfaces/city-map";

export interface IVisitedCityFact {
  cityId: string;
  visitCount: number;
}

export interface IVisitedCitiesResponse {
  countryId: string;
  visitedCities: IVisitedCityFact[];
}

export interface ICountryAtlasCity extends ICityMapResponse {
  visitCount?: number;
}
