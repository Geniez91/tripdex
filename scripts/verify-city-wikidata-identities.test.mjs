import assert from "node:assert/strict";
import { test } from "node:test";
import { validateCityWikidataIdentity } from "./verify-city-wikidata-identities.mjs";

const claim = (value, rank = "normal") => ({ rank, mainsnak: { datavalue: { value } } });

test("city identity requires its exact GeoNames ID, not a matching label", () => {
  const city = { name: "Paris", geonamesId: 2988507, wikidataId: "Q90" };
  assert.equal(validateCityWikidataIdentity(city, { claims: { P1566: [claim("2988507")] } }), true);
  assert.equal(validateCityWikidataIdentity(city, { labels: { en: { value: "Paris" } }, claims: { P1566: [claim("4717560")] } }), false);
  assert.equal(validateCityWikidataIdentity(city, { claims: { P1566: [claim("2988507", "deprecated")] } }), false);
  assert.equal(validateCityWikidataIdentity(city, undefined), false);
});

test("reviewed Barcelona exception requires exact city, country, label and coordinates", () => {
  const city = { name: "Barcelona", iso2: "ES", geonamesId: 3128760, wikidataId: "Q1492", latitude: 41.38879, longitude: 2.15899 };
  const entity = { labels: { en: { value: "Barcelona" } }, claims: { P17: [claim({ id: "Q29" })], P625: [claim({ latitude: 41.3825, longitude: 2.17694 })] } };
  assert.equal(validateCityWikidataIdentity(city, entity), true);
  assert.equal(validateCityWikidataIdentity(city, undefined), false);
  assert.equal(validateCityWikidataIdentity({ ...city, iso2: "VE" }, entity), false);
  assert.equal(validateCityWikidataIdentity(city, { ...entity, claims: { ...entity.claims, P17: [claim({ id: "Q717" })] } }), false);
  assert.equal(validateCityWikidataIdentity(city, { ...entity, claims: { ...entity.claims, P625: [claim({ latitude: 10, longitude: -64 })] } }), false);
});
