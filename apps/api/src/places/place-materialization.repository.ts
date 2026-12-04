import { Injectable } from '@nestjs/common';
import { DatabaseService } from '../prisma/database.service.js';
import { PlaceMaterializationConflictError } from './place-materialization-conflict.error.js';
import { PlaceIdentityConflictError } from './place-identity-conflict.error.js';
import type {
  ICanonicalCountry,
  IPlaceMaterializationCreateInput,
  IProviderPlaceMapping,
} from './types/place-materialization.js';
import type { IPlaceMaterializationRepositoryPort } from './types/place-materialization-repository.port.js';

function uniqueConstraint(error: unknown): string | undefined {
  const visited = new Set<unknown>();
  let current = error;
  while (current !== null && typeof current === 'object' && !visited.has(current)) {
    visited.add(current);
    if (
      'sqlState' in current && current.sqlState === '23505' &&
      'constraint' in current && typeof current.constraint === 'string'
    ) return current.constraint;
    current = 'cause' in current ? current.cause : undefined;
  }
  return undefined;
}

@Injectable()
export class PlaceMaterializationRepository implements IPlaceMaterializationRepositoryPort {
  constructor(private readonly database: DatabaseService) {}

  async findCountry(countryId: string): Promise<ICanonicalCountry | null> {
    return this.database.client.orm.public.Country.where({ id: countryId })
      .select('id', 'iso2')
      .first();
  }

  async findCountryByIso2(iso2: string): Promise<ICanonicalCountry | null> {
    return this.database.client.orm.public.Country.where({ iso2 })
      .select('id', 'iso2')
      .first();
  }

  async findProviderMapping(provider: string, externalId: string): Promise<IProviderPlaceMapping | null> {
    const mapping = await this.database.client.orm.public.PlaceProviderMapping.where({ provider, externalId })
      .select('placeId')
      .first();
    if (!mapping) return null;
    const place = await this.database.client.orm.public.Place.where({ id: mapping.placeId })
      .select('id', 'countryId')
      .first();
    return place ? { placeId: place.id, countryId: place.countryId } : null;
  }

  async createWithMapping(input: IPlaceMaterializationCreateInput): Promise<IProviderPlaceMapping> {
    try {
      return await this.database.client.transaction(async (tx) => {
        const existing = await tx.orm.public.PlaceProviderMapping.where({
          provider: input.provider,
          externalId: input.externalId,
        }).select('placeId').first();
        if (existing) {
          const place = await tx.orm.public.Place.where({ id: existing.placeId })
            .select('countryId')
            .first();
          if (!place) throw new Error('Place provider mapping refers to a missing Place.');
          return { placeId: existing.placeId, countryId: place.countryId };
        }
        const place = await tx.orm.public.Place.create({
          countryId: input.countryId,
          cityId: null,
          name: input.name,
          latitude: input.latitude,
          longitude: input.longitude,
        });
        await tx.orm.public.PlaceProviderMapping.create({
          provider: input.provider,
          externalId: input.externalId,
          placeId: place.id,
        });
        if (input.wikidataQid) {
          const existingWikidata = await tx.orm.public.PlaceProviderMapping.where({
            provider: 'wikidata', externalId: input.wikidataQid,
          }).select('placeId').first();
          if (existingWikidata && existingWikidata.placeId !== place.id) {
            throw new PlaceIdentityConflictError();
          }
          if (!existingWikidata) {
            await tx.orm.public.PlaceProviderMapping.create({
              provider: 'wikidata', externalId: input.wikidataQid, placeId: place.id,
            });
          }
        }
        return { placeId: place.id, countryId: place.countryId };
      });
    } catch (error) {
      if (uniqueConstraint(error) === 'placeProviderMapping_pkey') {
        // The rejected transaction has rolled back. Resolve the committed
        // winner using fresh reads, giving the submitted provider identity priority.
        if (input.wikidataQid) {
          const submitted = await this.findProviderMapping(input.provider, input.externalId);
          if (!submitted && await this.findProviderMapping('wikidata', input.wikidataQid)) {
            throw new PlaceIdentityConflictError();
          }
        }
        throw new PlaceMaterializationConflictError();
      }
      throw error;
    }
  }
}
