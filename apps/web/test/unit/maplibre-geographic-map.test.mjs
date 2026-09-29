import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import vm from 'node:vm';
import ts from 'typescript';
import { parse } from '@vue/compiler-sfc';
import * as Vue from 'vue';

const france = { id: 'fra-id', iso3: 'FRA' };
const japan = { id: 'jpn-id', iso3: 'JPN' };
const world = {
  type: 'FeatureCollection',
  features: [
    { type: 'Feature', properties: { iso3: 'FRA', label: [2, 46] }, geometry: { type: 'Polygon', coordinates: [[[0, 44], [4, 44], [4, 48], [0, 48], [0, 44]]] } },
    { type: 'Feature', properties: { iso3: 'JPN', label: [138, 36] }, geometry: { type: 'Polygon', coordinates: [[[130, 30], [146, 30], [146, 46], [130, 46], [130, 30]]] } },
  ],
};

function createHarness(selectedCountryId = null) {
  const source = readFileSync(new URL('../../app/components/maps/MapLibreGeographicMap.vue', import.meta.url), 'utf8');
  const { descriptor, errors } = parse(source);
  assert.deepEqual(errors, []);
  const script = descriptor.scriptSetup.content
    .replace(/import[\s\S]*?from\s+["'][^"']+["'];/g, '')
    .replace('const element = ref<HTMLElement | null>(null);', 'const element = ref({});')
    .replace(/  maplibre\.setWorkerUrl\([\s\S]*?\);/, '');
  const exposed = ts.transpileModule(`(async () => { ${script}\n return {}; })()`, {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS },
  }).outputText;
  const props = Vue.reactive({
    cities: [], countries: [france, japan], world, selectedCountryId, countryAppearances: {},
  });
  const map = {
    commands: [], projections: [], sources: new Map(), handlers: new Map(),
    addControl() {},
    addSource(id, value) { this.sources.set(id, { ...value, setData: data => { this.sources.get(id).data = data; } }); },
    addLayer() {},
    getSource(id) { return this.sources.get(id); },
    setFilter() {},
    setProjection(projection) { this.projections.push(projection); },
    flyTo(command) { this.commands.push(command); },
    fitBounds(bounds, options) { this.commands.push({ bounds, options }); },
    getCanvas() { return { style: {} }; },
    on(event, layerOrHandler, handler) { this.handlers.set(event, handler ?? layerOrHandler); },
    remove() {},
  };
  let mounted;
  const scope = Vue.effectScope();
  const state = scope.run(() => vm.runInNewContext(exposed, {
    ...Vue,
    document: { createElement: () => ({ style: {}, remove() {} }), body: { appendChild() {} } },
    getComputedStyle: () => ({ color: '#000000' }),
    defineProps: () => props,
    defineEmits: () => () => {},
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
    assert.equal(JSON.stringify(h.map.commands), JSON.stringify([{ bounds: [[0, 44], [4, 48]], options: { padding: { top: 32, right: 32, bottom: 32, left: 32 }, maxZoom: 5.5, essential: true } }]));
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
    assert.equal(JSON.stringify(h.map.commands), JSON.stringify([{ bounds: [[130, 30], [146, 46]], options: { padding: { top: 32, right: 32, bottom: 32, left: 32 }, maxZoom: 5.5, essential: true } }]));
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
