import { getVisitedCountries } from "~/services/api/profile";

export function useAtlasVisitedCountries() {
  const auth = useAuth();
  const api = useTripdexApi();
  const travelFacts = useTravelFactsInvalidation();
  const owner = computed(() => auth.status.value === "authenticated" ? auth.profile.value?.id : undefined);
  const { data, status, error, refresh } = useLazyAsyncData(
    computed(() => "private-atlas-visits:" + (owner.value ?? "guest") + ":" + travelFacts.cacheKey.value),
    async () => {
      const ownerId = owner.value;
      return { ownerId, countries: ownerId ? await getVisitedCountries(api) : [] };
    },
    { server: false },
  );
  const visitedCountries = computed(() => data.value?.ownerId === owner.value ? data.value?.countries ?? [] : []);
  const loading = computed(() => status.value === "idle" || status.value === "pending");
  return { owner, visitedCountries, loading, status, error, refresh };
}
