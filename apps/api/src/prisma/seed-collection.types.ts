interface ICuratedPlace {
  name: string;
  iso2: string;
  latitude: number;
  longitude: number;
  qid: string | null;
  position?: number;
  reuseId?: string | null;
  fixedId?: string | null;
  reviewedGeoapifyId?: string | null;
}

export interface ICuratedCollection {
  slug: string;
  name: string;
  inclusionRule: string;
  members: readonly ICuratedPlace[];
}
