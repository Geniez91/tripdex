import type { City } from "~/types/tripdex";

export interface IVisitedCityFact {
  cityId: string;
  visitCount: number;
}

export interface IVisitedCitiesResponse {
  countryId: string;
  visitedCities: IVisitedCityFact[];
}

export interface ICountryAtlasCity extends City {
  visitCount?: number;
}
