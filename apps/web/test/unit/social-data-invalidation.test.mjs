import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import vm from "node:vm";
import ts from "typescript";
import * as Vue from "vue";

const read = path => readFileSync(new URL("../../app/" + path, import.meta.url), "utf8");
const compile = source => ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
}).outputText;
function deferred() {
  let resolve, reject;
  const promise = new Promise((yes, no) => { resolve = yes; reject = no; });
  return { promise, resolve, reject };
}
async function settle() {
  for (let i = 0; i < 10; i++) await Vue.nextTick();
}

// Real Vue watchers, session/revision/cache composables, component scripts and API
// services. Only the transport and Nuxt lifecycle/SDK boundary are substituted.
function harness() {
  const states = new Map(), timers = new Map(), calls = [], components = [];
  let timerId = 0;
  let respond = async (method, path) => {
    if (method !== "get") return;
    if (path === "/me/relationships") return { incoming: ["bob"], outgoing: [], friends: [] };
    if (path === "/me/blocks") return [];
    if (path === "/me/profile-visibility") return { profileVisibility: "PUBLIC" };
    if (path === "/community/open-contest") return null;
    if (path.startsWith("/community/notebook?")) return { items: [], nextCursor: null };
    if (path.includes("/inspiration/")) return { items: [], nextOffset: null, hasFriends: false };
    if (path.startsWith("/profiles/")) return { username: "bob", relationship: "incoming", trips: [], nextOffset: null };
    if (path.startsWith("/me/travelers?")) return { items: [], nextAfter: null };
    if (path === "/community/activity") return { activities: [], nextCursor: null };
    return undefined;
  };
  const api = Object.fromEntries(["get", "post", "put", "delete"].map(method => [method, (path, options) => {
    calls.push({ method, path, options });
    return respond(method, path, options);
  }]));
  const globals = {
    ...Vue, console, URLSearchParams, Map, Set,
    useState(key, init) {
      if (!states.has(key)) states.set(key, Vue.ref(init()));
      return states.get(key);
    },
    clearNuxtData: () => {},
    useTripdexApi: () => api,
    useRuntimeConfig: () => ({ public: { apiBase: "http://api.test" } }),
    $fetch: url => api.get(new URL(url).pathname),
    useCountryCatalog: () => ({ data: Vue.ref([]) }),
    useTheme: () => ({ current: Vue.ref({ colors: {} }) }),
    document: { visibilityState: "visible", addEventListener() {}, removeEventListener() {} },
    setTimeout(callback) { const id = ++timerId; timers.set(id, callback); return id; },
    clearTimeout(id) { timers.delete(id); },
    require(name) {
      if (name.startsWith("~/services/api/") || name === "~/services/communityActivity") return load(name.slice(2) + ".ts");
      if (name === "~/components/progression/achievementPresentation") return load("components/progression/achievementPresentation.ts");
      if (name === "./api-url") return load("services/api/api-url.ts");
      if (name === "vuetify") return { useTheme: globals.useTheme };
      return {};
    },
  };
  function load(path) {
    const module = { exports: {} };
    vm.runInNewContext(compile(read(path)), { ...globals, exports: module.exports, module }, { filename: path });
    return module.exports;
  }
  Object.assign(globals, load("composables/useTripsState.ts"));
  Object.assign(globals, load("composables/usePrivateSession.ts"));
  const session = globals.usePrivateSession();
  session.changeUser("alice");
  globals.useAuth = () => ({
    profile: Vue.computed(() => session.scope.value.userId ? { username: session.scope.value.userId } : null),
    status: Vue.computed(() => session.scope.value.userId ? "authenticated" : "anonymous"),
    sessionVersion: Vue.computed(() => session.scope.value.version),
  });
  Object.assign(globals, load("composables/useSocialDataInvalidation.ts"));
  Object.assign(globals, load("composables/useCommunityActivity.ts"));
  function mount(path, names, props = {}) {
    const scope = Vue.effectScope(), mounted = [], beforeUnmount = [];
    let result;
    scope.run(() => {
      const source = read(path).split(/<script setup lang="ts">/)[1].split("</script>")[0];
      result = vm.runInNewContext(`(() => { ${compile(source)}; return { ${names.join(",")} }; })()`, {
        ...globals, exports: {}, defineProps: () => Vue.reactive(props),
        onMounted: callback => mounted.push(callback),
        onBeforeUnmount: callback => beforeUnmount.push(callback),
      }, { filename: path });
      for (const callback of mounted) callback();
    });
    const unmount = () => { for (const callback of beforeUnmount) callback(); scope.stop(); };
    components.push(unmount);
    return { ...result, unmount };
  }
  return {
    calls, session, mount, social: globals.useSocialDataInvalidation(), cache: globals.useCommunityActivity(),
    respond(fn) { const previous = respond; respond = (method, path, options) => fn(method, path, options, previous); },
    timers() { const pending = [...timers.values()]; timers.clear(); for (const callback of pending) callback(); },
    close() { for (const unmount of components) unmount(); },
  };
}
const connections = h => h.mount("components/profile/ConnectionsPanel.vue", ["act", "saveVisibility", "data", "busy", "error"]);
const traveler = h => h.mount("components/profile/TravelerProfile.vue", ["mutate", "load", "profile", "busy", "currentOffset"], { username: "bob" });
const notebook = h => h.mount("components/community/CommunityActivityFeed.vue", ["items", "cursor", "filter", "load", "contest", "error", "loading"], { revision: 0 });
const inspiration = h => h.mount("components/community/FriendInspiration.vue", ["page", "expanded", "load", "kind"], { revision: 0, countries: [] });
const comparison = h => h.mount("components/profile/TravelComparison.vue", ["result", "opened", "load", "busy"], { username: "bob" });
const friendTrip = h => h.mount("components/activity/FriendTrip.vue", ["trip", "load", "failed"], { id: "trip-b" });
const sources = h => h.mount("components/community/InspirationSources.vue", ["page", "load"], { kind: "countries", destination: "jp" });
const count = (h, prefix) => h.calls.filter(call => call.method === "get" && call.path.startsWith(prefix)).length;

function notebookTrip(title, coverUrl) {
  return {
    id: "trip-b", kind: "TRIP_STARTED", title, date: "2026-05-01",
    username: "bob", avatarUrl: null, endDate: null, coverUrl,
    rating: null, review: null, mine: false,
  };
}

test("malformed notebook pages enter the recoverable error state, not the empty state", async t => {
  const h = harness();
  t.after(() => h.close());
  let response = [];
  h.respond((method, path, options, fallback) =>
    path.startsWith("/community/notebook?") ? response : fallback(method, path, options),
  );
  const feed = notebook(h);
  await settle();

  assert.equal(feed.error.value, true);
  assert.equal(feed.loading.value, false);
  assert.equal(feed.items.value.length, 0);
  assert.equal(feed.cursor.value, null);

  response = { items: [], nextCursor: null };
  await feed.load();

  assert.equal(feed.error.value, false);
  assert.equal(feed.loading.value, false);
  assert.equal(feed.items.value.length, 0);
});

test("malformed notebook pagination preserves the accepted page and its retry cursor", async t => {
  const h = harness();
  t.after(() => h.close());
  let response = { items: [notebookTrip("Confirmed trip", null)], nextCursor: "page-2" };
  h.respond((method, path, options, fallback) =>
    path.startsWith("/community/notebook?") ? response : fallback(method, path, options),
  );
  const feed = notebook(h);
  await settle();

  for (const malformed of [
    { items: [null], nextCursor: null },
    { items: [{ ...notebookTrip("Unknown event", null), kind: "UNKNOWN" }], nextCursor: null },
    { items: [], nextCursor: 2 },
  ]) {
    response = malformed;
    await feed.load(true);

    assert.equal(feed.error.value, true);
    assert.equal(feed.items.value.length, 1);
    assert.equal(feed.items.value[0].title, "Confirmed trip");
    assert.equal(feed.cursor.value, "page-2");
  }

  response = { items: [{ ...notebookTrip("Next trip", null), id: "trip-c" }], nextCursor: null };
  await feed.load(true);

  assert.equal(feed.error.value, false);
  assert.equal(feed.items.value.length, 2);
  assert.equal(feed.items.value[1].title, "Next trip");
  assert.equal(feed.cursor.value, null);
});

test("accepted friendship refreshes each active projection exactly once, not before persistence", async t => {
  const h = harness(); t.after(() => h.close());
  const saved = deferred();
  let accepted = false;
  h.respond(async (method, path, options, fallback) => {
    if (method === "post") { await saved.promise; accepted = true; return; }
    if (path.startsWith("/community/notebook?")) return { items: accepted ? [notebookTrip("FRIENDS", "signed")] : [], nextCursor: null };
    return fallback(method, path, options);
  });
  const panel = connections(h), feed = notebook(h), suggestions = inspiration(h), profile = traveler(h), compare = comparison(h);
  compare.opened.value = true; await compare.load(); await settle();
  const pending = panel.act("accept", "bob");
  assert.equal(h.social.projectionKey.value, "1:0");
  assert.equal(count(h, "/community/notebook?"), 1);
  saved.resolve(); await pending; await settle();
  assert.equal(feed.items.value[0].title, "FRIENDS");
  for (const prefix of ["/community/notebook?", "/me/activity/inspiration/", "/me/relationships", "/profiles/bob?"]) assert.equal(count(h, prefix), 2, prefix);
  assert.equal(count(h, "/profiles/bob/comparison"), 2);
  assert.ok(suggestions.page.value); assert.ok(profile.profile.value);
});

for (const action of ["remove", "block", "unblock"]) {
  test(`${action} clears all sensitive projections immediately and ignores reads started before success`, async t => {
    const h = harness(); t.after(() => h.close());
    let revoked = false;
    const delayed = deferred();
    let delay = false;
    h.respond(async (method, path, options, fallback) => {
      if (method !== "get") { revoked = true; return; }
      if (path === "/me/relationships") return { incoming: [], outgoing: [], friends: ["bob"] };
      if (path.startsWith("/community/notebook?")) {
        if (delay) { delay = false; return delayed.promise; }
        return { items: revoked ? [] : [notebookTrip("secret", "signed")], nextCursor: revoked ? null : "page-2" };
      }
      if (path === "/community/notebook/trip-b") { if (revoked) throw new Error("404"); return { title: "secret", coverUrl: "signed" }; }
      if (path.includes("/inspiration/")) return { items: revoked ? [] : [{ id: "jp", title: "secret", friendCount: 1 }], nextOffset: null, hasFriends: !revoked };
      if (path.startsWith("/profiles/")) { if (revoked) throw new Error("404"); return { username: "bob", trips: [{ title: "secret", coverUrl: "signed" }], nextOffset: null, images: { secret: "signed" } }; }
      return fallback(method, path, options);
    });
    const panel = connections(h), feed = notebook(h), suggestions = inspiration(h), profile = traveler(h), compare = comparison(h), trip = friendTrip(h), source = sources(h);
    compare.opened.value = true; await compare.load(); await settle();
    suggestions.expanded.value = "jp";
    delay = true; const oldPage = feed.load(true);
    await panel.act(action, "bob");
    assert.equal(feed.items.value.length, 0);
    assert.equal(feed.cursor.value, null);
    assert.equal(suggestions.page.value, null);
    assert.equal(suggestions.expanded.value, null);
    assert.equal(profile.profile.value, undefined);
    assert.equal(compare.result.value, undefined);
    assert.equal(trip.trip.value, undefined);
    assert.equal(source.page.value, null);
    delayed.resolve({ items: [notebookTrip("obsolete", "obsolete-signed")], nextCursor: "obsolete" });
    await oldPage; await settle();
    assert.equal(feed.items.value.length, 0);
    assert.equal(trip.trip.value, undefined);
    assert.equal(profile.profile.value, undefined);
    assert.equal(compare.result.value, undefined);
    assert.equal(source.page.value.items.length, 0);
    assert.equal(suggestions.page.value.items.length, 0);
  });
}

test("unblocking reloads newly allowed public data without restoring the previous projection", async t => {
  const h = harness(); t.after(() => h.close());
  let blocked = true;
  h.respond(async (method, path, options, fallback) => {
    if (method === "delete") { blocked = false; return; }
    if (path.startsWith("/profiles/bob?")) { if (blocked) throw new Error("404"); return { username: "bob", relationship: "none", trips: [{ title: "public" }], nextOffset: null }; }
    return fallback(method, path, options);
  });
  const panel = connections(h), profile = traveler(h); await settle();
  assert.equal(profile.profile.value, undefined);
  await panel.act("unblock", "bob"); await settle();
  assert.equal(profile.profile.value.trips[0].title, "public");
  assert.equal(count(h, "/profiles/bob?"), 2);
});

for (const visibility of ["PRIVATE", "FRIENDS"]) {
  test(`PUBLIC profile to ${visibility} invalidates once after success, even if the follow-up read fails`, async t => {
    const h = harness(); t.after(() => h.close());
    let privateProfile = false;
    h.respond(async (method, path, options, fallback) => {
      if (method === "put") { privateProfile = true; return; }
      if (path === "/me/relationships" && privateProfile) throw new Error("offline");
      if (path.startsWith("/community/notebook?")) return { items: privateProfile ? [] : [notebookTrip("public", "signed")], nextCursor: null };
      return fallback(method, path, options);
    });
    const panel = connections(h), feed = notebook(h); await h.cache.load(); await settle();
    await panel.saveVisibility(visibility);
    assert.equal(feed.items.value.length, 0);
    assert.equal(h.cache.invalidated.value, true);
    assert.equal(h.cache.hasLoaded.value, false);
    assert.equal(h.social.visibilityKey.value, "1:1");
    await settle();
    assert.equal(feed.items.value.length, 0);
    assert.equal(count(h, "/community/notebook?"), 2);
    assert.ok(panel.error.value);
  });
}

test("requests and pending-request removal update relations without refreshing access projections", async t => {
  const h = harness(); t.after(() => h.close());
  const panel = connections(h), profile = traveler(h); notebook(h); inspiration(h); await settle();
  await profile.mutate("request"); await settle();
  assert.equal(h.social.relationshipsKey.value, "1:1");
  assert.equal(h.social.projectionKey.value, "1:0");
  await panel.act("remove", "bob"); await settle();
  assert.equal(count(h, "/me/relationships"), 3);
  assert.equal(count(h, "/profiles/bob?"), 3);
  assert.equal(count(h, "/community/notebook?"), 1);
  assert.equal(count(h, "/me/activity/inspiration/"), 1);
});

test("all failed mutation paths leave revisions and other views untouched; unchanged visibility does no write", async t => {
  const h = harness(); t.after(() => h.close());
  h.respond(async (method, path, options, fallback) => { if (method !== "get") throw new Error("rejected"); return fallback(method, path, options); });
  const panel = connections(h); notebook(h); inspiration(h); await settle();
  await panel.saveVisibility("PUBLIC");
  assert.equal(h.calls.filter(call => call.method !== "get").length, 0);
  for (const action of ["accept", "remove", "block", "unblock"]) await panel.act(action, "bob");
  await panel.saveVisibility("PRIVATE");
  const profile = traveler(h); await settle();
  for (const action of ["request", "accept", "remove"]) {
    await profile.load();
    await profile.mutate(action);
  }
  assert.equal(h.social.relationshipsKey.value, "1:0");
  assert.equal(h.social.visibilityKey.value, "1:0");
  assert.equal(h.cache.invalidated.value, false);
  assert.equal(count(h, "/community/notebook?"), 1);
  assert.equal(count(h, "/me/activity/inspiration/"), 1);
});

for (const nextUser of ["charlie", null]) {
  test(`session change to ${nextUser} clears local views and prevents late reads and mutations affecting the next session`, async t => {
    const h = harness(); t.after(() => h.close());
    const pending = deferred(), mutation = deferred();
    let delayed = false;
    h.respond(async (method, path, options, fallback) => {
      if (method !== "get") return mutation.promise;
      if (path.startsWith("/profiles/bob?")) return delayed ? pending.promise : { username: "bob", relationship: "friends", trips: [{ title: "alice-only", coverUrl: "signed" }], nextOffset: null };
      return fallback(method, path, options);
    });
    const panel = connections(h), profile = traveler(h), feed = notebook(h), suggestions = inspiration(h); await settle();
    const saving = panel.act("block", "bob");
    delayed = true; const reading = profile.load(12);
    h.session.changeUser(nextUser);
    assert.equal(profile.profile.value, undefined);
    assert.equal(panel.data.value, undefined);
    assert.equal(feed.items.value.length, 0);
    assert.equal(suggestions.page.value, null);
    h.close(); // Real keyed pages unmount on logout/account switch.
    mutation.resolve(); pending.resolve({ trips: [{ title: "obsolete", coverUrl: "signed" }] });
    await Promise.all([saving, reading]); await settle();
    assert.equal(profile.profile.value, undefined);
    assert.equal(h.social.projectionKey.value, "2:0");
    assert.equal(h.cache.invalidated.value, false);
    assert.equal(panel.busy.value, false);
  });
}

test("relation invalidation clears search results synchronously and rejects the previous search page", async t => {
  const h = harness(); t.after(() => h.close());
  const delayed = deferred();
  let revoked = false, postpone = false;
  h.respond(async (method, path, options, fallback) => {
    if (method !== "get") { revoked = true; return; }
    if (path.startsWith("/me/travelers?")) return postpone ? delayed.promise : { items: revoked ? [] : [{ username: "bob", avatarUrl: "signed" }], nextAfter: "bob" };
    return fallback(method, path, options);
  });
  const panel = connections(h);
  const search = h.mount("components/community/TravelerSearch.vue", ["search", "page", "load"]);
  search.search.value = "bob"; h.timers(); await settle();
  assert.equal(search.page.value.items.length, 1);
  postpone = true; const pending = search.load("bob");
  await panel.act("block", "bob");
  assert.equal(search.page.value, null);
  postpone = false; h.timers(); await settle();
  delayed.resolve({ items: [{ username: "blocked", avatarUrl: "obsolete" }], nextAfter: null });
  await pending;
  assert.equal(search.page.value.items.length, 0);
});

test("personal notebook ignores social mutations; local offsets and normal pagination remain local", async t => {
  const h = harness(); t.after(() => h.close());
  const feed = notebook(h), suggestions = inspiration(h), profile = traveler(h); await settle();
  feed.filter.value = "personal"; await settle();
  await suggestions.load(6); await profile.load(12);
  const before = count(h, "/community/notebook?");
  h.social.invalidateRelationships(); await settle();
  assert.equal(count(h, "/community/notebook?"), before);
  assert.equal(h.calls.filter(call => call.path.includes("/inspiration/")).at(-1).path, "/me/activity/inspiration/countries?offset=6");
  assert.equal(h.calls.filter(call => call.path.startsWith("/profiles/bob?")).at(-1).path, "/profiles/bob?offset=12");
});

test("privacy cache discard removes retained public media and rejects an older in-flight response", async t => {
  const h = harness(); t.after(() => h.close());
  const old = deferred(); let delay = false;
  h.respond(async (method, path, options, fallback) => {
    if (path === "/community/activity") return delay ? old.promise : { activities: [{ type: "TRIP_LOGGED", trip: { id: "public", coverUrl: "signed" } }], nextCursor: "next" };
    return fallback(method, path, options);
  });
  await h.cache.load(); delay = true; const pending = h.cache.loadMore();
  h.cache.invalidate(true);
  assert.equal(h.cache.activities.value.length, 0);
  assert.equal(h.cache.nextCursor.value, null);
  old.resolve({ activities: [{ type: "TRIP_LOGGED", trip: { id: "obsolete" } }], nextCursor: "obsolete" });
  await pending;
  assert.equal(h.cache.activities.value.length, 0);
});

for (const [label, mount, prefix, readProjection, startRead] of [
  ["traveler profile", traveler, "/profiles/bob?", view => view.profile.value, view => view.load()],
  ["comparison", comparison, "/profiles/bob/comparison", view => view.result.value, view => view.load()],
  ["suggestions", inspiration, "/me/activity/inspiration/countries?", view => view.page.value, view => view.load(6)],
  ["source trips", sources, "/me/activity/inspiration/countries/jp/trips?", view => view.page.value, view => view.load(6)],
  ["shared trip", friendTrip, "/community/notebook/trip-b", view => view.trip.value, view => view.load()],
]) {
  test(`${label} cannot restore an older successful projection after the refreshed read is denied`, async t => {
    const h = harness(); t.after(() => h.close());
    const old = deferred(); let delay = false, denied = false;
    h.respond(async (method, path, options, fallback) => {
      if (method === "put") { denied = true; return; }
      if (path.startsWith(prefix)) {
        if (delay) { delay = false; return old.promise; }
        if (denied) throw new Error("404");
      }
      return fallback(method, path, options);
    });
    const panel = connections(h), view = mount(h); await settle();
    if (view.opened) { view.opened.value = true; await view.load(); }
    delay = true; const pending = startRead(view);
    await panel.act("block", "bob"); await settle();
    assert.ok(readProjection(view) == null);
    old.resolve({ title: "obsolete", coverUrl: "obsolete-signed", items: [{ id: "obsolete" }], trips: [{ title: "obsolete" }] });
    await pending; await settle();
    assert.ok(readProjection(view) == null, "obsolete data must not replace the denied projection");
  });
}

test("a delayed featured contest response cannot resume an obsolete notebook request after revocation", async t => {
  const h = harness(); t.after(() => h.close());
  const old = deferred(); let delay = false;
  h.respond(async (method, path, options, fallback) => {
    if (path === "/community/open-contest" && delay) { delay = false; return old.promise; }
    return fallback(method, path, options);
  });
  const panel = connections(h), feed = notebook(h); await settle();
  delay = true; const pending = feed.load();
  await panel.act("block", "bob"); await settle();
  const readsAfterBlock = count(h, "/community/notebook?");
  old.resolve({ contest: { id: "obsolete", endsAt: "2099-01-01T00:00:00.000Z" } });
  await pending; await settle();
  assert.equal(feed.contest.value, null);
  assert.equal(count(h, "/community/notebook?"), readsAfterBlock);
});

for (const direction of ["viewer blocks traveler", "traveler has also blocked viewer"]) {
  test(`server-denied projections stay removed on unblock when ${direction}`, async t => {
    const h = harness(); t.after(() => h.close());
    let restricted = false;
    h.respond(async (method, path, options, fallback) => {
      if (method === "put" || method === "delete") { restricted = true; return; }
      if (restricted && (path.startsWith("/profiles/") || path.startsWith("/community/notebook/trip-b"))) throw new Error("404");
      if (path.startsWith("/community/notebook?")) return { items: restricted ? [] : [notebookTrip("shared", "signed")], nextCursor: null };
      return fallback(method, path, options);
    });
    const panel = connections(h), feed = notebook(h), profile = traveler(h), trip = friendTrip(h); await settle();
    await panel.act(direction === "viewer blocks traveler" ? "block" : "unblock", "bob"); await settle();
    assert.equal(feed.items.value.length, 0);
    assert.equal(profile.profile.value, undefined);
    assert.equal(trip.trip.value, undefined);
    // Transport simulates the denied API response. This verifies frontend
    // removal, not the backend's unchanged bidirectional authorization policy.
  });
}
