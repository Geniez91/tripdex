export const preferenceKinds = ['countries', 'cities', 'places'] as const;
export type TPreferenceKind = typeof preferenceKinds[number];

export interface IPreferenceState {
  favorite: boolean;
  wantToGo: boolean;
}

export type TPreferencePatch = Partial<IPreferenceState>;

export interface IPreferenceEntry extends IPreferenceState {
  entityId: string;
  name: string;
  countrySlug: string;
  countryIso2: string;
  city: string | null;
}

export type TPreferences = Record<TPreferenceKind, IPreferenceEntry[]>;
export type TPreferenceMutation = IPreferenceState | 'missing' | 'visit-required';
