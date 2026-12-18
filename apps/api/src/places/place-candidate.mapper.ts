import type {
  IPlaceCandidateResponseDto,
  IPlaceDiscoveryCandidateResponseDto,
} from './dto/place-candidate-response.dto.js';
import type { IPlaceCandidate, IPlaceDiscoveryCandidate } from './types/place-discovery.js';

export class PlaceCandidateMapper {
  static toResponse(candidate: IPlaceCandidate): IPlaceCandidateResponseDto {
    const { cityId, ...response } = candidate;
    return { ...response, requestedCityId: cityId };
  }

  static toDiscoveryResponse(
    candidate: IPlaceDiscoveryCandidate,
  ): IPlaceDiscoveryCandidateResponseDto {
    const { wikidataQid: _wikidataQid, ...response } = candidate;
    return response;
  }
}
