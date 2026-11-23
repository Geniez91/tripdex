import { hasTripStarted, nextUtcDayStart } from '../trips/travel-date.js';
import type { ISocialTripSubject } from './social-visibility.types.js';

/** Anonymous projections never use authenticated relationship permissions. */
export function anonymousTripScope(today: string) {
  return { profileVisibility: 'PUBLIC', tripVisibility: 'public', before: nextUtcDayStart(today) } as const;
}

export function canReadSocialTrip(subject: ISocialTripSubject, viewerId: string | null, today: string, relationship: 'NONE' | 'ACCEPTED' | 'BLOCKED' = 'NONE'): boolean {
  if (viewerId === subject.ownerId) return true;
  if (relationship === 'BLOCKED' || !hasTripStarted(subject.startDate, today)) return false;
  if (subject.profileVisibility === 'PRIVATE' || subject.tripVisibility === 'private') return false;
  if (subject.profileVisibility === 'PUBLIC' && subject.tripVisibility === 'public') return true;
  return viewerId !== null && relationship === 'ACCEPTED';
}
