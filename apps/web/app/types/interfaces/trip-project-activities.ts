export interface ITripProjectActivityInput {
  title: string;
  description: string;
  location: string;
  imageUrl: string | null;
  placeId: string | null;
  day: number;
  position: number;
  startTime: string | null;
  endTime: string | null;
  timeZone: string;
}

export interface ITripProjectActivity extends ITripProjectActivityInput {
  id: string;
}
