export interface IDexCollection {
  id: string;
  slug: string;
  name: string;
  inclusionRule: string;
  visitedCount: number;
  totalCount: number;
  completed: boolean;
  members: IDexMember[];
}

interface IDexMember {
  placeId: string;
  name: string;
  country: string;
  countryIso2: string;
  city: string | null;
  visited: boolean;
}

export interface IDexResponse { collections: IDexCollection[] }
