import type { ICityMapResponse } from "~/types/interfaces/city-map";
import { apiUrl } from "./api-url";

export function getCityMap(
  baseURL: string,
  signal?: AbortSignal,
  countryId?: string,
): Promise<ICityMapResponse[]> {
  const url = new URL(apiUrl(baseURL, "/cities/map"));
  if (countryId) url.searchParams.set("countryId", countryId);
  return $fetch<ICityMapResponse[]>(url.toString(), { signal });
}
