import type { TProfileVisibility } from './social-visibility.types.js';

export function profileAudience(
  visibility: TProfileVisibility,
  owner: boolean,
  friend: boolean,
  blocked: boolean,
) {
  if (owner) return 'owner';
  if (blocked || visibility === 'PRIVATE') return null;
  if (friend) return 'friend';
  return visibility === 'PUBLIC' ? 'public' : null;
}
