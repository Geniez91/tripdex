import { BadRequestException, Injectable, type PipeTransform } from '@nestjs/common';

export interface IPersonalCollectionName {
  name: string;
}

export interface IPersonalCollectionSummary {
  id: string;
  name: string;
  visitedCount: number;
  totalCount: number;
  completed: boolean;
}

export interface IPersonalCollectionPlace {
  placeId: string;
  name: string;
  country: string;
  countryIso2: string;
  city: string | null;
}

export interface IPersonalCollectionMember extends IPersonalCollectionPlace {
  visited: boolean;
}

export interface IPersonalCollectionDetail extends IPersonalCollectionSummary {
  members: IPersonalCollectionMember[];
}

@Injectable()
export class PersonalCollectionNamePipe implements PipeTransform<unknown, IPersonalCollectionName> {
  transform(value: unknown): IPersonalCollectionName {
    if (!value || typeof value !== 'object' || Object.keys(value).length !== 1 ||
        !('name' in value) || typeof value.name !== 'string') {
      throw new BadRequestException('Only a collection name is accepted.');
    }
    const name = value.name.trim();
    if (!name || name.length > 100 || name.includes('\0')) {
      throw new BadRequestException('A collection name of 1 to 100 characters is required.');
    }
    return { name };
  }
}

@Injectable()
export class PersonalCollectionOffsetPipe implements PipeTransform<unknown, number> {
  transform(value: unknown): number {
    if (value === undefined) return 0;
    if (typeof value !== 'string' || !/^\d+$/.test(value) || Number(value) > 2_147_483_647) {
      throw new BadRequestException('Invalid collection offset.');
    }
    return Number(value);
  }
}

@Injectable()
export class PersonalCollectionSearchPipe implements PipeTransform<unknown, string> {
  transform(value: unknown): string {
    const query = typeof value === 'string' ? value.trim() : '';
    if (query.length < 2 || query.length > 100 || query.includes('\0')) {
      throw new BadRequestException('A search of 2 to 100 characters is required.');
    }
    return query;
  }
}
