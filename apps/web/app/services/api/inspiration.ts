import type { TripdexApi } from "~/types/interfaces/api";
import type { TPreferenceKind } from "~/types/interfaces/preferences";
import type {
  IInspirationPage,
  ISourceTripPage,
} from "~/types/interfaces/inspiration";

export function inspiredDestinations(
  api: TripdexApi,
  kind: TPreferenceKind,
  offset: number,
) {
  return api.get<IInspirationPage>(
    `/me/activity/inspiration/${kind}?offset=${offset}`,
  );
}

export function inspirationSources(
  api: TripdexApi,
  kind: TPreferenceKind,
  id: string,
  offset: number,
) {
  return api.get<ISourceTripPage>(
    `/me/activity/inspiration/${kind}/${encodeURIComponent(id)}/trips?offset=${offset}`,
  );
}
