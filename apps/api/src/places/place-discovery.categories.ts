import { EPlaceDiscoveryGroup } from './types/place-discovery.js';

export const GEOAPIFY_CATEGORIES_BY_DISCOVERY_GROUP: Record<EPlaceDiscoveryGroup, string[]> = {
  [EPlaceDiscoveryGroup.SIGHTS_LANDMARKS]: [
    'tourism.sights.archaeological_site',
    'tourism.sights.castle',
    'tourism.sights.fort',
    'tourism.sights.monastery',
    'tourism.sights.place_of_worship',
    'tourism.sights.ruines',
    'tourism.sights.tower',
    'entertainment.theme_park',
    'entertainment.water_park',
  ],
  [EPlaceDiscoveryGroup.CULTURE_MUSEUMS]: ['entertainment.museum'],
  [EPlaceDiscoveryGroup.NATURE_PARKS]: ['leisure.park', 'national_park', 'natural.protected_area'],
  [EPlaceDiscoveryGroup.HERITAGE]: ['heritage.unesco'],
};

export const GEOAPIFY_CATEGORIES_BY_SEARCH_GROUP: Record<EPlaceDiscoveryGroup, string[]> = {
  [EPlaceDiscoveryGroup.SIGHTS_LANDMARKS]: ['tourism.sights', 'tourism.attraction'],
  [EPlaceDiscoveryGroup.CULTURE_MUSEUMS]: ['entertainment.museum'],
  [EPlaceDiscoveryGroup.NATURE_PARKS]: ['leisure.park'],
  [EPlaceDiscoveryGroup.HERITAGE]: ['heritage.unesco', 'religion.place_of_worship'],
};

export const PLACE_DISCOVERY_GROUPS = Object.values(EPlaceDiscoveryGroup);
