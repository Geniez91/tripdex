export type TPreferenceKind = "countries" | "cities" | "places";
export type TPreferenceField = "favorite" | "wantToGo";
export type TVisitEligibility = "visited" | "unvisited" | "unknown" | "verify-on-save";
export interface IPreferenceFlags { favorite: boolean; wantToGo: boolean }
export interface IPreferenceEntry extends IPreferenceFlags {
  entityId: string;
  name: string;
  countrySlug: string;
  countryIso2: string;
  city: string | null;
}
export type TPreferences = Record<TPreferenceKind, IPreferenceEntry[]>;
