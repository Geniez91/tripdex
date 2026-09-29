import type { ICityMapResponse } from "~/types/interfaces/city-map";
import { apiUrl } from "./api-url";

export function getCityMap(
  baseURL: string,
  signal?: AbortSignal,
): Promise<ICityMapResponse[]> {
  return $fetch<ICityMapResponse[]>(apiUrl(baseURL, "/cities/map"), { signal });
}
