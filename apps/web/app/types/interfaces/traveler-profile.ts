import type { ICityPhoto } from "./city-exploration";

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

export type TTravelComparison = Record<
  "countries" | "cities" | "places",
  Record<
    "common" | "mine" | "theirs",
    { count: number; items: { id: string; name: string }[] }
  >
> & {
  images: Record<string, ICityPhoto>;
  collections: {
    slug: string;
    name: string;
    total: number;
    mine: number;
    theirs: number;
  }[];
};

export interface ITravelerSearchPage {
  items: { username: string; avatarUrl: string | null }[];
  nextAfter: string | null;
}
