import type { IPlaceCandidateResponseDto } from './dto/place-candidate-response.dto.js';
import type { IPlaceCandidate } from './types/place-discovery.js';

export class PlaceCandidateMapper {
  static toResponse(candidate: IPlaceCandidate): IPlaceCandidateResponseDto {
    return candidate;
  }
}
