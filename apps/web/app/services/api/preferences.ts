import type { TripdexApi } from "~/types/interfaces/api";
import type { IPreferenceFlags, TPreferenceKind, TPreferences } from "~/types/interfaces/preferences";

export function getPreferences(api: TripdexApi) {
  return api.get<TPreferences>("/me/preferences");
}

export function patchPreference(api: TripdexApi, kind: TPreferenceKind, id: string, change: Partial<IPreferenceFlags>) {
  return api.get<IPreferenceFlags>(`/me/preferences/${kind}/${encodeURIComponent(id)}`, {
    method: "PATCH", body: change,
  });
}
