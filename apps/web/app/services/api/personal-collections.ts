import type { TripdexApi } from "~/types/interfaces/api";
import type {
  IPersonalCollection, IPersonalCollectionDetail, IPersonalCollectionPage, IPersonalCollectionPlace,
} from "~/types/interfaces/personal-collections";

const root = "/me/dex/personal-collections";

export function getPersonalCollections(api: TripdexApi, offset = 0) {
  return api.get<IPersonalCollectionPage>(`${root}?offset=${offset}`);
}

export function getPersonalCollection(api: TripdexApi, id: string) {
  return api.get<IPersonalCollectionDetail>(`${root}/${encodeURIComponent(id)}`);
}

export function searchCollectionPlaces(api: TripdexApi, query: string) {
  return api.get<{ places: IPersonalCollectionPlace[] }>(`${root}/places?${new URLSearchParams({ q: query })}`);
}

export function savePersonalCollection(api: TripdexApi, name: string, id?: string) {
  return id
    ? api.get<IPersonalCollection>(`${root}/${encodeURIComponent(id)}`, { method: "PATCH", body: { name } })
    : api.post<IPersonalCollection>(root, { body: { name } });
}

export function deletePersonalCollection(api: TripdexApi, id: string) {
  return api.delete<void>(`${root}/${encodeURIComponent(id)}`);
}

export function updateCollectionPlace(api: TripdexApi, id: string, placeId: string, present: boolean) {
  const path = `${root}/${encodeURIComponent(id)}/places/${encodeURIComponent(placeId)}`;
  return present ? api.put<void>(path) : api.delete<void>(path);
}
