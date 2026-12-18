export interface ICreateTripDto {
  title: string;
  startDate: string;
  endDate: string | null;
  countryIds: string[];
  cityIds: string[];
  placeIds?: string[];
  rating: number | null;
  review: string | null;
  visibility: 'public' | 'friends' | 'private';
}
