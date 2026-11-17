import { db } from './db.js';
import type { ICuratedCollection } from './seed-collection.types.js';

export async function seedCollection(definition: ICuratedCollection): Promise<void> {
  await db.transaction(async (tx) => {
    const { Collection, CollectionMember, Country, Place, PlaceProviderMapping } = tx.orm.public;
    const { slug, name, inclusionRule, members } = definition;
    const collection = await Collection.upsert({ create: { slug, name, inclusionRule }, update: { name, inclusionRule }, conflictOn: { slug } });
    const placeIds = new Set<string>();
    for (const [index, member] of members.entries()) {
      const position = member.position ?? index;
      const country = await Country.where({ iso2: member.iso2 }).select('id').first();
      if (!country) throw new Error('Missing country for park: ' + member.name);
      const mapping = member.qid
        ? await PlaceProviderMapping.where({ provider: 'wikidata', externalId: member.qid }).select('placeId').first()
        : null;
      if (member.reuseId && mapping && mapping.placeId !== member.reuseId) {
        throw new Error('Conflicting Wikidata identity for Universal park: ' + member.name);
      }
      if (member.reuseId) {
        if (!member.reviewedGeoapifyId) throw new Error('Missing reviewed Geoapify identity: ' + member.name);
        const reviewedMapping = await PlaceProviderMapping.where({
          provider: 'geoapify', externalId: member.reviewedGeoapifyId,
        }).select('placeId').first();
        if (reviewedMapping?.placeId !== member.reuseId) {
          throw new Error('Conflicting Geoapify identity for Universal park: ' + member.name);
        }
      }
      const id = member.reuseId ?? mapping?.placeId ?? member.fixedId;
      let place = id ? await Place.where({ id }).select('id', 'countryId', 'latitude', 'longitude').first() : null;
      if ((member.reuseId || mapping) && !place) {
        throw new Error('Missing reviewed Universal place: ' + member.name);
      }
      if (place && place.countryId !== country.id) {
        throw new Error('Conflicting country for park: ' + member.name);
      }
      if (place && mapping && !member.reuseId && (
        Math.abs(place.latitude - member.latitude) > 0.025 ||
        Math.abs(place.longitude - member.longitude) > 0.025
      )) {
        throw new Error('Conflicting coordinates for curated park: ' + member.name);
      }
      if (!place) {
        place = await Place.create({
          ...(member.fixedId ? { id: member.fixedId } : {}),
          name: member.name, countryId: country.id, cityId: null,
          latitude: member.latitude, longitude: member.longitude,
        });
      }
      if (placeIds.has(place.id)) throw new Error('Duplicate canonical Universal place: ' + member.name);
      placeIds.add(place.id);
      if (member.qid && !mapping) {
        await PlaceProviderMapping.create({ provider: 'wikidata', externalId: member.qid, placeId: place.id });
      }
      const existing = await CollectionMember.where({ collectionId: collection.id, position }).select('placeId').first();
      if (existing && existing.placeId !== place.id) throw new Error('Conflicting Universal member position: ' + position);
      if (!existing) await CollectionMember.create({ collectionId: collection.id, placeId: place.id, position });
    }
    const current = await CollectionMember.where({ collectionId: collection.id }).select('placeId').all();
    if (current.length !== members.length) throw new Error('Unexpected curated collection membership.');
  });
}
