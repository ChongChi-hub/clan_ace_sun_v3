import type { PermissionKey, Profile } from '../../types/database';

/** Check whether an authenticated staff profile is active and holds the requested permission. */
export function hasPermission(profile: Profile | null | undefined, perm: PermissionKey): boolean {
  if (!profile || profile.status !== 'active') {
    return false;
  }

  if (profile.role === 'leader') {
    return true;
  }

  return Boolean(profile[perm]);
}

/** Check whether the profile is an active Clan Leader. */
export function isLeader(profile: Profile | null | undefined): boolean {
  return Boolean(profile && profile.status === 'active' && profile.role === 'leader');
}

/** Check whether the profile belongs to an active BQT staff member. */
export function isActiveStaff(profile: Profile | null | undefined): boolean {
  return Boolean(profile && profile.status === 'active');
}
