import type { TripdexApi } from "~/types/interfaces/api";
import type {
  ITravelerProfile,
  ITravelerSearchPage,
  TTravelComparison,
} from "~/types/interfaces/traveler-profile";

export function searchTravelers(api: TripdexApi, prefix: string, after?: string) {
  const query = new URLSearchParams({ q: prefix });
  if (after) query.set("after", after);
  return api.get<ITravelerSearchPage>("/me/travelers?" + query);
}

export function readTraveler(api: TripdexApi, username: string, offset = 0) {
  return api.get<ITravelerProfile>(
    "/profiles/" + encodeURIComponent(username) + "?offset=" + offset,
  );
}
export function requestFriendship(api: TripdexApi, username: string) {
  return api.post<void>("/me/relationships/" + encodeURIComponent(username));
}

export function readComparison(api: TripdexApi, username: string) {
  return api.get<TTravelComparison>(
    "/profiles/" + encodeURIComponent(username) + "/comparison",
  );
}
