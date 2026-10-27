import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { setTimeout } from "node:timers/promises";

// Read-only audit of the single canonical catalog; never discovers or assigns QIDs.
export function validateCityWikidataIdentity(city, entity) {
  const claims = entity?.claims;
  const values = (property) => (claims?.[property] ?? [])
    .filter((claim) => claim.rank !== "deprecated")
    .map((claim) => claim.mainsnak?.datavalue?.value);
  if (values("P1566").includes(String(city.geonamesId))) return true;

  // Reviewed Barcelona exception: the municipal GeoNames ID differs from the
  // populated-place ID. Require the exact label, country and nearby coordinates.
  if (city.geonamesId !== 3128760 || city.wikidataId !== "Q1492" || city.iso2 !== "ES") return false;
  return entity?.labels?.en?.value === city.name
    && values("P17").some((value) => value?.id === "Q29")
    && values("P625").some((value) =>
      Math.abs(value?.latitude - city.latitude) < 0.05
      && Math.abs(value?.longitude - city.longitude) < 0.05);
}

export async function run() {
  const cities = JSON.parse(await readFile("apps/api/src/prisma/data/cities.json", "utf8"));
  const identified = cities.filter((city) => city.wikidataId);
  const qids = [...new Set(identified.map((city) => city.wikidataId))];
  const entities = new Map();
  for (let index = 0; index < qids.length; index += 50) {
    const url = new URL("https://www.wikidata.org/w/api.php");
    url.search = new URLSearchParams({ action: "wbgetentities", ids: qids.slice(index, index + 50).join("|"), props: "claims|labels", languages: "en", format: "json" });
    let response;
    for (let attempt = 0; attempt < 4; attempt += 1) {
      response = await fetch(url, { signal: AbortSignal.timeout(30000), headers: { "User-Agent": "TripDexCityIdentityAudit/1.0" } });
      if (response.status !== 429) break;
      await response.body?.cancel();
      await setTimeout(15000 * (attempt + 1));
    }
    if (!response.ok) throw new Error(`Wikidata audit HTTP ${response.status}; catalog unchanged.`);
    const data = await response.json();
    if (data.error) throw new Error(`Wikidata audit: ${data.error.code}; catalog unchanged.`);
    for (const [qid, entity] of Object.entries(data.entities ?? {})) entities.set(qid, entity);
    if ((index / 50) % 20 === 0) console.log(`Audited ${Math.min(index + 50, qids.length)}/${qids.length} QIDs`);
    await setTimeout(1100);
  }
  const invalid = identified.filter((city) => !validateCityWikidataIdentity(city, entities.get(city.wikidataId)));
  if (invalid.length) throw new Error(`Unverified city identities: ${invalid.map((city) => `${city.iso2}/${city.slug}:${city.wikidataId}`).join(", ")}. Catalog unchanged.`);
  console.log(`Validated ${identified.length}/${cities.length} canonical city QIDs against live Wikidata; catalog unchanged.`);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) run().catch((error) => { console.error(error.message); process.exitCode = 1; });
