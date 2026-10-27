import type { ICityMapResponse } from "~/types/interfaces/city-map";
import type { City } from "~/types/tripdex";

export interface ICityPhoto {
  thumbnailUrl: string;
  attributionUrl: string;
  attributionText: string;
}

export interface IVisitedCityCard {
  id: string;
  name: string | null;
  image?: ICityPhoto;
}

export interface IVisitedCityFact {
  cityId: string;
  visitCount: number;
  city?: Pick<City, "id" | "name">;
  image?: ICityPhoto;
}

export interface IVisitedCitiesResponse {
  countryId: string;
  visitedCities: IVisitedCityFact[];
}

export interface ICountryAtlasCity extends ICityMapResponse {
  visitCount?: number;
}
