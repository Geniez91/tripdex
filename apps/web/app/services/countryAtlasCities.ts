import type { ICityMapResponse } from "~/types/interfaces/city-map";
import type { City } from "~/types/tripdex";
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

export function visitedCountryCityCards(
  visitedCities: IVisitedCityFact[] | null,
  catalogCities: readonly Pick<City, "id" | "name">[],
): { id: string; name: string | null }[] {
  const namesById = new Map(catalogCities.map((city) => [city.id, city.name]));
  return (visitedCities ?? [])
    .map(({ cityId }) => ({ id: cityId, name: namesById.get(cityId) ?? null }))
    .sort((left, right) => {
      if (left.name === null) return right.name === null ? left.id.localeCompare(right.id) : 1;
      if (right.name === null) return -1;
      return left.name.localeCompare(right.name, "fr") || left.id.localeCompare(right.id);
    });
}
