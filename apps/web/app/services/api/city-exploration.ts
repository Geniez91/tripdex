import type { TripdexApi } from "~/types/interfaces/api";
import type { IVisitedCitiesResponse } from "~/types/interfaces/city-exploration";

export function getVisitedCities(
  api: TripdexApi,
  countryId: string,
  signal?: AbortSignal,
): Promise<IVisitedCitiesResponse> {
  return api.get<IVisitedCitiesResponse>(
    `/me/visited-cities?countryId=${encodeURIComponent(countryId)}`,
    { signal },
  );
}
