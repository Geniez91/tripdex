import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import vm from 'node:vm';
import ts from 'typescript';
import { parse } from '@vue/compiler-sfc';
import * as Vue from 'vue';
import { Color, createExpression, latest } from '@maplibre/maplibre-gl-style-spec';

const france = { id: 'fra-id', iso3: 'FRA' };
const japan = { id: 'jpn-id', iso3: 'JPN' };
const world = {
  type: 'FeatureCollection',
  features: [
    { type: 'Feature', properties: { iso3: 'FRA', label: [2, 46] }, geometry: { type: 'Polygon', coordinates: [[[0, 44], [4, 44], [4, 48], [0, 48], [0, 44]]] } },
    { type: 'Feature', properties: { iso3: 'JPN', label: [138, 36] }, geometry: { type: 'Polygon', coordinates: [[[130, 30], [146, 30], [146, 46], [130, 46], [130, 30]]] } },
  ],
};

function createHarness(selectedCountryId = null, mapContext = 'country-atlas', browser = {}) {
  const source = readFileSync(new URL('../../app/components/maps/MapLibreGeographicMap.vue', import.meta.url), 'utf8');
  const { descriptor, errors } = parse(source);
  assert.deepEqual(errors, []);
  const script = descriptor.scriptSetup.content
    .replace(/import[\s\S]*?from\s+["'][^"']+["'];/g, '')
    .replace('const element = ref<HTMLElement | null>(null);', 'const element = ref(mapContainer);')
    .replace(/  maplibre\.setWorkerUrl\([\s\S]*?\);/, '');
  const exposed = ts.transpileModule(`(async () => { ${script}\n return {}; })()`, {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS },
  }).outputText;
  const props = Vue.reactive({
    cities: [], countries: [france, japan], world, selectedCountryId, countryAppearances: {}, mapContext,
  });
  const map = {
    commands: [], projections: [], sources: new Map(), handlers: new Map(), layers: [], filters: new Map(), layouts: new Map(),
    addControl() {},
    addSource(id, value) { this.sources.set(id, { ...value, setData: data => { this.sources.get(id).data = data; } }); },
    addLayer(layer) { this.layers.push(layer); },
    getSource(id) { return this.sources.get(id); },
    setFilter(id, filter) { this.filters.set(id, filter); },
    setLayoutProperty(id, name, value) { this.layouts.set(`${id}:${name}`, value); },
    setProjection(projection) { this.projections.push(projection); },
    flyTo(command) { this.commands.push(command); },
    fitBounds(bounds, options) { this.commands.push({ bounds, options }); },
    getZoom() { return 2; },
    getCanvas() { return { style: {} }; },
    on(event, layerOrHandler, handler) { this.handlers.set(event, handler ?? layerOrHandler); },
    remove() {},
  };
  let mounted;
  const scope = Vue.effectScope();
  const state = scope.run(() => vm.runInNewContext(exposed, {
    ...Vue,
    document: { createElement: () => ({ style: {}, remove() {}, getContext: () => null }) },
    getComputedStyle: () => ({ backgroundColor: 'transparent' }),
    mapContainer: { appendChild() {} },
    ...browser,
    defineProps: () => props,
    defineEmits: () => () => {},
    EGeographicMapContext: { WorldExplorer: 'world-explorer', CountryAtlas: 'country-atlas' },
    onMounted: callback => { mounted = callback; },
    onBeforeUnmount: () => {},
    toCityMapGeoJson: cities => ({ type: 'FeatureCollection', features: cities }),
    require: name => name === 'maplibre-gl' ? {
      Map: class { constructor() { return map; } }, NavigationControl: class {},
    } : {},
  }));
  return {
    props,
    map,
    async load() { await state; await mounted(); map.handlers.get('load')(); await Vue.nextTick(); },
    async tick() { await Vue.nextTick(); },
    dispose() { scope.stop(); },
  };
}

test('MapLibre stylesheet is global so dynamically-created canvases cannot resize their container', () => {
  const source = readFileSync(new URL('../../app/components/maps/MapLibreGeographicMap.vue', import.meta.url), 'utf8');
  const { descriptor, errors } = parse(source);
  assert.deepEqual(errors, []);
  const mapLibreStyle = descriptor.styles.find(style => style.content.includes('maplibre-gl/dist/maplibre-gl.css'));
  assert.ok(mapLibreStyle);
  assert.notEqual(mapLibreStyle.scoped, true);
});

test('MapLibre camera follows only new semantic country selections', async () => {
  const h = createHarness();
  try {
    await h.load();
    assert.equal(JSON.stringify(h.map.commands), '[]', 'initial World view does not replay a camera command');
    assert.equal(JSON.stringify(h.map.projections), '[]', 'the declarative World globe is not replayed after load');

    h.props.cities = [{ id: 'city-1' }];
    h.props.countryAppearances = { FRA: { fill: '#123456' } };
    await h.tick();
    assert.equal(JSON.stringify(h.map.commands), '[]', 'async city and appearance updates do not move the camera');

    h.props.selectedCountryId = france.id;
    await h.tick();
    assert.equal(JSON.stringify(h.map.commands), JSON.stringify([{ bounds: [[0, 44], [4, 48]], options: { padding: { top: 32, right: 32, bottom: 32, left: 32 }, maxZoom: 8, essential: true } }]));
    assert.equal(JSON.stringify(h.map.projections), JSON.stringify([{ type: 'mercator' }]));

    h.map.commands.length = 0;
    h.props.cities = [{ id: 'city-2' }];
    await h.tick();
    assert.equal(JSON.stringify(h.map.commands), '[]', 'a user camera position is not overridden by source updates');

    h.props.selectedCountryId = france.id;
    await h.tick();
    assert.equal(JSON.stringify(h.map.commands), '[]', 'the same country selection does not refocus');

    h.props.selectedCountryId = japan.id;
    await h.tick();
    assert.equal(JSON.stringify(h.map.commands), JSON.stringify([{ bounds: [[130, 30], [146, 46]], options: { padding: { top: 32, right: 32, bottom: 32, left: 32 }, maxZoom: 8, essential: true } }]));
    assert.equal(JSON.stringify(h.map.projections), JSON.stringify([{ type: 'mercator' }]), 'Country-to-Country selection keeps the flat projection');

    h.map.commands.length = 0;
    h.props.selectedCountryId = null;
    await h.tick();
    assert.equal(JSON.stringify(h.map.commands), JSON.stringify([{ center: [0, 18], zoom: 1.25, essential: true }]));
    assert.equal(JSON.stringify(h.map.projections), JSON.stringify([{ type: 'mercator' }, { type: 'globe' }]));
  } finally {
    h.dispose();
  }
});

test('Country Atlas stages City points and labels by tier with scoped native filters', async () => {
  const h = createHarness(france.id);
  try {
    await h.load();
    const byId = new Map(h.map.layers.map(layer => [layer.id, layer]));
    const expected = [
      ['major', 0, 6, 0, 14],
      ['regional', 5, 5, 6.5, 13],
      ['local', 7.5, 4, 9.5, 12],
    ];
    for (const [tier, pointMinzoom, radius, labelMinzoom, size] of expected) {
      const point = byId.get(`city-points-${tier}`);
      const label = byId.get(`city-labels-${tier}`);
      assert.equal(point.minzoom, pointMinzoom);
      assert.equal(point.paint['circle-radius'], radius);
      assert.equal(JSON.stringify(h.map.filters.get(`city-points-${tier}`)), JSON.stringify(['all', ['==', ['get', 'countryId'], france.id], ['==', ['get', 'mapTier'], tier]]));
      assert.equal(label.minzoom, labelMinzoom);
      assert.equal(label.layout['text-size'], size);
      assert.equal(label.layout['text-allow-overlap'], false);
      assert.equal(JSON.stringify(h.map.filters.get(`city-labels-${tier}`)), JSON.stringify(['all', ['==', ['get', 'countryId'], france.id], ['==', ['get', 'mapTier'], tier]]));
    }
    assert.deepEqual(
      h.map.layers.filter(layer => layer.type === 'symbol' && layer.id.startsWith('city-labels-')).map(layer => layer.id),
      ['city-labels-local', 'city-labels-regional', 'city-labels-major'],
    );
  } finally {
    h.dispose();
  }
});

test('World Explorer keeps every City layer hidden after country selection', async () => {
  const h = createHarness(france.id, 'world-explorer');
  try {
    await h.load();
    const cityLayers = h.map.layers.filter(layer => layer.id.startsWith('city-'));
    assert.equal(cityLayers.length, 6);
    for (const layer of cityLayers) assert.equal(layer.layout.visibility, 'none');
    assert.equal(h.map.layouts.get('community-flows:visibility'), 'visible');
    assert.equal(h.map.layouts.get('community-memories:visibility'), 'visible');
  } finally {
    h.dispose();
  }
});

test('Explorer converts browser color-mix output to MapLibre color and falls back for missing fills', async () => {
  const sample = { style: {}, remove() {} };
  let canvasColor;
  const context = {
    set fillStyle(value) { canvasColor = value; },
    fillRect() {},
    getImageData() { return { data: [100, 120, 140, 255] }; },
  };
  const harness = createHarness(null, 'world-explorer', {
    mapContainer: { appendChild(element) { assert.equal(element, sample); } },
    document: {
      createElement: tag => tag === 'span' ? sample : { getContext: () => context },
    },
    getComputedStyle: () => ({ backgroundColor: 'color(srgb 0.392 0.471 0.549)' }),
  });
  try {
    harness.props.countryAppearances = { FRA: { fill: 'color-mix(in srgb, red, blue)' } };
    await harness.load();
    assert.equal(canvasColor, 'color(srgb 0.392 0.471 0.549)');
    const layer = harness.map.layers.find(({ id }) => id === 'countries');
    const expression = createExpression(layer.paint['fill-color'], latest.paint_fill['fill-color']);
    assert.equal(expression.result, 'success');
    const [active, neutral] = harness.map.sources.get('countries').data.features;
    assert.deepEqual(expression.value.evaluate({}, active), Color.parse('rgb(100, 120, 140)'));
    const fallback = expression.value.evaluate({}, neutral);
    assert.ok(fallback instanceof Color);
    assert.ok(fallback.r > 0.8 && fallback.g > 0.8 && fallback.b > 0.8);
    assert.deepEqual(expression.value.evaluate({}, { properties: { mapFill: 'invalid' } }), fallback);
  } finally {
    harness.dispose();
  }
});
