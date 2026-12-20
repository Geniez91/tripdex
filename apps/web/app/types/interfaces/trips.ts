export interface CreateTripInput {
  title: string;
  startDate: string;
  endDate: string | null;
  countryIds: string[];
  cityIds: string[];
  rating: number | null;
  review: string | null;
  visibility: "public" | "friends" | "private";
}

export interface TripFormValues {
  title: string;
  startDate: string;
  endDate: string;
  countryIds: string[];
  cityIds: string[];
  rating: number | null;
  review: string;
  visibility: "public" | "friends" | "private";
}

export interface TripCoverResult {
  coverStoragePath: string | null;
  coverUrl: string | null;
  cleanupPending: boolean;
}

export interface TripPlaceRemovalResult {
  placeId: string;
}

export interface TripPlaceAdditionResult {
  placeId: string;
}

export interface ITripVisibilityResult {
  visibility: CreateTripInput["visibility"];
}
