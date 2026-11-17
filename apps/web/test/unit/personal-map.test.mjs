import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import ts from 'typescript';
import * as Vue from 'vue';
import { parse, compileScript } from '@vue/compiler-sfc';
const france = { id: 'fr', iso3: 'FRA', name: 'France', slug: 'france' };
const canada = { id: 'ca', iso3: 'CAN', name: 'Canada', slug: 'canada' };
const source = readFileSync(new URL('../../app/components/profile/PersonalMap.vue', import.meta.url), 'utf8');
const descriptor = parse(source).descriptor;
function harness(home, visitedIso3 = []) {
  const residence = Vue.ref({ residenceCountry: home });
  const props = Vue.reactive({ countries: [france, canada], visitedIso3, available: true, loading: false });
  const body = descriptor.scriptSetup.content.replace(/import[\s\S]*?from\s+["'][^"']+["'];/g, '');
  const state = vm.runInNewContext(ts.transpileModule(`(() => { ${body}; return { appearances, home, selectedIso3, visitedCountry }; })()`, {
    compilerOptions: { target: ts.ScriptTarget.ES2022 },
  }).outputText, { ...Vue, defineProps: () => props, useResidence: () => ({ data: residence }) });
  return { ...state, residence, props };
}
test('residence receives a distinct color and country information without a house', () => {
  const h = harness(france);
  assert.equal(h.appearances.value.FRA.fill, '#B97864');
  assert.equal(h.appearances.value.FRA.description, 'Ton pays de résidence · À découvrir');
  assert.match(descriptor.template.content, /Résidence ·/);
  assert.doesNotMatch(source, /HomeCountryMarker|mdi-home|foreignObject/);
});
test('null residence keeps ordinary country colors', () => {
  const h = harness(null);
  assert.equal(h.home.value, null);
  assert.equal(h.appearances.value.FRA.fill, 'rgb(var(--v-theme-map-land))');
});
test('changing residence moves the color from France to Canada', () => {
  const h = harness(france);
  h.residence.value = { residenceCountry: canada };
  assert.equal(h.appearances.value.FRA.fill, 'rgb(var(--v-theme-map-land))');
  assert.equal(h.appearances.value.CAN.fill, '#B97864');
});
test('visited residence retains its visited state and does not change progression', () => {
  const h = harness(france, ['FRA']);
  assert.equal(h.appearances.value.FRA.description, 'Ton pays de résidence · Visité');
  assert.equal(h.appearances.value.FRA.fill, '#B97864');
  h.residence.value = { residenceCountry: canada };
  assert.equal(h.appearances.value.FRA.fill, 'rgb(var(--v-theme-map-visited))');
  assert.deepEqual([...h.props.visitedIso3], ['FRA']);
});
test('personal map compiles and community remains separate', () => {
  assert.doesNotThrow(() => compileScript(descriptor, { id: 'personal', inlineTemplate: true }));
  const page = parse(readFileSync(new URL('../../app/pages/index.vue', import.meta.url), 'utf8')).descriptor;
  assert.doesNotThrow(() => compileScript(page, { id: 'page', inlineTemplate: true }));
  const dashboard = parse(readFileSync(new URL('../../app/components/progression/ProgressionDashboard.vue', import.meta.url), 'utf8')).descriptor;
  assert.doesNotThrow(() => compileScript(dashboard, { id: 'progression', inlineTemplate: true }));
  const atlas = parse(readFileSync(new URL('../../app/pages/map/index.vue', import.meta.url), 'utf8')).descriptor;
  assert.doesNotMatch(page.template.content, /<ProgressionDashboard/);
  assert.match(atlas.template.content, /<ProgressionDashboard/);
  assert.doesNotMatch(atlas.template.content, /<PassportBook/);
  assert.doesNotMatch(atlas.template.content, /\/map\/passport|TravelStamp/);
  assert.match(dashboard.template.content, /<PersonalMap/);
  assert.match(descriptor.template.content, /:visited-iso3="visitedIso3"/);
});

test('only a selection in factual visited data makes the Country link available', () => {
  const h = harness(canada, ['FRA']);
  assert.equal(h.visitedCountry.value, null);
  h.selectedIso3.value = 'CAN';
  assert.equal(h.visitedCountry.value, null);
  h.selectedIso3.value = 'FRA';
  assert.equal(h.visitedCountry.value.slug, 'france');
  h.props.available = false;
  assert.equal(h.visitedCountry.value, null);
  h.props.available = true;
  h.props.visitedIso3 = [];
  assert.equal(h.visitedCountry.value, null);
  h.props.visitedIso3 = ['FRA'];
  h.selectedIso3.value = null;
  assert.equal(h.visitedCountry.value, null);
  assert.match(descriptor.template.content, /@select="selectedIso3 = \$event"/);
  assert.ok(descriptor.template.content.includes('/countries/${visitedCountry.slug}'));
});

test('Passport wraps each factual stamp in a named Country link and leaves placeholders outside it', () => {
  const passport = parse(readFileSync(new URL('../../app/components/passport/PassportBook.vue', import.meta.url), 'utf8')).descriptor;
  assert.doesNotThrow(() => compileScript(passport, { id: 'passport', inlineTemplate: true }));
  const template = passport.template.content;
  const earned = template.split('v-for="country in countries"')[1].split("</li>")[0];
  for (const value of ["<NuxtLink", '/countries/${country.slug}', ":aria-label", "country.name", "<TravelStamp", "collectible", "</NuxtLink>"]) assert.ok(earned.includes(value), value);
  assert.doesNotMatch(template.split('v-for="slot in emptySlots"')[1], /<NuxtLink/);
});
