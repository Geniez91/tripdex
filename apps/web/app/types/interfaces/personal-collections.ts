export interface IPersonalCollection {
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

export interface IPersonalCollectionDetail extends IPersonalCollection {
  members: IPersonalCollectionMember[];
}

export interface IPersonalCollectionPage {
  collections: IPersonalCollection[];
  nextOffset: number | null;
}
