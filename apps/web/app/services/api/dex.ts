import type { TripdexApi } from "~/types/interfaces/api";
import type { IPlaceDiscoveryCandidate } from "~/types/interfaces/places";
import type { IDexCollection } from "~/types/interfaces/dex";

export function getDex(api: TripdexApi) {
  return api.get<{ collections: IDexCollection[] }>("/me/dex");
}

export function getDexPhotos(api: TripdexApi, slug: string) {
  return api.get<Record<string, NonNullable<IPlaceDiscoveryCandidate["image"]>>>(`/me/dex/photos?collection=${encodeURIComponent(slug)}`);
}
