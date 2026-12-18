import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import vm from "node:vm";
import ts from "typescript";

function luminance(hex) {
  const channels = hex
    .slice(1)
    .match(/../g)
    .map((value) => {
      const channel = parseInt(value, 16) / 255;
      return channel <= 0.04045
        ? channel / 12.92
        : ((channel + 0.055) / 1.055) ** 2.4;
    });
  return channels[0] * 0.2126 + channels[1] * 0.7152 + channels[2] * 0.0722;
}

test("TripDex text, actions and map boundaries meet contrast thresholds", () => {
  // Arrange
  const source = readFileSync(
    new URL("../../vuetify.config.ts", import.meta.url),
    "utf8",
  );
  const module = { exports: {} };
  const compiled = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS },
  }).outputText;
  vm.runInNewContext(compiled, {
    module,
    exports: module.exports,
    require: () => ({ defineVuetifyConfiguration: (value) => value }),
  });
  const colors = module.exports.default.theme.themes.tripdex.colors;
  for (const role of ["background", "surface", "primary", "secondary", "ink", "outline", "muted", "success", "warning", "error", "info", "sun", "travel-action", "visited"]) {
    assert.match(colors[role], /^#[0-9a-f]{6}$/i, role);
  }
  assert.notEqual(colors.visited, colors.success);
  const pairs = [
    ["on-travel-action", "travel-action", 4.5],
    ["travel-action", "surface", 4.5],
    ["on-visited", "visited", 3],
    ["visited", "surface", 3],
    ["primary", "background", 4.5],
    ["primary", "surface", 4.5],
    ["ink", "background", 4.5],
    ["on-primary", "primary", 4.5],
    ["on-background", "background", 4.5],
    ["on-surface", "surface", 4.5],
    ["muted", "background", 4.5],
    ["muted", "surface", 4.5],
    ["muted", "ocean", 4.5],
    ["primary", "ocean", 4.5],
    ["ink", "ocean", 4.5],
    ["on-travel-action", "ink", 4.5],
    ["ink", "surface", 4.5],
    ["map-border", "map-land", 3],
    ["map-visited", "map-land", 3],
    ["ink", "map-selected", 3],
  ];

  // Act
  for (const role of ["error", "success"]) {
    const foreground = colors[role].slice(1).match(/../g);
    const surface = colors.surface.slice(1).match(/../g);
    const tint = "#" + surface.map((channel, index) =>
      Math.round(parseInt(channel, 16) * 0.93 + parseInt(foreground[index], 16) * 0.07)
        .toString(16).padStart(2, "0"),
    ).join("");
    const ratio = (luminance(tint) + 0.05) / (luminance(colors[role]) + 0.05);
    assert.ok(ratio >= 4.5, `${role} on tinted surface: ${ratio.toFixed(2)}`);
  }
  const contrasts = pairs.map(([foreground, background, minimum]) => {
    const values = [
      luminance(colors[foreground]),
      luminance(colors[background]),
    ].sort((a, b) => b - a);
    return {
      foreground,
      background,
      minimum,
      ratio: (values[0] + 0.05) / (values[1] + 0.05),
    };
  });

  // Assert
  for (const { foreground, background, minimum, ratio } of contrasts) {
    assert.ok(
      ratio >= minimum,
      `${foreground} on ${background}: ${ratio.toFixed(2)} < ${minimum}`,
    );
  }
});

test("TripDex navigation, logging and visited badges use their theme roles", () => {
  const read = (path) => readFileSync(new URL(`../../app/${path}`, import.meta.url), "utf8");
  const shell = read("assets/main.css");
  const atlas = read("components/CountryAtlas.vue");
  assert.match(shell, /\.main-nav a\.router-link-active\s*\{\s*color: rgb\(var\(--v-theme-primary\)\)/);
  assert.doesNotMatch(shell, /#b66843|#fffdf7/i);
  assert.match(read("pages/index.vue"), /class="explorer-log-action"\s+color="travel-action"/);
  assert.match(read("components/TripForm.vue"), /class="primary-button travel-action-button"/);
  assert.match(atlas, /\.visited-city-check[^}]*--v-theme-visited[^}]*--v-theme-on-visited/);
  assert.doesNotMatch(atlas, /#6d9479/i);
});
