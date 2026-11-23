export interface IInspirationPage {
  hasFriends: boolean;
  items: { id: string; name: string; friendCount: number }[];
  nextOffset: number | null;
}

export interface ISourceTripPage {
  items: { id: string; title: string; username: string }[];
  nextOffset: number | null;
}
