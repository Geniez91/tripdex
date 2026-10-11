export interface IPlaceDiscoveryQueryDto {
  countryId: string;
  cityId: string;
}

export interface IPlaceSearchQueryDto {
  countryId: string;
  cityId: string | null;
  q: string;
}
