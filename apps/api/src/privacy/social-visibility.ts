import { profileAudience } from './profile-access.js';
import { hasTripStarted, nextUtcDayStart } from '../trips/travel-date.js';
import type { ISocialTripSubject } from './social-visibility.types.js';

/** Anonymous projections never use authenticated relationship permissions. */
export function anonymousTripScope(today: string) {
  return {
    profileVisibility: 'PUBLIC',
    tripVisibility: 'public',
    before: nextUtcDayStart(today),
  } as const;
}

export function canReadSocialTrip(
  subject: ISocialTripSubject,
  viewerId: string | null,
  today: string,
  relationship: 'NONE' | 'ACCEPTED' | 'BLOCKED' = 'NONE',
): boolean {
  const audience = profileAudience(
    subject.profileVisibility,
    viewerId === subject.ownerId,
    viewerId !== null && relationship === 'ACCEPTED',
    relationship === 'BLOCKED',
  );
  if (audience === 'owner') return true;
  if (!audience || !hasTripStarted(subject.startDate, today)) return false;
  return (
    subject.tripVisibility === 'public' ||
    (audience === 'friend' && subject.tripVisibility === 'friends')
  );
}
