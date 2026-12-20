import { milestoneOwnerLock, pruneInvalidMilestones } from '../../dex/collection-milestone.js';
import { Injectable } from '@nestjs/common';
import { DatabaseService } from '../../prisma/database.service.js';
import type { ICountryHistoryRow } from '../types/country-history-record.js';
import { nextUtcDayStart, utcToday } from '../travel-date.js';
import type { ICreateTripDto } from '../dto/create-trip.dto.js';
import type { IVisitedCityRecord } from '../types/visited-city-record.js';
import type {
  ICityRecord,
  ICountryRecord,
  IPlaceRecord,
  IPlaceProviderMappingRecord,
  ITripCountryLink,
  ITripRecord,
} from '../types/trip-records.js';

@Injectable()
export class TripRepository {
  constructor(private readonly database: DatabaseService) {}

  async findCountries(ids: string[]): Promise<ICountryRecord[]> {
    return this.database.client.orm.public.Country.where((country) =>
      country.id.in(ids),
    )
      .select('id', 'iso2', 'iso3', 'name', 'slug', 'continentCode')
      .all();
  }

  async findCities(ids: string[]): Promise<ICityRecord[]> {
    if (!ids.length) return [];
    return this.database.client.orm.public.City.where((city) => city.id.in(ids))
      .select('id', 'countryId', 'name', 'slug', 'latitude', 'longitude')
      .all();
  }

  async findPlaces(ids: string[]): Promise<IPlaceRecord[]> {
    if (!ids.length) return [];
    return this.database.client.orm.public.Place.where((place) =>
      place.id.in(ids),
    )
      .select('id', 'countryId', 'cityId', 'name', 'latitude', 'longitude')
      .all();
  }

  async findPlaceProviderMappings(placeIds: string[], provider: string): Promise<IPlaceProviderMappingRecord[]> {
    if (!placeIds.length) return [];
    return this.database.client.orm.public.PlaceProviderMapping.where((mapping) =>
      mapping.placeId.in(placeIds),
    )
      .where({ provider })
      .select('placeId', 'externalId')
      .all();
  }

  async create(userId: string, input: ICreateTripDto): Promise<ITripRecord> {
    return this.database.client.transaction(async (tx) => {
      const trip = await tx.orm.public.Trip.create({
        userId,
        title: input.title,
        startDate: input.startDate,
        endDate: input.endDate,
        rating: input.rating,
        review: input.review,
        visibility: input.visibility,
        coverStoragePath: null,
      });
      for (const [position, countryId] of input.countryIds.entries()) {
        await tx.orm.public.TripCountry.create({
          tripId: trip.id,
          countryId,
          position,
        });
      }
      for (const cityId of input.cityIds) {
        await tx.orm.public.TripCity.create({ tripId: trip.id, cityId });
      }
      const placeIds = input.placeIds ?? [];
      if (placeIds.length) {
        const placeLinksJson = JSON.stringify(
          placeIds.map((placeId) => ({ tripId: trip.id, placeId })),
        );
        const placeLinksPlan = this.database.client.raw.sql`
          INSERT INTO "tripPlace" ("tripId", "placeId")
          SELECT link."tripId", link."placeId"
          FROM jsonb_to_recordset(${placeLinksJson}::jsonb) AS link(
            "tripId" text,
            "placeId" text
          )
        `.affectedCount().build();
        await tx.execute(placeLinksPlan);
      }
      return {
        id: trip.id,
        title: trip.title,
        startDate: trip.startDate,
        endDate: trip.endDate,
        rating: trip.rating,
        review: trip.review,
        coverStoragePath: trip.coverStoragePath,
        visibility: trip.visibility,
      };
    });
  }

  async listByUser(userId: string): Promise<ITripRecord[]> {
    return this.database.client.orm.public.Trip.where({ userId })
      .select(
        'id',
        'title',
        'startDate',
        'endDate',
        'rating',
        'review',
        'coverStoragePath',
        'visibility',
      )
      .orderBy([(trip) => trip.startDate.desc(), (trip) => trip.id.desc()])
      .all();
  }

  async findOwned(userId: string, tripId: string): Promise<ITripRecord | null> {
    return this.database.client.orm.public.Trip.where({
      id: tripId,
      userId,
    })
      .select(
        'id',
        'title',
        'startDate',
        'endDate',
        'rating',
        'review',
        'coverStoragePath',
        'visibility',
      )
      .first();
  }

  async updateVisibility(
    userId: string,
    tripId: string,
    visibility: ITripRecord['visibility'],
  ): Promise<boolean> {
    const updated = await this.database.client.orm.public.Trip.where({
      id: tripId,
      userId,
    }).update({ visibility });
    return Boolean(updated);
  }

  async findCountryLinks(tripId: string): Promise<ITripCountryLink[]> {
    return this.database.client.orm.public.TripCountry.where({ tripId })
      .select('countryId', 'tripId', 'position')
      .orderBy((link) => link.position.asc())
      .all();
  }

  async findRevisitedCountryIds(
    userId: string,
    startDate: string,
    countryIds: string[],
  ): Promise<string[]> {
    if (!countryIds.length) return [];
    const earlierTrips = await this.database.client.orm.public.Trip.where({
      userId,
    })
      .where((trip) => trip.startDate.lt(startDate))
      .select('id')
      .all();
    if (!earlierTrips.length) return [];
    const links = await this.database.client.orm.public.TripCountry.where(
      (link) => link.countryId.in(countryIds),
    )
      .where((link) => link.tripId.in(earlierTrips.map((trip) => trip.id)))
      .select('countryId')
      .all();
    return [...new Set(links.map((link) => link.countryId))];
  }

  async findCityIds(tripId: string): Promise<string[]> {
    const links = await this.database.client.orm.public.TripCity.where({
      tripId,
    })
      .select('cityId')
      .all();
    return links.map((link) => link.cityId);
  }

  async findPlaceIds(tripId: string): Promise<string[]> {
    const links = await this.database.client.orm.public.TripPlace.where({
      tripId,
    })
      .select('placeId')
      .all();
    return links.map((link) => link.placeId);
  }

  async addCity(
    userId: string,
    tripId: string,
    cityId: string,
  ): Promise<ICityRecord | 'trip-not-found' | 'city-not-found' | 'outside-trip'> {
    return this.database.client.transaction(async (tx) => {
      const trip = await tx.orm.public.Trip.where({ id: tripId, userId })
        .select('id')
        .first();
      if (!trip) return 'trip-not-found';

      const city = await tx.orm.public.City.where({ id: cityId })
        .select('id', 'countryId', 'name', 'slug', 'latitude', 'longitude')
        .first();
      if (!city) return 'city-not-found';

      const country = await tx.orm.public.TripCountry.where({
        tripId,
        countryId: city.countryId,
      })
        .select('countryId')
        .first();
      if (!country) return 'outside-trip';

      const plan = this.database.client.raw.sql`
        INSERT INTO "tripCity" ("tripId", "cityId")
        VALUES (${tripId}, ${cityId})
        ON CONFLICT ("tripId", "cityId") DO NOTHING
      `.affectedCount().build();
      await tx.execute(plan);
      return city;
    });
  }

  async addPlace(tripId: string, placeId: string): Promise<void> {
    const plan = this.database.client.raw.sql`
      INSERT INTO "tripPlace" ("tripId", "placeId")
      VALUES (${tripId}, ${placeId})
      ON CONFLICT ("tripId", "placeId") DO NOTHING
    `.affectedCount().build();
    await this.database.client.transaction(async (tx) => {
      await tx.execute(plan);
    });
  }

  async removePlace(tripId: string, placeId: string, userId: string): Promise<void> {
    const plan = this.database.client.raw.sql`
      DELETE FROM "tripPlace"
      WHERE "tripId" = ${tripId} AND "placeId" = ${placeId}
    `.affectedCount().build();
    await this.database.client.transaction(async (tx) => {
      const db = this.database.client;
      for await (const row of tx.query(milestoneOwnerLock(db, userId))) void row;
      await tx.execute(plan);
      await tx.execute(pruneInvalidMilestones(db, userId, utcToday()));
    });
  }

  async findVisitedCountries(userId: string, today = utcToday()): Promise<ICountryRecord[]> {
    const plan = this.database.client.raw.sql`
      SELECT country.id, country.iso2, country.iso3, country.name, country.slug, country."continentCode"
      FROM public.country country
      WHERE EXISTS (
        SELECT 1
        FROM public."tripCountry" link
        JOIN public.trip trip ON trip.id = link."tripId"
        WHERE link."countryId" = country.id
          AND trip."userId" = ${userId}
          AND trip."startDate" < ${nextUtcDayStart(today)}
      )
      ORDER BY country.name ASC
    `.returnsRow({
      id: 'pg/text@1',
      iso2: 'pg/text@1',
      iso3: 'pg/text@1',
      name: 'pg/text@1',
      slug: 'pg/text@1',
      continentCode: 'pg/text@1',
    }).build();
    const countries: ICountryRecord[] = [];
    for await (const row of this.database.client.runtime().query(plan)) {
      countries.push(row);
    }
    return countries;
  }

  async countryHistory(userId: string, countryId: string, today = utcToday()): Promise<ICountryHistoryRow[]> {
    const plan = this.database.client.raw.sql`
      WITH owner_trips AS (
        SELECT trip.id, trip.title, trip."startDate", trip."endDate", trip.rating, trip."coverStoragePath"
        FROM public.trip trip
        JOIN public."tripCountry" tc ON tc."tripId" = trip.id
        WHERE trip."userId" = ${userId} AND tc."countryId" = ${countryId}
          AND trip."startDate" < ${nextUtcDayStart(today)}
      ), saved_places AS (
        SELECT COUNT(DISTINCT place.id) AS total
        FROM owner_trips trip
        JOIN public."tripPlace" tp ON tp."tripId" = trip.id
        JOIN public.place place ON place.id = tp."placeId"
        WHERE place."countryId" = ${countryId}
      ), recorded_cities AS (
        SELECT tc."tripId", city.id, city.name
        FROM owner_trips trip
        JOIN public."tripCity" tc ON tc."tripId" = trip.id
        JOIN public.city city ON city.id = tc."cityId"
        WHERE city."countryId" = ${countryId}
      )
      SELECT trip.id AS "tripId", trip.title, trip."startDate", trip."endDate",
             trip.rating, trip."coverStoragePath", city.id AS "cityId", city.name AS "cityName",
             saved_places.total AS "savedPlaceCount"
      FROM owner_trips trip
      CROSS JOIN saved_places
      LEFT JOIN recorded_cities city ON city."tripId" = trip.id
      ORDER BY trip."startDate" DESC, trip.id DESC, city.name ASC, city.id ASC
    `.returnsRow({
      tripId: 'pg/text@1',
      title: 'pg/text@1',
      startDate: 'pg/timestamptz-string@1',
      endDate: { codecId: 'pg/timestamptz-string@1', nullable: true },
      rating: { codecId: 'pg/float8@1', nullable: true },
      coverStoragePath: { codecId: 'pg/text@1', nullable: true },
      cityId: { codecId: 'pg/text@1', nullable: true },
      cityName: { codecId: 'pg/text@1', nullable: true },
      savedPlaceCount: 'pg/int8number@1',
    }).build();
    const rows: ICountryHistoryRow[] = [];
    for await (const row of this.database.client.runtime().query(plan)) {
      rows.push(row);
    }
    return rows;
  }

  async findVisitedCities(
    userId: string,
    countryId: string,
    today = utcToday(),
  ): Promise<IVisitedCityRecord[]> {
    const plan = this.database.client.raw.sql`
      SELECT
        city."id" AS "id",
        city."id" AS "cityId",
        city."countryId" AS "countryId",
        city."name" AS "name",
        city."slug" AS "slug",
        city."latitude" AS "latitude",
        city."longitude" AS "longitude",
        city."wikidataId" AS "wikidataId",
        COUNT(DISTINCT trip.id) AS "visitCount"
      FROM public."tripCity" trip_city
      INNER JOIN public.trip trip ON trip.id = trip_city."tripId"
      INNER JOIN public.city city ON city.id = trip_city."cityId"
      WHERE trip."userId" = ${userId}
        AND city."countryId" = ${countryId}
        AND trip."startDate" < ${nextUtcDayStart(today)}
      GROUP BY city."id"
      ORDER BY city."id" ASC
    `
      .returnsRow({
        id: 'pg/text@1',
        cityId: 'pg/text@1',
        countryId: 'pg/text@1',
        name: 'pg/text@1',
        slug: 'pg/text@1',
        latitude: 'pg/float8@1',
        longitude: 'pg/float8@1',
        wikidataId: { codecId: 'pg/text@1', nullable: true },
        visitCount: 'pg/int8number@1',
      })
      .build();
    const cities: IVisitedCityRecord[] = [];
    for await (const city of this.database.client.runtime().query(plan)) {
      cities.push(city);
    }
    return cities;
  }
}
