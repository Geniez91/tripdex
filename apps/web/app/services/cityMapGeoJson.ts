import type { FeatureCollection, Point } from "geojson";
import type {
  ICityMapFeatureProperties,
  ICityMapResponse,
} from "~/types/interfaces/city-map";

export function toCityMapGeoJson(
  cities: ICityMapResponse[],
): FeatureCollection<Point, ICityMapFeatureProperties> {
  return {
    type: "FeatureCollection",
    features: cities.map((city) => ({
      type: "Feature",
      geometry: { type: "Point", coordinates: [city.longitude, city.latitude] },
      properties: {
        id: city.id,
        countryId: city.countryId,
        name: city.name,
        slug: city.slug,
        mapTier: city.mapTier,
      },
    })),
  };
}
