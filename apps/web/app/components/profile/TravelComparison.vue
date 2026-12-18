<script setup lang="ts">
import { Doughnut } from "vue-chartjs";
import { useTheme } from "vuetify";
import "../progression/chartRegistry";
import { continentVisuals } from "../progression/continentVisuals";
import ProgressDonut from "../progression/ProgressDonut.vue";
import CountryFlag from "~/components/tripdex/CountryFlag.vue";
import { readComparison } from "~/services/api/traveler-profile";
import type { CountryMemory } from "~/types/interfaces/photo-contests";

const props = defineProps<{ username: string }>();
const api = useTripdexApi();
const social = useSocialDataInvalidation();
const theme = useTheme();
const result = ref<Awaited<ReturnType<typeof readComparison>>>();
const { data: countries } = useCountryCatalog();
const regionNames = new Intl.DisplayNames("fr", { type: "region" });
const byId = computed(() => new Map(countries.value.map((c) => [c.id, c])));
const memories = useState<Record<string, CountryMemory>>(
  "public-country-memory-by-slug",
  () => ({}),
);
const broken = ref(new Set<string>());
const busy = ref(false);
const failed = ref(false);
const opened = ref(false);
let generation = 0;
const categoryIcons = { countries:"mdi-earth", cities:"mdi-city", places:"mdi-map-marker-outline" } as const;
const categories = {
  countries: "Pays",
  cities: "Villes",
  places: "Lieux",
} as const;
const groups = {
  common: "En commun",
  mine: "Mes découvertes",
  theirs: "Ses découvertes",
} as const;
const keys = ["common", "mine", "theirs"] as const;
const active = ref<keyof typeof categories>("countries");
const limits = reactive({ common: 6, mine: 6, theirs: 6 });
watch(active, () => Object.assign(limits, { common: 6, mine: 6, theirs: 6 }));
const colors = computed(() =>
  ["visited", "primary", "travel-action"].map(
    (k) => theme.current.value.colors[k],
  ),
);
const donuts = computed(() =>
  Object.entries(categories).map(([k, label]) => {
    const counts = keys.map(
      (key) => result.value?.[k as keyof typeof categories][key].count ?? 0,
    );
    return {
      label,
      counts,
      data: {
        labels: Object.values(groups),
        datasets: [
          { data: counts, backgroundColor: colors.value, borderWidth: 0 },
        ],
      },
    };
  }),
);
const continents = computed(() => {
  const rows = new Map<
    string,
    { code: string; total: number; mine: number; theirs: number }
  >();
  const visited = result.value?.countries;
  if (!visited) return [];
  const mine = new Set(
    [...visited.common.items, ...visited.mine.items].map((c) => c.id),
  );
  const theirs = new Set(
    [...visited.common.items, ...visited.theirs.items].map((c) => c.id),
  );
  for (const c of countries.value) {
    const row = rows.get(c.continentCode) ?? {
      code: c.continentCode,
      total: 0,
      mine: 0,
      theirs: 0,
    };
    row.total++;
    if (mine.has(c.id)) row.mine++;
    if (theirs.has(c.id)) row.theirs++;
    rows.set(c.continentCode, row);
  }
  return [...rows.values()].sort((a, b) => a.code.localeCompare(b.code));
});
function countryPhoto(slug: string) {
  const photo = memories.value[slug];
  return photo && !broken.value.has(photo.imageUrl) ? photo : undefined;
}
async function load() {
  if (busy.value) return;
  const token = ++generation;
  busy.value = true;
  failed.value = false;
  try {
    const page = await readComparison(api, props.username);
    if (token === generation) result.value = page;
  } catch {
    if (token !== generation) return;
    result.value = undefined;
    failed.value = true;
  } finally {
    if (token === generation) busy.value = false;
  }
}
const projection = computed(() => `${props.username}:${social.projectionKey.value}`);
watch(projection, () => {
  generation++;
  result.value = undefined;
  busy.value = false;
  failed.value = false;
}, { flush: "sync" });
watch(projection, () => { if (opened.value) void load(); });
onBeforeUnmount(() => { generation++; });
</script>
<template>
  <section class="my-6 comparison" aria-label="Comparer nos explorations">
    <details @toggle="opened = ($event.target as HTMLDetailsElement).open; opened && load()">
      <summary>Comparer nos explorations</summary>
      <p v-if="busy" role="status">Chargement de la comparaison…</p>
      <p v-else-if="failed" role="alert">
        Comparaison indisponible.
        <VBtn variant="text" @click="load">Réessayer</VBtn>
      </p>
      <template v-else-if="result">
        <p class="text-medium-emphasis mb-4">
          Moi et @{{ username }} · D’après les voyages partagés
        </p>
        <VRow no-gutters class="summary-grid w-100">
          <VCol v-for="chart in donuts" :key="chart.label" cols="12" sm="4">
            <VCard variant="flat" class="pa-4 pa-md-6 h-100">
              <h3>{{ chart.label }}</h3>
              <div
                v-if="chart.counts.some(Boolean)"
                class="ring my-2"
                aria-hidden="true"
              >
                <ClientOnly
                  ><Doughnut
                    :data="chart.data"
                    :options="{
                      animation: false,
                      responsive: true,
                      maintainAspectRatio: false,
                      cutout: '72%',
                      plugins: { legend: { display: false } },
                    }"
                /></ClientOnly>
              </div>
              <p v-else class="my-2">Aucune destination</p>
              <div v-for="(key, i) in keys" :key="key" class="legend">
                <span class="dot" :style="{ background: colors[i] }" />{{
                  groups[key]
                }}
                <strong>{{ chart.counts[i] }}</strong>
              </div>
            </VCard>
          </VCol>
        </VRow>
        <VTabs v-model="active" class="mt-4" aria-label="Destinations comparées"
          ><VTab v-for="(label, key) in categories" :key="key" :value="key"><VIcon :icon="categoryIcons[key]" size="18" class="me-1" aria-hidden="true" />{{
            label
          }}</VTab></VTabs
        >
        <section v-for="key in keys" :key="key" class="my-4">
          <h3>{{ groups[key] }} · {{ result[active][key].count }}</h3>
          <p v-if="!result[active][key].count" class="text-medium-emphasis">
            Aucune destination
          </p>
          <VRow v-else dense class="mt-1 ga-0">
            <VCol
              v-for="item in result[active][key].items.slice(0, limits[key])"
              :key="item.id"
              cols="12"
              :sm="result[active][key].count === 1 ? 12 : 6"
              :lg="result[active][key].count > 2 ? 4 : result[active][key].count === 2 ? 6 : 12"
            >
              <VCard variant="elevated" :elevation="1" class="destination">
                <template v-if="active === 'countries' && byId.get(item.id)">
                  <div class="visual">
                    <template v-if="countryPhoto(byId.get(item.id)!.slug)">
                      <img
                        loading="lazy"
                        alt=""
                        :src="countryPhoto(byId.get(item.id)!.slug)!.imageUrl"
                        @error="
                          broken.add(
                            ($event.target as HTMLImageElement).getAttribute(
                              'src',
                            )!,
                          )
                        "
                      />
                      <small
                        >@{{
                          countryPhoto(byId.get(item.id)!.slug)!.user.username
                        }}</small
                      >
                    </template>
                    <CountryFlag
                      v-else
                      loading="lazy"
                      :iso2="byId.get(item.id)!.iso2"
                    />
                  </div>
                  <NuxtLink :to="'/countries/' + byId.get(item.id)!.slug">{{
                    regionNames.of(byId.get(item.id)!.iso2) ?? item.name
                  }}</NuxtLink>
                </template>
                <template
                  v-else-if="
                    result.images[active + ':' + item.id] &&
                    !broken.has(
                      result.images[active + ':' + item.id]!.thumbnailUrl,
                    )
                  "
                >
                  <div class="visual">
                    <img
                      loading="lazy"
                      alt=""
                      :src="result.images[active + ':' + item.id]!.thumbnailUrl"
                      @error="
                        broken.add(
                          result.images[active + ':' + item.id]!.thumbnailUrl,
                        )
                      "
                    />
                  </div>
                  <div>
                    {{ item.name }}<br /><small
                      ><a
                        :href="
                          result.images[active + ':' + item.id]!.attributionUrl
                        "
                        target="_blank"
                        rel="noopener noreferrer"
                        >{{
                          result.images[active + ":" + item.id]!.attributionText
                        }}</a
                      ></small
                    >
                  </div>
                </template>
                <template v-else><div class="visual atlas-fallback"><VIcon
                    :icon="categoryIcons[active]" size="32"
                    aria-hidden="true"
                  /></div>
                  {{ item.name }}</template
                >
              </VCard>
            </VCol>
          </VRow>
          <VBtn
            v-if="result[active][key].count > limits[key]"
            variant="text"
            @click="limits[key] += 12"
            >Afficher davantage</VBtn
          >
        </section>
        <h3>Nos passeports comparés</h3>
        <p class="text-medium-emphasis">Pour @{{ username }}, seuls les voyages partagés entrent dans cette progression.</p>
        <p v-if="!countries.length" role="status">Catalogue des pays indisponible.</p>
        <VRow dense class="my-2 ga-0">
          <VCol
            v-for="row in continents"
            :key="row.code"
            cols="12"
            md="6"
          >
            <VCard variant="flat" class="pa-4 pa-md-6 h-100">
              <div :style="{ borderInlineStartColor: continentVisuals[row.code]?.color, backgroundColor: continentVisuals[row.code]?.track }" class="continent-banner mb-4 rounded">
                <img v-if="continentVisuals[row.code]" :src="continentVisuals[row.code]!.asset" alt="" loading="lazy">
                <h4>{{ continentVisuals[row.code]?.name ?? row.code }}</h4>
              </div>
              <div class="d-flex justify-space-around">
                <div
                  v-for="side in ['mine', 'theirs'] as const"
                  :key="side"
                  class="text-center traveler"
                >
                  <span>{{ side === "mine" ? "Moi" : "@" + username }}</span>
                  <ProgressDonut
                    :size="136" :color="theme.current.value.colors[side === 'mine' ? 'primary' : 'travel-action']"
                    :visited-countries="row[side]"
                    :total-countries="row.total"
                    :percentage="(100 * row[side]) / row.total"
                    :label="
                      row[side] +
                      ' sur ' +
                      row.total +
                      ' pays, ' +
                      ((100 * row[side]) / row.total).toFixed(1) +
                      ' %'
                    "
                  />
                  <strong class="stat">{{ row[side] }} / {{ row.total }}</strong>
                </div>
              </div>
            </VCard>
          </VCol>
        </VRow>
        <h3 v-if="result.collections.length">Nos collections</h3>
        <VRow dense class="my-2 ga-0">
          <VCol v-for="c in result.collections" :key="c.slug" cols="12" md="6">
            <VCard variant="flat" class="pa-4 pa-md-6 h-100"
              ><h4>{{ c.name }}</h4>
              <template v-for="side in ['mine', 'theirs'] as const" :key="side">
                <p class="mt-4 mb-1 d-flex flex-wrap align-baseline ga-2">
                  <span>{{ side === "mine" ? "Moi" : "@" + username }}</span>
                  <strong class="stat ms-auto">{{ c[side] }} / {{ c.total }}</strong>
                  <span>{{ (c.total ? c[side] / c.total : 0).toLocaleString("fr-FR", {style:"percent", maximumFractionDigits:1}) }}</span>
                </p>
                <VProgressLinear
                  :model-value="c[side]"
                  :max="c.total" height="10" rounded
                  :color="side === 'mine' ? 'primary' : 'travel-action'"
                  aria-hidden="true"
                />
              </template>
            </VCard>
          </VCol>
        </VRow>
      </template>
    </details>
  </section>
</template>
<style scoped>
.comparison :deep(.v-row) { margin-inline: 0; width: 100%; gap: 0; }
.comparison :deep(.v-row > [class*="v-col-"]) { padding: .4rem; min-width: 0; }
.continent-banner { display:flex; align-items:center; gap:1rem; padding:.75rem 1rem; background:rgb(var(--v-theme-ocean)); }
.continent-banner { border-inline-start:5px solid; }
.continent-banner img { width:6rem; height:4.5rem; object-fit:contain; }
.comparison h3 { font-size:clamp(21px, 2vw, 24px); }
.comparison h4, .summary-grid h3, .destination { font-size:19px; }
.destination small, .legend { font-size:14px; }
.traveler { width:50%; min-width:0; }
.traveler > span { display:block; font-weight:600; margin-block:.5rem; }
.stat, .legend strong { font-size:22px; font-variant-numeric:tabular-nums; }
.comparison {
  font-size:16px;
  border-block: 1px solid rgb(var(--v-theme-outline));
  overflow-wrap: anywhere;
}
summary {
  cursor: pointer;
  padding-block: 0.85rem;
  font:
    600 clamp(26px, 2vw, 30px) Georgia,
    serif;
}
.comparison :deep(.donut-center strong) {
  font-size: 22px;
  white-space: nowrap;
}
.ring {
  height: clamp(144px, 14vw, 192px);
}
.legend {
  display: flex;
  align-items: center;
  gap: 0.45rem;
  font-size: 15px;
}
.legend strong {
  margin-inline-start: auto;
}
.dot {
  width: 0.65rem;
  height: 0.65rem;
  border-radius: 50%;
}
.destination {
  display: flex;
  align-items: center;
  gap: 0.75rem;
  padding: 1rem;
  height: 100%;
}
.visual {
  width: min(38%, 260px);
  flex-shrink: 0;
  aspect-ratio: 2;
  background: rgb(var(--v-theme-ocean));
  display: grid;
  place-items: center;
  position: relative;
  overflow: hidden;
}
.visual img:not(.country-flag) {
  width: 100%;
  height: 100%;
  object-fit: cover;
}
.atlas-fallback {color:rgb(var(--v-theme-primary)); background-image:linear-gradient(0deg,transparent 95%,rgba(var(--v-theme-primary),.08) 95%),linear-gradient(90deg,transparent 95%,rgba(var(--v-theme-primary),.08) 95%);background-size:1rem 1rem}
.destination:focus-within {outline:2px solid rgb(var(--v-theme-primary));outline-offset:1px}
.destination a:hover {text-decoration-thickness:2px}
.visual small {
  position: absolute;
  bottom: 0;
  color: white;
  background: #20313d;
  font-size: 14px;
}
</style>
