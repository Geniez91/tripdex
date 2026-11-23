import type { TripdexApi } from "~/types/interfaces/api";
import type { ITravelerProfile } from "~/types/interfaces/traveler-profile";

export function readTraveler(api: TripdexApi, username: string, offset = 0) {
  return api.get<ITravelerProfile>(
    "/profiles/" + encodeURIComponent(username) + "?offset=" + offset,
  );
}
export function requestFriendship(api: TripdexApi, username: string) {
  return api.post<void>("/me/relationships/" + encodeURIComponent(username));
}
