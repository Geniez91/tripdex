import type { FeatureCollection, Geometry } from "geojson";
import type { MapProperties } from "~/types/interfaces/map";
import { getWorldGeometry } from "~/services/api/geography";

export function useWorldGeometry() {
  return useAsyncData<FeatureCollection<Geometry, MapProperties>>(
    "public-world-geometry",
    (_nuxtApp, { signal }) => getWorldGeometry(signal),
    { server: false, deep: false },
  );
}
