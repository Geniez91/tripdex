import type { Ref } from "vue";
import type { TripdexApi } from "~/types/interfaces/api";
import type { IVisitedCityFact } from "~/types/interfaces/city-exploration";
import { getVisitedCities } from "~/services/api/city-exploration";

export function useCountryAtlasOwnerVisits(
  countryId: Ref<string | null>,
  authenticated: Ref<boolean>,
  api: TripdexApi,
) {
  const visits = ref<IVisitedCityFact[] | null>(null);
  const loading = ref(false);
  const failed = ref(false);
  let controller: AbortController | null = null;
  let requestVersion = 0;

  async function load(): Promise<void> {
    const requestedCountryId = countryId.value;
    const version = ++requestVersion;
    controller?.abort();
    visits.value = null;
    failed.value = false;
    if (!requestedCountryId || !authenticated.value) {
      loading.value = false;
      return;
    }

    const nextController = new AbortController();
    controller = nextController;
    loading.value = true;
    try {
      const result = await getVisitedCities(
        api,
        requestedCountryId,
        nextController.signal,
      );
      if (
        !nextController.signal.aborted &&
        version === requestVersion &&
        result.countryId === requestedCountryId
      ) {
        visits.value = result.visitedCities;
      }
    } catch {
      if (!nextController.signal.aborted && version === requestVersion) {
        failed.value = true;
      }
    } finally {
      if (!nextController.signal.aborted && version === requestVersion) {
        loading.value = false;
      }
    }
  }

  watch([countryId, authenticated], () => void load(), { immediate: true });
  onBeforeUnmount(() => controller?.abort());

  return { visits, loading, failed, reload: load };
}
