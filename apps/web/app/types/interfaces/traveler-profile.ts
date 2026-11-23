export interface ITravelerProfile {
  username: string;
  relationship: null | "owner" | "none" | "friends" | "incoming" | "outgoing";
  trips: {
    id: string;
    title: string;
    startDate: string;
    endDate: string | null;
    coverUrl: string | null;
  }[];
  nextOffset: number | null;
}
