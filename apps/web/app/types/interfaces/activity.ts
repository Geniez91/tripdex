export interface IActivityItem {
  id: string;
  kind: "TRIP_STARTED" | "ACHIEVEMENT_UNLOCKED" | "COLLECTION_COMPLETED";
  title: string;
  date: string;
}
export interface IFriendTrip extends IActivityItem {
  kind: "TRIP_STARTED";
  username: string;
  endDate: string | null;
  coverUrl: string | null;
}
export interface IActivityPage<T extends IActivityItem> {
  items: T[];
  nextOffset: number | null;
}

export type TNotebookFilter = "all" | "public" | "friends" | "personal";
export interface INotebookEntry extends Omit<IActivityItem, "kind"> {
  kind: IActivityItem["kind"] | "PHOTO_CONTEST_OPENED";
  username: string | null;
  avatarUrl: string | null;
  endDate: string | null;
  coverUrl: string | null;
  review: string | null;
  rating: number | null;
  mine: boolean;
}
