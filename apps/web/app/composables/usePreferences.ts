import { getPreferences, patchPreference } from "~/services/api/preferences";
import { statusCodeFrom } from "~/services/errors";
import type { IPreferenceFlags, TPreferenceField, TPreferenceKind, TPreferences } from "~/types/interfaces/preferences";

export function usePreferences() {
  const api = useTripdexApi();
  const { scope } = usePrivateSession();
  const state = useState("tripdex-preferences", () => ({
    version: -1,
    status: "idle" as "idle" | "pending" | "success" | "error",
    entries: { countries: [], cities: [], places: [] } as TPreferences,
    flags: {} as Record<string, IPreferenceFlags>,
    pending: {} as Record<string, boolean>,
    revision: 0,
  }));

  function reset() {
    if (state.value.version === scope.value.version) return;
    state.value = {
      version: scope.value.version, status: "idle",
      entries: { countries: [], cities: [], places: [] }, flags: {}, pending: {}, revision: 0,
    };
  }

  const current = (version: number) => version === scope.value.version;

  async function load(refresh = false) {
    reset();
    const { version, revision, status } = state.value;
    if (!scope.value.userId || status === "pending" || (!refresh && status === "success")) return;
    state.value.status = "pending";
    try {
      const entries = await getPreferences(api);
      if (!current(version)) return;
      state.value.entries = entries;
      if (state.value.revision === revision) state.value.flags = {};
      state.value.status = "success";
    } catch {
      if (current(version)) state.value.status = "error";
    }
  }

  function flags(kind: TPreferenceKind, id: string): IPreferenceFlags {
    if (!current(state.value.version)) return { favorite: false, wantToGo: false };
    const entry = state.value.flags[kind + ":" + id] ?? state.value.entries[kind].find(row => row.entityId === id);
    return { favorite: entry?.favorite ?? false, wantToGo: entry?.wantToGo ?? false };
  }

  async function set(kind: TPreferenceKind, id: string, field: TPreferenceField, value: boolean) {
    reset();
    const key = kind + ":" + id;
    const { version } = state.value;
    if (!scope.value.userId || state.value.pending[key]) return "ignored";
    state.value.pending[key] = true;
    try {
      const next = await patchPreference(api, kind, id, { [field]: value });
      if (!current(version)) return "ignored";
      state.value.flags[key] = next;
      state.value.revision++;
      return "saved";
    } catch (error) {
      if (!current(version)) return "ignored";
      return statusCodeFrom(error) === 422 ? "visit-required" : "error";
    } finally {
      if (current(version)) delete state.value.pending[key];
    }
  }

  return {
    load, flags, set,
    status: computed(() => current(state.value.version) ? state.value.status : "idle"),
    entries: computed(() => current(state.value.version) ? state.value.entries : null),
    pending: (kind: TPreferenceKind, id: string) => current(state.value.version) && !!state.value.pending[kind + ":" + id],
  };
}
