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
