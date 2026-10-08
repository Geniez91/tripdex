import {
  BadRequestException,
  Inject,
  Injectable,
  Logger,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { LOGGER_CONTEXT } from '../logger.constants.js';
import type { IPlaceCandidateResponseDto } from './dto/place-candidate-response.dto.js';
import { GeoapifyPlacesService } from './geoapify-places.service.js';
import {
  GEOAPIFY_CATEGORIES_BY_DISCOVERY_GROUP,
  PLACE_DISCOVERY_GROUPS,
} from './place-discovery.categories.js';
import { PlaceCandidateMapper } from './place-candidate.mapper.js';
import type {
  IPlaceDiscoveryQueryDto,
  IPlaceSearchQueryDto,
} from './dto/place-discovery-query.dto.js';
import {
  PLACE_DISCOVERY_REPOSITORY,
  type IPlaceDiscoveryRepositoryPort,
} from './types/place-discovery-repository.port.js';
import type {
  EPlaceDiscoveryGroup,
  IPlaceCandidate,
  IPlaceDiscoveryScope,
} from './types/place-discovery.js';

@Injectable()
export class PlacesService {
  private readonly logger = new Logger(LOGGER_CONTEXT.PLACES_SERVICE);

  constructor(
    @Inject(PLACE_DISCOVERY_REPOSITORY)
    private readonly geography: IPlaceDiscoveryRepositoryPort,
    private readonly geoapify: GeoapifyPlacesService,
  ) {}

  async discover(input: IPlaceDiscoveryQueryDto): Promise<IPlaceCandidateResponseDto[]> {
    const scope = await this.resolveScope(input);
    const responses = await this.withProviderFailureHandling(() => Promise.all(
      PLACE_DISCOVERY_GROUPS.map(async (group) => ({
        group,
        response: await this.geoapify.search({
          categories: GEOAPIFY_CATEGORIES_BY_DISCOVERY_GROUP[group],
          scope,
        }),
      })),
    ));
    const candidates = responses.flatMap(({ group, response }) =>
      this.normalize(response.features, scope, [group]),
    );
    return this.deduplicate(candidates).map(PlaceCandidateMapper.toResponse);
  }

  async search(input: IPlaceSearchQueryDto): Promise<IPlaceCandidateResponseDto[]> {
    const scope = await this.resolveScope(input);
    const response = await this.withProviderFailureHandling(() => this.geoapify.search({
      categories: PLACE_DISCOVERY_GROUPS.flatMap(
        (group) => GEOAPIFY_CATEGORIES_BY_DISCOVERY_GROUP[group],
      ),
      scope,
      query: input.q,
    }));
    return this.deduplicate(this.normalize(response.features, scope, PLACE_DISCOVERY_GROUPS))
      .map(PlaceCandidateMapper.toResponse);
  }

  private async resolveScope(input: IPlaceDiscoveryQueryDto): Promise<IPlaceDiscoveryScope> {
    const country = await this.geography.findCountryScope(input.countryId);
    if (!country) throw new NotFoundException('Country not found.');
    if (!input.cityId) return country;
    const city = await this.geography.findCityScope(input.cityId);
    if (!city) throw new NotFoundException('City not found.');
    if (city.countryId !== country.countryId) {
      throw new BadRequestException('City must belong to the selected country.');
    }
    return city;
  }

  private normalize(
    features: unknown[],
    scope: IPlaceDiscoveryScope,
    groups: EPlaceDiscoveryGroup[],
  ): IPlaceCandidate[] {
    return features.flatMap((feature) => {
      const featureRecord = this.asRecord(feature);
      const properties = this.asRecord(featureRecord?.properties);
      const geometry = this.asRecord(featureRecord?.geometry);
      const externalId = properties?.place_id;
      const name = properties?.name;
      const countryCode = properties?.country_code;
      const coordinates = geometry?.coordinates;
      const longitude = Array.isArray(coordinates) ? coordinates[0] : undefined;
      const latitude = Array.isArray(coordinates) ? coordinates[1] : undefined;
      const normalizedExternalId = typeof externalId === 'string' ? externalId.trim() : '';
      if (
        !normalizedExternalId ||
        typeof name !== 'string' || !name.trim() ||
        typeof countryCode !== 'string' || countryCode.toLowerCase() !== scope.countryIso2.toLowerCase() ||
        typeof latitude !== 'number' || !Number.isFinite(latitude) || latitude < -90 || latitude > 90 ||
        typeof longitude !== 'number' || !Number.isFinite(longitude) || longitude < -180 || longitude > 180
      ) return [];
      const formatted = properties?.formatted;
      return [{
        provider: 'geoapify' as const,
        externalId: normalizedExternalId,
        name: name.trim(),
        latitude,
        longitude,
        countryId: scope.countryId,
        cityId: scope.cityId,
        groups,
        address: typeof formatted === 'string' && formatted.trim() ? formatted.trim() : null,
      }];
    });
  }

  private deduplicate(candidates: IPlaceCandidate[]): IPlaceCandidate[] {
    const candidatesByIdentity = new Map<string, IPlaceCandidate>();
    for (const candidate of candidates) {
      const identity = `${candidate.provider}:${candidate.externalId}`;
      const existing = candidatesByIdentity.get(identity);
      if (existing) {
        existing.groups = [...new Set([...existing.groups, ...candidate.groups])];
      } else {
        candidatesByIdentity.set(identity, candidate);
      }
    }
    return [...candidatesByIdentity.values()];
  }

  private async withProviderFailureHandling<T>(operation: () => Promise<T>): Promise<T> {
    try {
      return await operation();
    } catch (error) {
      if (error instanceof ServiceUnavailableException) {
        this.logger.error('Place discovery provider request failed.');
      }
      throw error;
    }
  }

  private asRecord(value: unknown): Record<string, unknown> | null {
    return value && typeof value === 'object' && !Array.isArray(value)
      ? value as Record<string, unknown>
      : null;
  }
}
