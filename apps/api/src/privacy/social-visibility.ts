import { hasTripStarted, nextUtcDayStart } from '../trips/travel-date.js';
import type { ISocialTripSubject } from './social-visibility.types.js';

/** M9.1: FRIENDS is closed to non-owners until mutual relationships exist.
 * Public SQL projections apply all three values from anonymousTripScope BEFORE
 * pagination or signing media. Owner endpoints deliberately bypass this scope.
 * Never reuse /me DTOs (email, internal identity) for social projections.
 */
export function anonymousTripScope(today: string) {
  return { profileVisibility: 'PUBLIC', tripVisibility: 'public', before: nextUtcDayStart(today) } as const;
}

export function canReadSocialTrip(subject: ISocialTripSubject, viewerId: string | null, today: string): boolean {
  if (viewerId === subject.ownerId) return true;
  const scope = anonymousTripScope(today);
  return subject.profileVisibility === scope.profileVisibility &&
    subject.tripVisibility === scope.tripVisibility && hasTripStarted(subject.startDate, today);
}
