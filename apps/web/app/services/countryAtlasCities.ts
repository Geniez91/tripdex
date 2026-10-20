import type { ICityMapResponse } from "~/types/interfaces/city-map";
import type {
  ICountryAtlasCity,
  IVisitedCityFact,
} from "~/types/interfaces/city-exploration";

export function mergeCountryAtlasCities(
  cities: ICityMapResponse[],
  visitedCities: IVisitedCityFact[] | null,
): ICountryAtlasCity[] {
  const visitsByCityId = new Map(
    (visitedCities ?? []).map((city) => [city.cityId, city.visitCount]),
  );
  return cities.map((city) => {
    const visitCount = visitsByCityId.get(city.id);
    return visitCount === undefined ? city : { ...city, visitCount };
  });
}

export function reconcileCountryAtlasSelection(
  selectedCityId: string | null,
  cities: readonly Pick<ICityMapResponse, "id">[],
): string | null {
  return selectedCityId && cities.some((city) => city.id === selectedCityId)
    ? selectedCityId
    : null;
}
