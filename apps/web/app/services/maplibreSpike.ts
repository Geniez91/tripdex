import type {
  FeatureCollection,
  Geometry,
  LineString,
  Point,
} from "geojson";
import type {
  IMapLibreCatalogCity,
  IMapLibreCityFeatureProperties,
  IMapLibreDemoRouteStop,
} from "~/types/interfaces/maplibre-spike";

export const MAPLIBRE_SPIKE_DEMO_ROUTE_STOPS: IMapLibreDemoRouteStop[] = [
  { label: "Demo start: Lisbon", coordinates: [-9.1393, 38.7223] },
  { label: "Demo stop: Paris", coordinates: [2.3522, 48.8566] },
  { label: "Demo end: Tokyo", coordinates: [139.6917, 35.6895] },
];

function stableCityHash(id: string): number {
  let hash = 0;
  for (let index = 0; index < id.length; index++) {
    hash = (hash * 31 + id.charCodeAt(index)) >>> 0;
  }
  return hash;
}

// This only controls temporary map density in the spike. It is not a TripDex
// city importance, tourism, progression, or catalog-inclusion policy.
export function getSpikeCityVisibilityTier(id: string): number {
  const bucket = stableCityHash(id) % 100;
  if (bucket < 2) return 0;
  return bucket < 20 ? 1 : 2;
}

export function toMapLibreCityFeatures(
  cities: IMapLibreCatalogCity[],
): FeatureCollection<Point, IMapLibreCityFeatureProperties> {
  return {
    type: "FeatureCollection",
    features: cities.map((city) => ({
      type: "Feature",
      geometry: {
        type: "Point",
        coordinates: [city.longitude, city.latitude],
      },
      properties: {
        id: city.id,
        iso2: city.iso2,
        name: city.name,
        slug: city.slug,
        spikeVisibilityTier: getSpikeCityVisibilityTier(city.id),
      },
    })),
  };
}

export function demoRouteLineString(): LineString {
  return {
    type: "LineString",
    coordinates: MAPLIBRE_SPIKE_DEMO_ROUTE_STOPS.map((stop) => stop.coordinates),
  };
}

function visitCoordinates(value: unknown, coordinates: [number, number][]): void {
  if (!Array.isArray(value)) return;
  if (typeof value[0] === "number" && typeof value[1] === "number") {
    coordinates.push([value[0], value[1]]);
    return;
  }
  for (const child of value) visitCoordinates(child, coordinates);
}

export function geometryBounds(
  geometry: Geometry,
): [[number, number], [number, number]] | null {
  const coordinates: [number, number][] = [];
  if (geometry.type === "GeometryCollection") {
    for (const child of geometry.geometries) {
      const childBounds = geometryBounds(child);
      if (childBounds) coordinates.push(childBounds[0], childBounds[1]);
    }
  } else visitCoordinates(geometry.coordinates, coordinates);
  if (!coordinates.length) return null;
  const longitudes = coordinates.map(([longitude]) => longitude);
  const latitudes = coordinates.map(([, latitude]) => latitude);
  return [
    [Math.min(...longitudes), Math.min(...latitudes)],
    [Math.max(...longitudes), Math.max(...latitudes)],
  ];
}
