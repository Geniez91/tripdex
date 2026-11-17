import type { TripdexApi } from "~/types/interfaces/api";
import type { IDexCollection } from "~/types/interfaces/dex";

export function getDex(api: TripdexApi) {
  return api.get<IDexCollection | null>("/me/dex");
}
