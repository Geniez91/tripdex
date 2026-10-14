import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  Logger,
  NotFoundException,
  ServiceUnavailableException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { LOGGER_CONTEXT } from '../logger.constants.js';
import type {
  IPlaceCandidateResponseDto,
  IPlaceDiscoveryResponseDto,
  TPlaceDiscoveryGroupsResponseDto,
} from './dto/place-candidate-response.dto.js';
import { GeoapifyProviderError } from './geoapify-provider-error.js';
import { GeoapifyPlaceDetailsError } from './geoapify-place-details.error.js';
import { GeoapifyPlacesService } from './geoapify-places.service.js';
import { PlaceMaterializationConflictError } from './place-materialization-conflict.error.js';
import { PlaceIdentityConflictError } from './place-identity-conflict.error.js';
import {
  GEOAPIFY_CATEGORIES_BY_DISCOVERY_GROUP,
  PLACE_DISCOVERY_GROUPS,
} from './place-discovery.categories.js';
import { PlaceCandidateMapper } from './place-candidate.mapper.js';
import { WikimediaPhotoResolver } from './wikimedia-photo.resolver.js';
import type {
  IPlaceDiscoveryQueryDto,
  IPlaceSearchQueryDto,
} from './dto/place-discovery-query.dto.js';
import type {
  IPlaceMaterializationDto,
  IPlaceMaterializationResponseDto,
} from './dto/place-materialization.dto.js';
import {
  PLACE_DISCOVERY_REPOSITORY,
  type IPlaceDiscoveryRepositoryPort,
} from './types/place-discovery-repository.port.js';
import {
  PLACE_MATERIALIZATION_REPOSITORY,
  type IPlaceMaterializationRepositoryPort,
} from './types/place-materialization-repository.port.js';
import type {
  EPlaceDiscoveryGroup,
  IPlaceCandidate,
  IPlaceCityDiscoveryScope,
  IPlaceDiscoveryCandidate,
  IPlaceDiscoveryScope,
} from './types/place-discovery.js';

@Injectable()
export class PlacesService {
  private readonly logger = new Logger(LOGGER_CONTEXT.PLACES_SERVICE);

  constructor(
    @Inject(PLACE_DISCOVERY_REPOSITORY)
    private readonly geography: IPlaceDiscoveryRepositoryPort,
    private readonly geoapify: GeoapifyPlacesService,
    @Inject(PLACE_MATERIALIZATION_REPOSITORY)
    private readonly materialization: IPlaceMaterializationRepositoryPort,
    private readonly wikimedia: WikimediaPhotoResolver,
  ) {}

  async materialize(input: IPlaceMaterializationDto): Promise<IPlaceMaterializationResponseDto> {
    const expectedCountry = await this.materialization.findCountry(input.expectedCountryId);
    if (!expectedCountry) throw new NotFoundException('Country not found.');
    const existing = await this.materialization.findProviderMapping(input.provider, input.externalId);
    if (existing) return this.materializedResponse(existing, expectedCountry.id);
    const details = await this.resolveGeoapifyDetails(input.externalId);
    const providerCountry = await this.materialization.findCountryByIso2(details.countryIso2);
    if (!providerCountry) throw new UnprocessableEntityException('Place country is not supported.');
    if (providerCountry.id !== expectedCountry.id) {
      throw new UnprocessableEntityException('Place country does not match the selected country.');
    }
    try {
      const created = await this.materialization.createWithMapping({
        provider: input.provider,
        externalId: input.externalId,
        countryId: providerCountry.id,
        name: details.name,
        latitude: details.latitude,
        longitude: details.longitude,
        wikidataQid: details.wikidataQid,
      });
      return this.materializedResponse(created, expectedCountry.id);
    } catch (error) {
      if (error instanceof PlaceIdentityConflictError) {
        throw new ConflictException('Place identity is already mapped to another Place.');
      }
      if (!(error instanceof PlaceMaterializationConflictError)) throw error;
      const winner = await this.materialization.findProviderMapping(input.provider, input.externalId);
      if (!winner) throw error;
      return this.materializedResponse(winner, expectedCountry.id);
    }
  }

  async discover(input: IPlaceDiscoveryQueryDto): Promise<IPlaceDiscoveryResponseDto> {
    const scope = await this.resolveDiscoveryScope(input);
    const results = await Promise.allSettled(
      PLACE_DISCOVERY_GROUPS.map((group) => this.geoapify.search({
        categories: GEOAPIFY_CATEGORIES_BY_DISCOVERY_GROUP[group],
        scope,
      })),
    );
    const groups: TPlaceDiscoveryGroupsResponseDto = {};
    const candidatesByGroup: Partial<Record<EPlaceDiscoveryGroup, IPlaceDiscoveryCandidate[]>> = {};
    const unavailableGroups: EPlaceDiscoveryGroup[] = [];

    for (const [index, result] of results.entries()) {
      const group = PLACE_DISCOVERY_GROUPS[index];
      if (result.status === 'fulfilled') {
        candidatesByGroup[group] = this.deduplicateDiscovery(
          this.normalizeDiscovery(result.value.features, scope, group),
        );
        continue;
      }
      if (!(result.reason instanceof GeoapifyProviderError)) throw result.reason;
      this.logProviderFailure('discover', group, result.reason);
      unavailableGroups.push(group);
    }

    if (unavailableGroups.length === PLACE_DISCOVERY_GROUPS.length) {
      throw this.serviceUnavailable('temporarily unavailable');
    }
    const images = await this.resolveDiscoveryImages(Object.values(candidatesByGroup).flatMap((candidates) => candidates ?? []));
    for (const group of PLACE_DISCOVERY_GROUPS) {
      const candidates = candidatesByGroup[group];
      if (candidates) {
        for (const candidate of candidates) {
          const enrichment = candidate.wikidataQid ? images.get(candidate.wikidataQid) : undefined;
          if (enrichment?.image) candidate.image = enrichment.image;
          if (enrichment?.description) candidate.description = enrichment.description;
        }
        groups[group] = candidates.map(PlaceCandidateMapper.toDiscoveryResponse);
      }
    }
    return { groups, unavailableGroups };
  }

  async search(input: IPlaceSearchQueryDto): Promise<IPlaceCandidateResponseDto[]> {
    const scope = await this.resolveSearchScope(input);
    let response;
    try {
      response = await this.geoapify.geocode({ query: input.q, scope });
    } catch (error) {
      if (!(error instanceof GeoapifyProviderError)) throw error;
      this.logProviderFailure('search', null, error);
      throw this.serviceUnavailable(error.failureClass === 'configuration' ? 'not configured' : 'temporarily unavailable');
    }
    return this.deduplicate(this.normalize(response.features, scope, PLACE_DISCOVERY_GROUPS))
      .map(PlaceCandidateMapper.toResponse);
  }

  private async resolveDiscoveryScope(input: IPlaceDiscoveryQueryDto): Promise<IPlaceCityDiscoveryScope> {
    const country = await this.geography.findCountryScope(input.countryId);
    if (!country) throw new NotFoundException('Country not found.');
    const city = await this.geography.findCityScope(input.cityId);
    if (!city) throw new NotFoundException('City not found.');
    if (city.countryId !== country.countryId) {
      throw new BadRequestException('City must belong to the selected country.');
    }
    return city;
  }

  private async resolveSearchScope(input: IPlaceSearchQueryDto): Promise<IPlaceDiscoveryScope> {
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
    retainWikidataQid = false,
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
      const wikidataQid = this.extractWikidataQid(properties);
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
        ...(retainWikidataQid && wikidataQid ? { wikidataQid } : {}),
      }];
    });
  }

  private extractWikidataQid(properties: Record<string, unknown> | null): string | null {
    const wikiAndMedia = this.asRecord(properties?.wiki_and_media);
    const datasource = this.asRecord(properties?.datasource);
    const datasourceRaw = this.asRecord(datasource?.raw);
    const values = [wikiAndMedia?.wikidata, datasourceRaw?.wikidata];
    for (const value of values) {
      if (typeof value === 'string' && /^Q\d+$/i.test(value.trim())) return value.trim().toUpperCase();
    }
    return null;
  }

  private async resolveDiscoveryImages(candidates: IPlaceDiscoveryCandidate[]) {
    const qids = [...new Set(candidates.flatMap((candidate) => candidate.wikidataQid ? [candidate.wikidataQid] : []))];
    try {
      return await this.wikimedia.resolveEnrichment(qids);
    } catch {
      return new Map();
    }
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

  private normalizeDiscovery(
    features: unknown[],
    scope: IPlaceCityDiscoveryScope,
    group: EPlaceDiscoveryGroup,
  ): IPlaceDiscoveryCandidate[] {
    return this.normalize(features, scope, [group], true).map(({ cityId: _cityId, ...candidate }) => ({
      ...candidate,
      requestedCityId: scope.cityId,
    }));
  }

  private deduplicateDiscovery(candidates: IPlaceDiscoveryCandidate[]): IPlaceDiscoveryCandidate[] {
    const candidatesByIdentity = new Map<string, IPlaceDiscoveryCandidate>();
    for (const candidate of candidates) {
      const identity = `${candidate.provider}:${candidate.externalId}`;
      if (!candidatesByIdentity.has(identity)) candidatesByIdentity.set(identity, candidate);
    }
    return [...candidatesByIdentity.values()];
  }

  private logProviderFailure(
    operation: 'discover' | 'search' | 'materialize',
    group: EPlaceDiscoveryGroup | null,
    error: GeoapifyProviderError,
  ): void {
    const groupContext = group ? ` group=${group}` : '';
    const statusContext = error.providerStatus === null ? '' : ` providerStatus=${error.providerStatus}`;
    this.logger.error(
      `Place provider request failed: operation=${operation}${groupContext} failureClass=${error.failureClass}${statusContext}`,
    );
  }

  private serviceUnavailable(reason: 'not configured' | 'temporarily unavailable'): ServiceUnavailableException {
    return new ServiceUnavailableException(`Place discovery is ${reason}.`);
  }

  private materializationUnavailable(
    reason: 'not configured' | 'temporarily unavailable',
  ): ServiceUnavailableException {
    return new ServiceUnavailableException(`Place materialization is ${reason}.`);
  }

  private async resolveGeoapifyDetails(externalId: string) {
    try {
      return await this.geoapify.details(externalId);
    } catch (error) {
      if (error instanceof GeoapifyPlaceDetailsError) {
        if (error.code === 'missing-details') throw new NotFoundException('Place not found.');
        throw new UnprocessableEntityException('Place provider data is invalid.');
      }
      if (!(error instanceof GeoapifyProviderError)) throw error;
      this.logProviderFailure('materialize', null, error);
      if (error.failureClass === 'provider-http' && (error.providerStatus === 400 || error.providerStatus === 404)) {
        throw new NotFoundException('Place not found.');
      }
      throw this.materializationUnavailable(
        error.failureClass === 'configuration' ? 'not configured' : 'temporarily unavailable',
      );
    }
  }

  private materializedResponse(
    mapping: { placeId: string; countryId: string },
    expectedCountryId: string,
  ): IPlaceMaterializationResponseDto {
    if (mapping.countryId !== expectedCountryId) {
      throw new UnprocessableEntityException('Place country does not match the selected country.');
    }
    return { placeId: mapping.placeId };
  }

  private asRecord(value: unknown): Record<string, unknown> | null {
    return value && typeof value === 'object' && !Array.isArray(value)
      ? value as Record<string, unknown>
      : null;
  }
}
