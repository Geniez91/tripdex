import type { TripdexApi } from "~/types/interfaces/api";
import type {
  IActivityPage,
  IActivityItem,
  IFriendTrip,
  INotebookEntry,
  TNotebookFilter,
} from "~/types/interfaces/activity";
export function personalActivity(api: TripdexApi, offset: number) {
  return api.get<IActivityPage<IActivityItem>>("/me/activity?offset=" + offset);
}
export function friendActivity(api: TripdexApi, offset: number) {
  return api.get<IActivityPage<IFriendTrip>>(
    "/me/activity/friends?offset=" + offset,
  );
}
export function friendTrip(api: TripdexApi, id: string) {
  return api.get<IFriendTrip>("/community/notebook/" + encodeURIComponent(id));
}

export function notebookPage(
  api: TripdexApi,
  filter: TNotebookFilter,
  cursor?: string,
  featuredContestId?: string,
) {
  const params = new URLSearchParams({ filter });
  if (featuredContestId) params.set("featuredContestId", featuredContestId);
  if (cursor) params.set("cursor", cursor);
  return api.get<{ items: INotebookEntry[]; nextCursor: string | null }>(
    "/community/notebook?" + params,
  );
}
export function openContest(api: TripdexApi) {
  return api.get<
    import("~/types/interfaces/community").PhotoContestCommunityActivity | null
  >("/community/open-contest");
}
