import { createHash } from "node:crypto";

function ensure(condition, message) {
  if (!condition) throw new Error(message);
}

export function verifyGeoNamesReferenceInput(inputBytes, source, label) {
  ensure(/^[a-f0-9]{64}$/i.test(source?.sha256 ?? ""), `Invalid pinned ${label} SHA-256.`);
  const sha256 = createHash("sha256").update(inputBytes).digest("hex");
  ensure(
    sha256 === source.sha256.toLowerCase(),
    `${label} checksum differs from the pinned source. Expected ${source.sha256}, received ${sha256}.`,
  );
  return sha256;
}

function parseCode(code, level, lineNumber) {
  const parts = code.split(".");
  ensure(parts.length === level + 1 && /^[A-Z]{2}$/.test(parts[0]), `Invalid ${level === 1 ? "admin1" : "admin2"} code at line ${lineNumber}.`);
  ensure(parts.slice(1).every(Boolean), `Invalid administrative code at line ${lineNumber}.`);
  return parts;
}

function parseAdministrativeRows(sourceText, level) {
  const rows = new Map();
  for (const [index, line] of sourceText.split(/\r?\n/).filter(Boolean).entries()) {
    const lineNumber = index + 1;
    const values = line.split("\t");
    ensure(values.length === 4, `Invalid administrative mapping at line ${lineNumber}.`);
    const [countryIso2, admin1Code, admin2Code] = parseCode(values[0], level, lineNumber);
    const [name, asciiname, geonamesId] = values.slice(1);
    ensure(name.trim(), `Missing administrative name at line ${lineNumber}.`);
    ensure(asciiname.trim(), `Missing administrative ASCII name at line ${lineNumber}.`);
    ensure(Number.isInteger(Number(geonamesId)) && Number(geonamesId) > 0, `Invalid administrative GeoNames id at line ${lineNumber}.`);
    const key = level === 1 ? `${countryIso2}:${admin1Code}` : `${countryIso2}:${admin1Code}:${admin2Code}`;
    ensure(!rows.has(key), `Duplicate administrative mapping: ${key}.`);
    rows.set(key, { countryIso2, admin1Code, admin2Code: admin2Code ?? null, name, asciiname, geonamesId: Number(geonamesId) });
  }
  return rows;
}

export function parseGeoNamesAdmin1(sourceText) {
  return parseAdministrativeRows(sourceText, 1);
}

export function parseGeoNamesAdmin2(sourceText) {
  return parseAdministrativeRows(sourceText, 2);
}

export function resolveAdministrativeContext({ countryIso2, admin1Code, admin2Code }, admin1Mappings, admin2Mappings) {
  const admin1 = admin1Code ? admin1Mappings.get(`${countryIso2}:${admin1Code}`) ?? null : null;
  const admin2 = admin1Code && admin2Code
    ? admin2Mappings.get(`${countryIso2}:${admin1Code}:${admin2Code}`) ?? null
    : null;
  return { admin1, admin2 };
}
