export interface IMapLibreCatalogCity {
  id: string;
  iso2: string;
  name: string;
  slug: string;
  latitude: number;
  longitude: number;
}

export interface IMapLibreCityFeatureProperties {
  id: string;
  iso2: string;
  name: string;
  slug: string;
  spikeVisibilityTier: number;
}

export interface IMapLibreDemoRouteStop {
  label: string;
  coordinates: [number, number];
}
