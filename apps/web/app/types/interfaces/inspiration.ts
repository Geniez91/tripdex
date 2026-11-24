import type { ICityPhoto } from "./city-exploration";

export interface IInspirationPage {
  hasFriends: boolean;
  items: { id: string; name: string; friendCount: number; countryId?: string; image?: ICityPhoto }[];
  nextOffset: number | null;
}

export interface ISourceTripPage {
  items: { id: string; title: string; username: string }[];
  nextOffset: number | null;
}
