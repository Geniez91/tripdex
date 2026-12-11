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

export async function notebookPage(
  api: TripdexApi,
  filter: TNotebookFilter,
  cursor?: string,
  featuredContestId?: string,
) {
  const params = new URLSearchParams({ filter });
  if (featuredContestId) params.set("featuredContestId", featuredContestId);
  if (cursor) params.set("cursor", cursor);
  const page = await api.get<{ items: INotebookEntry[]; nextCursor: string | null }>(
    "/community/notebook?" + params,
  );
  if (
    !page || !Array.isArray(page.items) ||
    (page.nextCursor !== null && typeof page.nextCursor !== "string") ||
    !page.items.every(isNotebookEntry)
  ) {
    throw new Error("Invalid community notebook response");
  }
  return page;
}

function isNotebookEntry(item: INotebookEntry): boolean {
  return !!item &&
    typeof item.id === "string" &&
    typeof item.title === "string" &&
    typeof item.date === "string" &&
    (item.kind === "TRIP_STARTED" || item.kind === "ACHIEVEMENT_UNLOCKED" ||
      item.kind === "COLLECTION_COMPLETED" || item.kind === "PHOTO_CONTEST_OPENED") &&
    (item.username === null ? item.kind !== "TRIP_STARTED" : typeof item.username === "string") &&
    (item.avatarUrl === null || typeof item.avatarUrl === "string") &&
    (item.endDate === null || typeof item.endDate === "string") &&
    (item.coverUrl === null || typeof item.coverUrl === "string") &&
    (item.review === null || typeof item.review === "string") &&
    (item.rating === null || Number.isFinite(item.rating)) &&
    typeof item.mine === "boolean";
}
export function openContest(api: TripdexApi) {
  return api.get<
    import("~/types/interfaces/community").PhotoContestCommunityActivity | null
  >("/community/open-contest");
}
