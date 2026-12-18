#!/usr/bin/env -S node
import type { Contract as Start } from '../../snapshots/a64a4992105bbbe301079b9ed15f6fcba5a879b0ea5a11fb07acde45de2c3054/contract';
import startContract from '../../snapshots/a64a4992105bbbe301079b9ed15f6fcba5a879b0ea5a11fb07acde45de2c3054/contract.json' with { type: 'json' };
import type { Contract as End } from '../../snapshots/e66716fdb0c2095251d6b2fa4138f5d3e4ba0861e6ced00fefc85433dcc7ba6d/contract';
import endContract from '../../snapshots/e66716fdb0c2095251d6b2fa4138f5d3e4ba0861e6ced00fefc85433dcc7ba6d/contract.json' with { type: 'json' };
import { rawSql, Migration, MigrationCLI, col, primaryKey } from '@prisma/orm-postgres/migration';

export default class M extends Migration<Start, End> {
  override readonly startContractJson = startContract;
  override readonly endContractJson = endContract;

  override get operations() {
    return [
      this.createTable({
        schema: 'public',
        table: 'achievementObservation',
        columns: [
          col('code', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('observedAt', 'timestamptz', { codecRef: { codecId: 'pg/timestamptz-string@1' } }),
          col('userId', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
        ],
        constraints: [primaryKey(['userId', 'code'])],
      }),
      this.createTable({
        schema: 'public',
        table: 'collectionMilestone',
        columns: [
          col('collectionId', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('memberIds', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('name', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('observedAt', 'timestamptz', { codecRef: { codecId: 'pg/timestamptz-string@1' } }),
          col('userId', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('version', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
        ],
        constraints: [primaryKey(['userId', 'collectionId', 'version'])],
      }),
      this.createIndex({
        schema: 'public',
        table: 'achievementObservation',
        index: 'achievementObservation_userId_idx_a489d58a',
        columns: ['userId'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'collectionMilestone',
        index: 'collectionMilestone_userId_idx_a489d58a',
        columns: ['userId'],
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'achievementObservation',
        foreignKey: {
          name: 'achievementObservation_userId_fkey',
          columns: ['userId'],
          references: { schema: 'public', table: 'user', columns: ['id'] },
          onDelete: 'cascade',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'collectionMilestone',
        foreignKey: {
          name: 'collectionMilestone_userId_fkey',
          columns: ['userId'],
          references: { schema: 'public', table: 'user', columns: ['id'] },
          onDelete: 'cascade',
        },
      }),
      this.enableRowLevelSecurity({ schema: 'public', table: 'achievementObservation' }),
      this.enableRowLevelSecurity({ schema: 'public', table: 'collectionMilestone' }),
      rawSql({id:'protect_observations',label:'Revoke direct client access',operationClass:'additive',target:{id:'postgres',details:{schema:'public',objectType:'table',name:'achievementObservation'}},precheck:[],postcheck:[],execute:[{description:'Revoke direct client access',params:[],sql:`REVOKE ALL ON public."achievementObservation", public."collectionMilestone" FROM PUBLIC, anon, authenticated`}]}),
      rawSql({id:'baseline_achievements',label:'Capture existing achievements without occurrence dates',operationClass:'additive',target:{id:'postgres',details:{schema:'public',objectType:'table',name:'achievementObservation'}},precheck:[],postcheck:[],execute:[{description:'Capture existing achievements without occurrence dates',params:[],sql:`WITH factual_trips AS (
        SELECT id, "userId", "startDate", "endDate"
        FROM public.trip
        WHERE "startDate" < ((((CURRENT_TIMESTAMP AT TIME ZONE 'UTC')::date + 1)::timestamp) AT TIME ZONE 'UTC')
      ), trip_owners AS (
        SELECT id AS "userId" FROM public."user"
      ), trip_facts AS (
        SELECT "userId", COUNT(*) AS "tripCount"
        FROM factual_trips
        GROUP BY "userId"
      ), country_trips AS (
        SELECT t."userId", tc."countryId", COUNT(*) AS "tripCount", MIN(t."startDate") < MAX(t."startDate") AS revisited
        FROM factual_trips t
        JOIN public."tripCountry" tc ON tc."tripId" = t.id
        GROUP BY t."userId", tc."countryId"
      ), country_facts AS (
        SELECT "userId", COUNT(*) AS "visitedCountryCount",
          SUM("tripCount" - 1) FILTER (WHERE revisited) AS "totalRevisits",
          MAX("tripCount") FILTER (WHERE revisited) AS "maxTripsInSameCountry"
        FROM country_trips GROUP BY "userId"
      ), continent_facts AS (
        SELECT country_trips."userId", COUNT(DISTINCT c."continentCode") AS "exploredContinentCount",
          COUNT(*) FILTER (WHERE c."continentCode" = 'AF') AS af,
          COUNT(*) FILTER (WHERE c."continentCode" = 'AS') AS asia,
          COUNT(*) FILTER (WHERE c."continentCode" = 'EU') AS eu,
          COUNT(*) FILTER (WHERE c."continentCode" = 'NA') AS na,
          COUNT(*) FILTER (WHERE c."continentCode" = 'SA') AS sa,
          COUNT(*) FILTER (WHERE c."continentCode" = 'OC') AS oc,
          COUNT(*) FILTER (WHERE c."continentCode" = 'AN') AS an
        FROM country_trips
        JOIN public.country c ON c.id = country_trips."countryId"
        GROUP BY country_trips."userId"
      ), trip_days AS (
        SELECT "userId", id, ("startDate" AT TIME ZONE 'UTC')::date AS "startDay",
          LEAST((COALESCE("endDate", "startDate") AT TIME ZONE 'UTC')::date, (CURRENT_TIMESTAMP AT TIME ZONE 'UTC')::date) AS "endDay"
        FROM factual_trips
      ), ordered_periods AS (
        SELECT *, MAX("endDay") OVER (
            PARTITION BY "userId" ORDER BY "startDay", "endDay", id
            ROWS BETWEEN UNBOUNDED PRECEDING AND 1 PRECEDING
          ) AS "previousEndDay"
        FROM trip_days
      ), period_groups AS (
        SELECT *, SUM(CASE WHEN "previousEndDay" IS NULL OR "startDay" > "previousEndDay" + 1
          THEN 1 ELSE 0 END) OVER (
            PARTITION BY "userId" ORDER BY "startDay", "endDay", id
            ROWS UNBOUNDED PRECEDING
          ) AS "groupId"
        FROM ordered_periods
      ), merged_periods AS (
        SELECT "userId", "groupId", MIN("startDay") AS "startDay", MAX("endDay") AS "endDay"
        FROM period_groups GROUP BY "userId", "groupId"
      ), travel_days AS (
        SELECT "userId", SUM(("endDay" - "startDay") + 1) AS "totalTravelDays"
        FROM merged_periods GROUP BY "userId"
      ), voters AS (
        SELECT "userId", COUNT(*) AS "voteCount"
        FROM public."photoContestVote" GROUP BY "userId"
      ), winners AS (
        SELECT submission."userId", COUNT(*) AS "winCount"
        FROM public."photoContest" contest
        JOIN public."photoContestSubmission" submission ON submission.id = contest."winnerSubmissionId"
        WHERE contest.status = 'CLOSED'
        GROUP BY submission."userId"
      ), facts AS (
        SELECT trip_owners."userId", COALESCE(trip_facts."tripCount", 0) AS "tripCount",
          COALESCE(country_facts."visitedCountryCount", 0) AS "visitedCountryCount",
          COALESCE(country_facts."totalRevisits", 0) AS "totalRevisits",
          COALESCE(country_facts."maxTripsInSameCountry", 0) AS "maxTripsInSameCountry",
          COALESCE(continent_facts."exploredContinentCount", 0) AS "exploredContinentCount",
          COALESCE(continent_facts.af, 0) AS af, COALESCE(continent_facts.asia, 0) AS asia,
          COALESCE(continent_facts.eu, 0) AS eu, COALESCE(continent_facts.na, 0) AS na,
          COALESCE(continent_facts.sa, 0) AS sa, COALESCE(continent_facts.oc, 0) AS oc,
          COALESCE(continent_facts.an, 0) AS an,
          COALESCE(travel_days."totalTravelDays", 0) AS "totalTravelDays",
          COALESCE(voters."voteCount", 0) AS "voteCount", COALESCE(winners."winCount", 0) AS "winCount"
        FROM trip_owners
        LEFT JOIN trip_facts ON trip_facts."userId" = trip_owners."userId"
        LEFT JOIN country_facts ON country_facts."userId" = trip_owners."userId"
        LEFT JOIN continent_facts ON continent_facts."userId" = trip_owners."userId"
        LEFT JOIN travel_days ON travel_days."userId" = trip_owners."userId"
        LEFT JOIN voters ON voters."userId" = trip_owners."userId"
        LEFT JOIN winners ON winners."userId" = trip_owners."userId"
      )
INSERT INTO public."achievementObservation" ("userId",code)
SELECT "userId", code FROM facts CROSS JOIN LATERAL (VALUES
('PREMIER_VOYAGE', "tripCount" >= 1),
('PREMIER_PAS', "visitedCountryCount" >= 1),
('GLOBE_TROTTER', "visitedCountryCount" >= 10),
('GRAND_EXPLORATEUR', "visitedCountryCount" >= 25),
('PREMIERS_PAS_EUROPE', eu >= 1),
('PREMIERS_PAS_AFRIQUE', af >= 1),
('PREMIERS_PAS_ASIE', asia >= 1),
('PREMIERS_PAS_AMERIQUE_NORD', na >= 1),
('PREMIERS_PAS_AMERIQUE_SUD', sa >= 1),
('PREMIERS_PAS_OCEANIE', oc >= 1),
('PREMIERS_PAS_ANTARCTIQUE', an >= 1),
('NOUVEAU_CONTINENT', "exploredContinentCount" >= 2),
('TROIS_HORIZONS', "exploredContinentCount" >= 3),
('DEJA_VU', "totalRevisits" >= 1),
('CANT_STAY_AWAY', "maxTripsInSameCountry" >= 3),
('TRENTE_JOURS_AILLEURS', "totalTravelDays" >= 30),
('CENT_JOURS_SUR_LA_ROUTE', "totalTravelDays" >= 100),
('LA_VOIX_DU_VOYAGEUR', "voteCount" >= 1),
('PHOTOGRAPHE_TRIPDEX', "winCount" >= 1)) achieved(code, unlocked) WHERE unlocked`}]}),
      rawSql({id:'baseline_collections',label:'Capture already completed collection versions without occurrence dates',operationClass:'additive',target:{id:'postgres',details:{schema:'public',objectType:'table',name:'achievementObservation'}},precheck:[],postcheck:[],execute:[{description:'Capture already completed collection versions without occurrence dates',params:[],sql:`WITH versions AS (SELECT c.id,c.name,array_agg(m."placeId" ORDER BY m."placeId") AS ids FROM public.collection c JOIN public."collectionMember" m ON m."collectionId"=c.id GROUP BY c.id,c.name),
visits AS (SELECT t."userId",array_agg(DISTINCT p."placeId") AS ids FROM public.trip t JOIN public."tripPlace" p ON p."tripId"=t.id WHERE t."startDate" < ((((CURRENT_TIMESTAMP AT TIME ZONE 'UTC')::date+1)::timestamp) AT TIME ZONE 'UTC') GROUP BY t."userId")
INSERT INTO public."collectionMilestone" ("userId","collectionId",version,"memberIds",name)
SELECT visits."userId",v.id,encode(sha256(convert_to(array_to_json(v.ids)::text,'UTF8')),'hex'),array_to_json(v.ids)::text,v.name FROM versions v JOIN visits ON visits.ids @> v.ids`}]}),
    ];
  }
}

MigrationCLI.run(import.meta.url, M);
