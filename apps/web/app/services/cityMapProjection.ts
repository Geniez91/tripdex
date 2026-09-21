import { geoNaturalEarth1 } from "d3-geo";
import type { GeoProjection } from "d3-geo";
import type { MapViewport } from "~/services/mapZoom";

export function createWorldProjection(viewport: MapViewport): GeoProjection {
  return geoNaturalEarth1().fitExtent(
    [
      [0, 0],
      [viewport.width, viewport.height],
    ],
    { type: "Sphere" },
  );
}

export function projectCityCoordinates(
  projection: GeoProjection,
  longitude: number | undefined,
  latitude: number | undefined,
): [number, number] | null {
  if (
    !Number.isFinite(longitude) ||
    !Number.isFinite(latitude) ||
    longitude === undefined ||
    latitude === undefined
  ) {
    return null;
  }
  return projection([longitude, latitude]);
}
