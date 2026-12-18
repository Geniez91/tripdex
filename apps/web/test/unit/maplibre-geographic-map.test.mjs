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
    cities: [], countries: [france, japan], world, selectedCountryId, countryAppearances: {}, mapContext, communityMemories: [],
  });
  const emitted = [];
  const map = {
    commands: [], projections: [], sources: new Map(), handlers: new Map(), layerHandlers: new Map(), layers: [], filters: new Map(), layouts: new Map(), images: new Map(), imageLoads: [], removed: false,
    hasImage(id) { return this.images.has(id); },
    async loadImage(url) { this.imageLoads.push(url); return { data: url }; },
    addImage(id, data) { assert.equal(this.removed, false); this.images.set(id, data); },
    removeImage(id) { this.images.delete(id); },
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
    on(event, layerOrHandler, handler) { if (handler) this.layerHandlers.set(`${event}:${layerOrHandler}`, handler); else this.handlers.set(event, layerOrHandler); },
    remove() { this.removed = true; },
  };
  let mounted;
  let beforeUnmount;
  const scope = Vue.effectScope();
  const state = scope.run(() => vm.runInNewContext(exposed, {
    ...Vue,
    document: { createElement: () => ({ style: {}, remove() {}, getContext: () => null }) },
    getComputedStyle: () => ({ backgroundColor: 'transparent' }),
    mapContainer: { appendChild() {} },
    ...browser,
    defineProps: () => props,
    defineEmits: () => (...args) => emitted.push(args),
    EGeographicMapContext: { WorldExplorer: 'world-explorer', CountryAtlas: 'country-atlas' },
    onMounted: callback => { mounted = callback; },
    onBeforeUnmount: callback => { beforeUnmount = callback; },
    toCityMapGeoJson: cities => ({ type: 'FeatureCollection', features: cities }),
    require: name => name === 'maplibre-gl' ? {
      Map: class { constructor() { return map; } }, NavigationControl: class {},
    } : {},
  }));
  return {
    props,
    map,
    emitted,
    async load() { await state; await mounted(); map.handlers.get('load')(); await Vue.nextTick(); },
    async tick() { await Vue.nextTick(); },
    dispose() { beforeUnmount?.(); scope.stop(); },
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

const memory = (id, countryCode = 'FRA', imageUrl = `https://images.test/${id}?signature=initial`) => ({
  countryCode, countryName: countryCode, contestId: `contest-${id}`, winnerSubmissionId: id,
  imageUrl, user: { username: id, avatarUrl: null }, trip: { id: `trip-${id}`, title: id },
});
const features = h => h.map.sources.get('community-memories').data.features;
const displayedImages = h => features(h).map(feature => h.map.images.get(feature.properties.imageId));
const clickMemory = (h, feature) => h.map.layerHandlers.get('click:community-memories')({ features: [feature] });
function deferredImage() {
  let resolve;
  const promise = new Promise(yes => { resolve = data => yes({ data }); });
  return { promise, resolve };
}
async function settleImages(h) {
  for (let i = 0; i < 5; i++) await h.tick();
}

test('memory replacement at the same index replaces its image and rejects the removed feature click', async t => {
  const h = createHarness(); t.after(() => h.dispose());
  const a = memory('a'), b = memory('b');
  h.props.communityMemories = [a]; await h.load(); await settleImages(h);
  const previous = features(h)[0];
  h.props.communityMemories = [b]; await settleImages(h);
  assert.deepEqual(displayedImages(h), [b.imageUrl]);
  assert.equal(h.map.images.size, 1);
  clickMemory(h, previous); assert.equal(h.emitted.at(-1)[1], null);
  clickMemory(h, features(h)[0]); assert.equal(h.emitted.at(-1)[1].winnerSubmissionId, 'b');
});

test('reordering, adding and removing memories preserves identity and cleans unused images', async t => {
  const h = createHarness(); t.after(() => h.dispose());
  const a = memory('a'), b = memory('b', 'JPN'), c = memory('c');
  h.props.communityMemories = [a, b]; await h.load(); await settleImages(h);
  const oldA = features(h)[0];
  h.props.communityMemories = [b, a, c]; await settleImages(h);
  assert.deepEqual(displayedImages(h), [b.imageUrl, a.imageUrl, c.imageUrl]);
  assert.equal(h.map.imageLoads.length, 3, 'reordering does not refetch unchanged signed URLs');
  clickMemory(h, oldA); assert.equal(h.emitted.at(-1)[1].winnerSubmissionId, 'a');
  h.props.communityMemories = [c]; await settleImages(h);
  assert.deepEqual([...h.map.images.values()], [c.imageUrl]);
  h.props.communityMemories = []; await settleImages(h);
  assert.equal(features(h).length, 0); assert.equal(h.map.images.size, 0);
});

test('in-place signed URL renewal removes the old photo and never serializes the URL into features', async t => {
  const h = createHarness(); t.after(() => h.dispose());
  h.props.communityMemories = [memory('a')]; await h.load(); await settleImages(h);
  const old = features(h)[0];
  const pending = deferredImage(); h.map.loadImage = () => pending.promise;
  h.props.communityMemories[0].imageUrl = 'https://images.test/new-photo?signature=renewed';
  await settleImages(h);
  assert.equal(h.map.images.size, 0, 'old media is discarded while the current URL loads');
  assert.doesNotMatch(JSON.stringify(features(h)), /https:|signature/);
  clickMemory(h, old); assert.equal(h.emitted.at(-1)[1], null);
  pending.resolve('renewed-image'); await settleImages(h);
  assert.deepEqual(displayedImages(h), ['renewed-image']);
  clickMemory(h, features(h)[0]); assert.equal(h.emitted.at(-1)[1].imageUrl, h.props.communityMemories[0].imageUrl);
});

test('inverse image resolutions and successive URL updates cannot restore obsolete photos', async t => {
  const h = createHarness(); t.after(() => h.dispose());
  const first = deferredImage(), second = deferredImage(), third = deferredImage();
  const responses = [first, second, third];
  h.map.loadImage = () => responses.shift().promise;
  h.props.communityMemories = [memory('a')]; await h.load();
  h.props.communityMemories[0].imageUrl = 'https://images.test/a?v=2'; await settleImages(h);
  h.props.communityMemories[0].imageUrl = 'https://images.test/a?v=3'; await settleImages(h);
  third.resolve('current'); await settleImages(h);
  second.resolve('obsolete-2'); first.resolve('obsolete-1'); await settleImages(h);
  assert.deepEqual(displayedImages(h), ['current']); assert.equal(h.map.images.size, 1);
});

test('a removed memory cannot install an image when its pending load completes', async t => {
  const h = createHarness(); t.after(() => h.dispose());
  const pending = deferredImage(); h.map.loadImage = () => pending.promise;
  h.props.communityMemories = [memory('a')]; await h.load();
  h.props.communityMemories = []; await settleImages(h);
  pending.resolve('removed'); await settleImages(h);
  assert.equal(h.map.images.size, 0); assert.equal(features(h).length, 0);
});

test('unmount removes loaded images and rejects outstanding image completions', async () => {
  const h = createHarness();
  h.props.communityMemories = [memory('a')]; await h.load(); await settleImages(h);
  const pending = deferredImage(); h.map.loadImage = () => pending.promise;
  h.props.communityMemories = [memory('a'), memory('b')]; await settleImages(h);
  h.dispose(); pending.resolve('after-unmount'); await settleImages(h);
  assert.equal(h.map.removed, true); assert.equal(h.map.images.size, 0);
});

test('a failed current photo stays absent rather than displaying a previously authorized image', async t => {
  const h = createHarness(); t.after(() => h.dispose());
  h.props.communityMemories = [memory('a')]; await h.load(); await settleImages(h);
  h.map.loadImage = async () => { throw new Error('unavailable image'); };
  h.props.communityMemories = [memory('a', 'FRA', 'https://images.test/new?signature=renewed')];
  await settleImages(h); assert.equal(h.map.images.size, 0);
});
