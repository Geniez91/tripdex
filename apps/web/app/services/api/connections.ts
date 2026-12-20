import type { TripdexApi } from "~/types/interfaces/api";

import type {
  IRelationships,
  TConnectionAction,
  TProfileVisibility,
} from "~/types/interfaces/connections";

export async function getConnections(api: TripdexApi) {
  const [relationships, blocked, privacy] = await Promise.all([
    api.get<IRelationships>("/me/relationships"),
    api.get<string[]>("/me/blocks"),
    getProfileVisibility(api),
  ]);
  return { ...relationships, blocked, visibility: privacy.profileVisibility };
}

export function getProfileVisibility(api: TripdexApi) {
  return api.get<{ profileVisibility: TProfileVisibility }>("/me/profile-visibility");
}
export function changeConnection(
  api: TripdexApi,
  action: TConnectionAction,
  name: string,
) {
  const username = encodeURIComponent(name);
  switch (action) {
    case "accept":
      return api.post<void>("/me/relationships/" + username + "/accept");
    case "remove":
      return api.delete<void>("/me/relationships/" + username);
    case "block":
      return api.put<void>("/me/blocks/" + username);
    case "unblock":
      return api.delete<void>("/me/blocks/" + username);
  }
}
export function setVisibility(
  api: TripdexApi,
  profileVisibility: TProfileVisibility,
) {
  return api.put<void>("/me/profile-visibility", {
    body: { profileVisibility },
  });
}
