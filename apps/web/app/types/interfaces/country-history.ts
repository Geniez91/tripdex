export interface ICountryHistoryCity {
  id: string;
  name: string;
}

export interface ICountryHistoryTrip {
  id: string;
  title: string;
  startDate: string;
  endDate: string | null;
  rating: number | null;
  coverUrl: string | null;
  cities: ICountryHistoryCity[];
}

export interface ICountryHistory {
  countryId: string;
  visitedCityCount: number;
  savedPlaceCount: number;
  trips: ICountryHistoryTrip[];
}
