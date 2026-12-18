import { createRequire } from "node:module";
import { dirname, join } from "node:path";

const require = createRequire(import.meta.url);
// Serve package SVGs as local assets, never inline the flag collection into JS/CSS.
const countryFlagsDirectory = join(
  dirname(require.resolve("svg-country-flags/package.json")),
  "svg",
);

export default defineNuxtConfig({
  nitro: {
    publicAssets: [{ dir: countryFlagsDirectory, baseURL: "/country-flags" }],
  },
  compatibilityDate: "2025-07-15",
  devtools: { enabled: true },
  modules: ["vuetify-nuxt-module"],
  vuetify: {
    // Keep Nuxt's useLayout; Vuetify's equivalent is available as useVLayout.
    moduleOptions: { prefixComposables: ["useLayout"] },
  },
  css: ["~/assets/main.css"],
  hooks: {
    "vite:extendConfig"(config, { isClient }) {
      if (!isClient) return;
      config.plugins?.push({
        name: "tripdex:prebundle-client-dependencies",
        apply: "serve",
        configEnvironment: {
          // Nuxt's SSR compatibility hook clears includes before Vite resolves them.
          order: "post",
          handler(name: string) {
            if (name !== "client") return;
            return {
              optimizeDeps: {
                include: [
                  "@vue/devtools-core",
                  "@vue/devtools-kit",
                  "@supabase/supabase-js",
                  "maplibre-gl",
                  "vue-chartjs",
                  "chart.js",
                  "d3-geo",
                ],
              },
            };
          },
        },
      });
    },
  },
  runtimeConfig: {
    public: {
      apiBase: "http://localhost:3001",
      supabaseUrl: "",
      supabasePublishableKey: "",
    },
  },
  app: {
    head: {
      htmlAttrs: { lang: "fr" },
      title: "TripDex — Votre carnet de voyage",
      meta: [
        {
          name: "description",
          content:
            "Gardez une trace de vos voyages et retrouvez les pays visités sur votre carte du monde.",
        },
      ],
    },
  },
});
