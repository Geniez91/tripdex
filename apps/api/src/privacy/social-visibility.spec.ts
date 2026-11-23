import { anonymousTripScope, canReadSocialTrip } from './social-visibility.js';
import type { TProfileVisibility } from './social-visibility.types.js';

it('keeps owner access, profile ceiling and UTC future privacy fail-closed', () => {
  const today = '2026-11-20';
  const profiles: TProfileVisibility[] = ['PRIVATE', 'FRIENDS', 'PUBLIC'];
  for (const profileVisibility of profiles) {
    for (const tripVisibility of ['private', 'friends', 'public'] as const) {
      for (const day of ['19', '20', '21']) {
        const subject = { ownerId: 'owner', profileVisibility, tripVisibility, startDate: '2026-11-' + day + 'T00:00:00.000Z' };
        expect(canReadSocialTrip(subject, 'owner', today)).toBe(true);
        const allowed = profileVisibility === 'PUBLIC' && tripVisibility === 'public' && day !== '21';
        expect(canReadSocialTrip(subject, null, today)).toBe(allowed);
        expect(canReadSocialTrip(subject, 'other', today)).toBe(allowed);
        expect(canReadSocialTrip(subject, 'other', today, 'ACCEPTED')).toBe(profileVisibility !== 'PRIVATE' && tripVisibility !== 'private' && day !== '21');
        expect(canReadSocialTrip(subject, 'other', today, 'BLOCKED')).toBe(false);
      }
    }
  }
  expect(anonymousTripScope(today).before).toBe('2026-11-21T00:00:00.000Z');
});
