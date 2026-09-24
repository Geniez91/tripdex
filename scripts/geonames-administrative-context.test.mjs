import assert from "node:assert/strict";
import test from "node:test";
import {
  parseGeoNamesAdmin1,
  parseGeoNamesAdmin2,
  resolveAdministrativeContext,
  verifyGeoNamesReferenceInput,
} from "./geonames-administrative-context.mjs";
import { analyzeSemanticCitySlugs } from "./analyze-semantic-city-slugs.mjs";
import { createHash } from "node:crypto";

function candidate(id, name, admin1Code, admin2Code = null) {
  return { geonamesId: id, name, asciiname: name, countryIso2: "AA", featureCode: "PPL", admin1Code, admin2Code, latitude: id, longitude: id, population: 60000 };
}
const admin1Text = "AA.01\tNorth Region\tNorth Region\t1\nAA.02\tSouth Region\tSouth Region\t2\n";
const admin2Text = "AA.01.101\tNorth County\tNorth County\t3\nAA.01.102\tEast County\tEast County\t4\n";

test("parses and resolves pinned administrative context", () => {
  const admin1 = parseGeoNamesAdmin1(admin1Text);
  const admin2 = parseGeoNamesAdmin2(admin2Text);
  assert.equal(resolveAdministrativeContext(candidate(1, "City", "01", "101"), admin1, admin2).admin1.name, "North Region");
  assert.equal(resolveAdministrativeContext(candidate(1, "City", "01", "101"), admin1, admin2).admin2.name, "North County");
  assert.equal(resolveAdministrativeContext(candidate(1, "City", "99"), admin1, admin2).admin1, null);
  assert.throws(() => parseGeoNamesAdmin1("AA.01\tOne\tOne\t1\nAA.01\tTwo\tTwo\t2\n"), /Duplicate administrative mapping/);
  assert.throws(() => parseGeoNamesAdmin2("AA.01\tBroken\tBroken\t1\n"), /Invalid admin2 code/);
});

test("rejects an administrative input that differs from its pin", () => {
  const bytes = Buffer.from(admin1Text);
  const sha256 = createHash("sha256").update(bytes).digest("hex");
  assert.equal(verifyGeoNamesReferenceInput(bytes, { sha256 }, "fixture"), sha256);
  assert.throws(() => verifyGeoNamesReferenceInput(Buffer.from("changed"), { sha256 }, "fixture"), /checksum differs/);
});

test("proposes admin1 then admin1/admin2 slugs and blocks unresolved groups", () => {
  const admin1 = parseGeoNamesAdmin1(admin1Text);
  const admin2 = parseGeoNamesAdmin2(admin2Text);
  const output = analyzeSemanticCitySlugs({
    cities: [],
    publicationCandidates: [
      candidate(1, "Springfield", "01", "101"), candidate(2, "Springfield", "02"),
      candidate(3, "Riverside", "01", "101"), candidate(4, "Riverside", "01", "102"),
      candidate(5, "Duplicate", "01", "101"), candidate(6, "Duplicate", "01", "101"),
    ],
    overrides: [], admin1Mappings: admin1, admin2Mappings: admin2,
  });
  assert.deepEqual(output.admin1, { groups: 1, records: 2 });
  assert.deepEqual(output.admin1Admin2, { groups: 1, records: 2 });
  assert.deepEqual(output.unresolved, { groups: 1, records: 2 });
  assert.deepEqual(output.groups.find((group) => group.slug === "springfield").candidates.map((candidate) => candidate.proposedSlug), ["springfield-north-region", "springfield-south-region"]);
  assert.deepEqual(output.groups.find((group) => group.slug === "riverside").candidates.map((candidate) => candidate.proposedSlug), ["riverside-north-region-north-county", "riverside-north-region-east-county"]);
  assert.equal(output.groups.find((group) => group.slug === "duplicate").method, "unresolved");
});
test("blocks normalized administrative-name collisions", () => {
  const output = analyzeSemanticCitySlugs({
    cities: [],
    publicationCandidates: [candidate(7, "Accent", "01"), candidate(8, "Accent", "02")],
    overrides: [],
    admin1Mappings: parseGeoNamesAdmin1("AA.01\tS\u00e3o\tSao\t7\nAA.02\tSao\tSao\t8\n"),
    admin2Mappings: new Map(),
  });
  assert.deepEqual(output.unresolved, { groups: 1, records: 2 });
});
