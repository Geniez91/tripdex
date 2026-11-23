import type { TripdexApi } from "~/types/interfaces/api";
import type {
  IActivityPage,
  IActivityItem,
  IFriendTrip,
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
  return api.get<IFriendTrip>("/me/activity/friends/" + encodeURIComponent(id));
}
