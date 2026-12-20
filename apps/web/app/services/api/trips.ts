import type { ICountryHistory } from "~/types/interfaces/country-history";
import type { TripdexApi } from "~/types/interfaces/api";
import type {
  CreateTripInput,
  ITripVisibilityResult,
  TripCoverResult,
  TripPlaceAdditionResult,
  TripPlaceRemovalResult,
} from "~/types/interfaces/trips";
import type { City, CreatedTrip, JournalTrip } from "~/types/tripdex";

export function createTrip(
  api: TripdexApi,
  input: CreateTripInput,
): Promise<CreatedTrip> {
  return api.post<CreatedTrip>("/trips", { body: { ...input } });
}

export function getTrip(api: TripdexApi, tripId: string): Promise<JournalTrip> {
  return api.get<JournalTrip>(`/me/trips/${tripId}`);
}

export function updateTripVisibility(
  api: TripdexApi,
  tripId: string,
  visibility: ITripVisibilityResult["visibility"],
): Promise<ITripVisibilityResult> {
  return api.get<ITripVisibilityResult>(`/me/trips/${tripId}/visibility`, {
    method: "PATCH",
    body: { visibility },
  });
}

export function getCountryHistory(
  api: TripdexApi,
  countryId: string,
  signal?: AbortSignal,
): Promise<ICountryHistory> {
  const query = new URLSearchParams({ countryId });
  return api.get<ICountryHistory>("/me/trips/country-history?" + query, { signal });
}

export function getJournalTrips(api: TripdexApi): Promise<JournalTrip[]> {
  return api.get<JournalTrip[]>("/me/trips");
}

export function updateTripCover(
  api: TripdexApi,
  tripId: string,
  body: BodyInit,
): Promise<TripCoverResult> {
  return api.put<TripCoverResult>(`/me/trips/${tripId}/cover`, { body });
}

export function removeTripCover(
  api: TripdexApi,
  tripId: string,
): Promise<TripCoverResult> {
  return api.delete<TripCoverResult>(`/me/trips/${tripId}/cover`);
}

export function removeTripPlace(
  api: TripdexApi,
  tripId: string,
  placeId: string,
): Promise<TripPlaceRemovalResult> {
  return api.delete<TripPlaceRemovalResult>(
    `/me/trips/${tripId}/places/${placeId}`,
  );
}

export function addTripCity(api: TripdexApi, tripId: string, cityId: string): Promise<City> {
  return api.post<City>(`/me/trips/${tripId}/cities`, { body: { cityId } });
}

export function addTripPlace(
  api: TripdexApi,
  tripId: string,
  placeId: string,
): Promise<TripPlaceAdditionResult> {
  return api.post<TripPlaceAdditionResult>(`/me/trips/${tripId}/places`, {
    body: { placeId },
  });
}
