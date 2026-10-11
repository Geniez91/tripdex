import type {
  IPlaceCandidateResponseDto,
  IPlaceDiscoveryCandidateResponseDto,
} from './dto/place-candidate-response.dto.js';
import type { IPlaceCandidate, IPlaceDiscoveryCandidate } from './types/place-discovery.js';

export class PlaceCandidateMapper {
  static toResponse(candidate: IPlaceCandidate): IPlaceCandidateResponseDto {
    return candidate;
  }

  static toDiscoveryResponse(
    candidate: IPlaceDiscoveryCandidate,
  ): IPlaceDiscoveryCandidateResponseDto {
    return candidate;
  }
}
