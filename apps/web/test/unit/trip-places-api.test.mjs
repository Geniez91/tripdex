import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import vm from "node:vm";
import ts from "typescript";

const source = readFileSync(
  new URL("../../app/services/api/trips.ts", import.meta.url),
  "utf8",
);
const module = { exports: {} };
vm.runInNewContext(
  ts.transpileModule(source, {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
    },
  }).outputText,
  { module, exports: module.exports },
);
const { removeTripPlace } = module.exports;

test("removes a Place association through its owner-scoped DELETE endpoint", async () => {
  // Arrange
  const calls = [];
  const api = {
    delete: async (path) => {
      calls.push(path);
      return { placeId: "place-a" };
    },
  };
  // Act
  const result = await removeTripPlace(api, "trip-a", "place-a");
  // Assert
  assert.deepEqual(calls, ["/me/trips/trip-a/places/place-a"]);
  assert.deepEqual(result, { placeId: "place-a" });
});
