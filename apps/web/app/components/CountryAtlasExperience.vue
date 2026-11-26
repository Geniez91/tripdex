<script setup lang="ts">
import type { Country } from "~/types/tripdex";
import CountryFlag from "~/components/tripdex/CountryFlag.vue";
import CountryAtlas from "~/components/CountryAtlas.vue";
import CommunityCountryPanelContent from "~/components/community/CommunityCountryPanelContent.vue";
import { getVisitedCountries } from "~/services/api/profile";
import { getCommunityCountryExplorer } from "~/services/api/community";

const props = defineProps<{ country: Country }>();
const config = useRuntimeConfig();
const auth = useAuth();
const api = useTripdexApi();
const travelFacts = useTravelFactsInvalidation();
const owner = computed(() => auth.profile.value?.id);
const { data: visited, status: visitStatus } = useAsyncData(
  computed(() => "private-preference-country-visits:" + (owner.value ?? "anonymous") + ":" + travelFacts.cacheKey.value),
  () => owner.value ? getVisitedCountries(api) : Promise.resolve([]),
  { server: false },
);
const clientReady = ref(false);
onMounted(() => { clientReady.value = true; });
const { data: communityDetail, status: communityStatus } = useLazyAsyncData(
  `country-atlas-community-${props.country.iso3}`,
  () => getCommunityCountryExplorer(config.public.apiBase, props.country.iso3),
  { server: false },
);
</script>

<template>
  <section class="country-atlas-experience" aria-labelledby="country-atlas-title">
    <header class="country-atlas-header">
      <h1 id="country-atlas-title">
        <CountryFlag :iso2="country.iso2" :name="country.name" />
        {{ country.name }}
      </h1>
      <p>Découvrez les villes et les lieux de ce pays.</p>
      <TripdexPreferenceActions :key="country.id" kind="countries" :entity-id="country.id"
        :eligibility="visitStatus !== 'success' ? 'unknown' : visited?.some(item => item.id === country.id) ? 'visited' : 'unvisited'" />
    </header>
    <CountryAtlas :country="country" />
    <section class="country-atlas-community" aria-label="Community">
      <h3>Community</h3>
      <CommunityCountryPanelContent
        page
        :country="country"
        :detail="communityDetail ?? null"
        :loading="clientReady && (communityStatus === 'pending' || communityStatus === 'idle')"
        :failed="clientReady && communityStatus === 'error'"
      />
      <details class="community-methodology">
        <summary>How are these data calculated?</summary>
        <p>The total counts distinct travelers on trips that have already started. Current presence relies on stay dates with an end date.</p>
      </details>
    </section>
  </section>
</template>

<style scoped>
.country-atlas-experience { margin: 24px 20px 48px; }
.country-atlas-header h1 {
  display: flex;
  align-items: center;
  gap: 8px;
  margin: 0;
  font: 600 clamp(30px, 4vw, 46px)/1.1 Georgia, serif;
}
.country-atlas-header p { margin: 10px 0 24px; color: rgb(var(--v-theme-muted)); }
.country-atlas-community { margin-top: 44px; }
.country-atlas-community > h3 { margin: 0 0 18px; font: 600 28px/1.2 Georgia, serif; }
.community-methodology { margin-top: 24px; color: rgb(var(--v-theme-muted)); font-size: 13px; line-height: 1.6; }
.community-methodology summary { cursor: pointer; color: rgb(var(--v-theme-primary)); font-weight: 650; }
.community-methodology p { max-width: 760px; margin: 10px 0 0; }
@media (max-width: 600px) {
  .country-atlas-experience { margin-inline: 16px; }
}
</style>
