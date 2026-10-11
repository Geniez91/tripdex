import { EPlaceDiscoveryGroup } from './types/place-discovery.js';

export const GEOAPIFY_CATEGORIES_BY_DISCOVERY_GROUP: Record<EPlaceDiscoveryGroup, string[]> = {
  [EPlaceDiscoveryGroup.SIGHTS_LANDMARKS]: ['tourism.sights', 'tourism.attraction'],
  [EPlaceDiscoveryGroup.CULTURE_MUSEUMS]: ['entertainment.museum'],
  [EPlaceDiscoveryGroup.NATURE_PARKS]: ['leisure.park'],
  [EPlaceDiscoveryGroup.HERITAGE]: ['heritage.unesco'],
};

export const GEOAPIFY_CATEGORIES_BY_SEARCH_GROUP: Record<EPlaceDiscoveryGroup, string[]> = {
  [EPlaceDiscoveryGroup.SIGHTS_LANDMARKS]: ['tourism.sights', 'tourism.attraction'],
  [EPlaceDiscoveryGroup.CULTURE_MUSEUMS]: ['entertainment.museum'],
  [EPlaceDiscoveryGroup.NATURE_PARKS]: ['leisure.park'],
  [EPlaceDiscoveryGroup.HERITAGE]: ['heritage.unesco', 'religion.place_of_worship'],
};

export const PLACE_DISCOVERY_GROUPS = Object.values(EPlaceDiscoveryGroup);
