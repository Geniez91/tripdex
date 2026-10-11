export interface IPlaceMaterializationDto {
  provider: 'geoapify';
  externalId: string;
  expectedCountryId: string;
}

export interface IPlaceMaterializationResponseDto {
  placeId: string;
}
