# Geography data

The exact upstream revisions are recorded in `geography-sources.json`.
Run `npm run data:prepare` from the repository root to reproduce the local data.
This command downloads the pinned sources; neither the seed nor the web app
needs an external geography service at runtime.

## Reviewed city catalog

`apps/api/src/prisma/data/cities.json` is a human-reviewed TripDex catalog,
not a provider import. To prepare a review artifact from an explicitly obtained
GeoNames `cities15000.txt` snapshot, run:

```sh
npm run data:prepare:cities -- --input /path/to/cities15000.txt --output data/city-catalog-candidates.json
npm run data:validate:cities
```

The command verifies the input SHA-256 against `geography-sources.json`; a changed
GeoNames download is rejected until that authoritative provenance is deliberately
repinned. It never downloads input, contacts a database, or updates `cities.json`.

Candidate records are review evidence only; adding a city to
the TripDex catalog is a separate, deliberate edit. The pinned snapshot hash,
retrieval date, selector version, and required attribution are in
`geography-sources.json`. GeoNames data is licensed under
[CC BY 4.0](https://creativecommons.org/licenses/by/4.0/): derived catalog
metadata must retain the stated GeoNames attribution. Prepared candidates start as
`unreviewed`; reviewers mark an evidence record `selected` only when it supports
a published national-capital city, or `rejected` when it does not. Candidates may
remain unreviewed or rejected and never need to appear in `cities.json`.

## Conservative publication review

`data/city-catalog-pplx-reviews.json` contains deliberate `KEEP` or `REJECT`
decisions keyed by GeoNames ID. New PPLX candidates without a decision remain
pending and are excluded from the publication set. Generate a temporary review
artifact from the pinned input with:

```sh
npm run data:prepare:city-publication -- --input /path/to/cities15000.txt --output /tmp/city-publication-review.json
```

The output is deterministic review evidence; it does not modify `cities.json`,
seed a database, or publish candidates.

`data/city-catalog-source-reconciliations.json` records reviewed cases where a
GeoNames candidate is excluded because it reconciles to another preferred
GeoNames candidate. Both source IDs must be pinned baseline candidates in the
same country; the preferred source must remain publication-eligible. Existing
canonical TripDex cities cannot be reconciled away, chains and cycles are
rejected, and the artifact is hashed into the generated publication evidence.

When a reviewed exception is absent from `cities15000`, pass a small local
JSON supplemental file with a `records` array. Each record supplies the same
review fields used by the output (`geonamesId`, name/asciiname, country ISO-2,
coordinates, populated-place feature class/code, population, and optional
aliases/admin codes). Its filename and SHA-256 are recorded in the output;
it is candidate evidence, not a second catalog or a runtime integration.

- Country names, ISO codes, regional classification and fallback coordinates:
  [mledoze/countries](https://github.com/mledoze/countries), **ODbL 1.0**.
  See `COUNTRIES-LICENSE.txt`. The derived country database and country metadata
  in the map are available under the same license. Only entries whose status is
  `officially-assigned` are included (249 countries and territories).
- Polygon geometry: [Natural Earth, Admin 0 countries, 1:50m](https://www.naturalearthdata.com/downloads/50m-cultural-vectors/50m-admin-0-countries-2/),
  [public domain](https://www.naturalearthdata.com/about/terms-of-use/).

Transformations: keep the common English country name, generate a normalized
slug, map the source region/subregion to AF/AN/AS/EU/NA/OC/SA, and strip unused map
properties. North America includes Central America and the Caribbean.

Map matching checks ISO_A3_EH, ISO_A3 and ADM0_A3 against the seed's ISO3 codes.
Non-ISO map entities remain neutral. Territories missing from the polygon data
are represented by points. Small polygons receive larger interactive markers
in the Vue component. Boundaries follow the upstream dataset; the map is not a
statement about sovereignty. ISO membership and a geographic polygon are
separate concepts, so no country is assigned by approximate name matching.

## City identity materialization

Canonical Wikidata QIDs live only in `apps/api/src/prisma/data/cities.json`.
The seed synchronizes the nullable `wikidataId` field without changing City IDs
or TripCity links. `geography-sources.json` records provenance and the reviewed
Barcelona exception, not a separate runtime mapping. Missing identities stay null.

Run `node scripts/verify-city-wikidata-identities.mjs` from the repository root
to audit existing QIDs against live Wikidata in read-only batches of 50. The
audit requires an exact non-deprecated P1566 GeoNames ID; the reviewed Barcelona
exception instead requires the exact label, Spanish country and coordinates.
It never discovers identities, writes the catalog or accesses the database.
Runtime rendering uses only persisted QIDs and the existing Wikimedia photo
resolver; no GeoNames or city-name lookup occurs during page rendering.

`cities.json` is the authoritative registry for published TripDex City IDs and
country-scoped slugs. New GeoNames-backed candidates receive an opaque UUID only
when a reviewed publication result is written into that catalog. The UUID is not
derived from GeoNames or another provider.

`city-catalog-slug-overrides.json` holds the small, explicit editorial choices
needed when a proposed source-name slug collides within a country. Entries are
keyed by GeoNames ID and must name a unique semantic slug. Analyze a temporary
conservative publication artifact before materialization with:

```sh
npm run data:analyze:city-identities -- --publication /tmp/city-publication-review.json --output /tmp/city-identity-analysis.json
```

The command never assigns UUIDs, modifies `cities.json`, or seeds a database.
Unresolved collisions deliberately leave publication materialization blocked.

## City slug collision review

Generate the collision queue only after preparing a publication artifact from the
checksum-pinned GeoNames input:

```sh
npm run data:prepare:city-slug-collision-review -- --publication /tmp/city-publication-review.json --output /tmp/city-slug-collision-review.json
```

The generated queue is deterministic review evidence. It includes source and
canonical identity context, admin codes, and pairwise Haversine distances; it
makes no duplicate, slug, or publication decision.

## GeoNames administrative context

`cityAdministrativeNames` pins the offline GeoNames `admin1CodesASCII.txt` and
`admin2Codes.txt` reference inputs. Generate temporary semantic collision evidence
from a pinned publication artifact with:

```sh
npm run data:analyze:semantic-city-slugs -- --publication /tmp/city-publication.json --admin1 /path/admin1CodesASCII.txt --admin2 /path/admin2Codes.txt --output /tmp/semantic-city-slugs.json
```


## Semantic identity preflight

Run the deterministic, no-UUID first-materialization preflight against a pinned
publication artifact and pinned administrative inputs:

```sh
npm run data:preflight:city-identities -- --publication /tmp/city-publication.json --admin1 /path/admin1CodesASCII.txt --admin2 /path/admin2Codes.txt --output /tmp/city-identity-preflight.json
```

It classifies each candidate as `EXISTING`, `BASE`, `ADMIN1`, `ADMIN1_ADMIN2`,
`OVERRIDE`, or `BLOCKED`. Unresolved semantic groups and final country-scoped
slug collisions remain outside automatic materialization; no UUIDs are generated.
Administrative names only propose first-materialization slugs; persisted catalog
slugs remain authoritative and are never updated from a later GeoNames download.
