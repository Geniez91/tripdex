import type { Country } from "~/types/tripdex";
import { getCountries } from "~/services/api/countries";

export function useCountryCatalog() {
  const config = useRuntimeConfig();
  return useAsyncData<Country[]>(
    "public-country-catalog",
    (_nuxtApp, { signal }) => getCountries(config.public.apiBase, signal),
    { server: false, default: () => [], deep: false },
  );
}
