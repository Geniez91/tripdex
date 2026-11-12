import { defineVuetifyConfiguration } from "vuetify-nuxt-module/custom-configuration";

// Atlas navigation, travel journal actions, and explicit visited states.
export default defineVuetifyConfiguration({
  icons: { defaultSet: "mdi" },
  theme: {
    defaultTheme: "tripdex",
    themes: {
      tripdex: {
        dark: false,
        colors: {
          primary: "#315B6D",
          secondary: "#C88B3A",
          surface: "#FFFDF9",
          background: "#FAF8F3",
          ink: "#17212B",
          muted: "#596B74",
          sun: "#E8BA59",
          outline: "#DCD6CB",
          ocean: "#EAF2F3",
          "map-land": "#CFDAD9",
          "map-border": "#607A84",
          "map-visited": "#27677C",
          "map-selected": "#E8BA59",
          "on-sun": "#182C40",
          "travel-action": "#A74734",
          "on-travel-action": "#FFFFFF",
          visited: "#71806B",
          "on-visited": "#FFFFFF",
          info: "#315B6D",
          success: "#38654C",
          warning: "#8A601F",
          error: "#A43838",
          "on-surface": "#17212B",
          "on-background": "#17212B",
          "on-primary": "#FFFFFF",
        },
      },
    },
  },
  defaults: {
    VBtn: {
      rounded: "lg",
      elevation: 0,
      style: "text-transform: none; letter-spacing: normal",
    },
    VCard: { rounded: "lg", elevation: 0, border: true },
    VTextField: {
      variant: "outlined",
      color: "primary",
      density: "comfortable",
    },
    VSelect: { variant: "outlined", color: "primary", density: "comfortable" },
    VTextarea: {
      variant: "outlined",
      color: "primary",
      density: "comfortable",
    },
    VChip: { color: "ink", variant: "tonal", rounded: "lg", size: "small" },
  },
});
