export interface IPlaceDiscoveryQueryDto {
  countryId: string;
  cityId: string | null;
}

export interface IPlaceSearchQueryDto extends IPlaceDiscoveryQueryDto {
  q: string;
}
