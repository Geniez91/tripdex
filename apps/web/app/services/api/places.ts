import type { TripdexApi } from "~/types/interfaces/api";
import type { IPlaceDiscoveryResponse, IPlaceMaterializationInput, IPlaceMaterializationResponse } from "~/types/interfaces/places";

export function discoverPlaces(api: TripdexApi, countryId: string, cityId: string, signal?: AbortSignal): Promise<IPlaceDiscoveryResponse> {
  const parameters = new URLSearchParams({ countryId, cityId });
  return api.get<IPlaceDiscoveryResponse>(`/places/discover?${parameters}`, { signal });
}

export function materializePlace(api: TripdexApi, input: IPlaceMaterializationInput): Promise<IPlaceMaterializationResponse> {
  return api.post<IPlaceMaterializationResponse>("/places/materialize", { body: { ...input } });
}
