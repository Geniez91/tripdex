import type { ICityRecord } from '../../cities/types/city-record.js';

export interface IVisitedCityRecord extends ICityRecord {
  cityId: string;
  visitCount: number;
}
