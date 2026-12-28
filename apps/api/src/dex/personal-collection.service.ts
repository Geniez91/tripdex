import { Injectable, NotFoundException } from '@nestjs/common';
import { utcToday } from '../trips/travel-date.js';
import { PersonalCollectionRepository } from './personal-collection.repository.js';

@Injectable()
export class PersonalCollectionService {
  constructor(private readonly collections: PersonalCollectionRepository) {}

  list(owner: string, offset: number) {
    return this.collections.list(owner, utcToday(), offset);
  }

  async detail(owner: string, id: string) {
    const collection = await this.collections.detail(owner, utcToday(), id);
    if (!collection) throw new NotFoundException('Collection not found.');
    return collection;
  }

  async search(query: string) {
    return { places: await this.collections.search(query) };
  }

  create(owner: string, name: string) {
    return this.collections.create(owner, name);
  }

  async rename(owner: string, id: string, name: string) {
    const collection = await this.collections.rename(owner, id, name, utcToday());
    if (!collection) throw new NotFoundException('Collection not found.');
    return collection;
  }

  async delete(owner: string, id: string) {
    if (!(await this.collections.delete(owner, id))) throw new NotFoundException('Collection not found.');
  }

  async updateMember(owner: string, id: string, placeId: string, present: boolean) {
    const result = await this.collections.updateMember(owner, id, placeId, present);
    if (result === 'missing-collection') throw new NotFoundException('Collection not found.');
    if (result === 'missing-place') throw new NotFoundException('Place not found in the catalogue.');
  }
}
