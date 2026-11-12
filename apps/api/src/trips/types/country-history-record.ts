export interface ICountryHistoryRow {
  tripId: string;
  title: string;
  startDate: string;
  endDate: string | null;
  rating: number | null;
  cityId: string | null;
  cityName: string | null;
  savedPlaceCount: number;
}
