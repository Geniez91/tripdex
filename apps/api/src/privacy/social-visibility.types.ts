export type TProfileVisibility = 'PRIVATE' | 'FRIENDS' | 'PUBLIC';

export interface ISocialTripSubject {
  ownerId: string;
  profileVisibility: TProfileVisibility;
  tripVisibility: 'private' | 'friends' | 'public';
  startDate: string;
}
