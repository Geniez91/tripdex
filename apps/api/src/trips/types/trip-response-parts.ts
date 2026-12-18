import type {
  ICityRecord,
  ICountryRecord,
  IPlaceRecord,
  ITripRecord,
} from './trip-records.js';

export interface ITripCountryResponsePart {
  country: ICountryRecord;
  position: number;
  isRevisit: boolean;
}

export interface ITripResponseParts {
  trip: ITripRecord;
  countries: ITripCountryResponsePart[];
  cities?: ICityRecord[];
  places?: IPlaceRecord[];
  coverUrl: string | null;
  containsRevisit: boolean;
}
