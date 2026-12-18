export interface ICityResponseDto {
  id: string;
  countryId: string;
  name: string;
  slug: string;
  latitude: number;
  longitude: number;
  wikidataId: string | null;
}
