import type { ClanBranch, PermissionKey, Profile, StaffBranchScope } from '../../types/database';

export const CLAN_BRANCH_LABELS: Record<ClanBranch, string> = {
  nhanh_1: 'Nhánh 1',
  nhanh_2: 'Nhánh 2',
};

export const STAFF_BRANCH_LABELS: Record<StaffBranchScope, string> = {
  all: 'Cả 2 nhánh',
  nhanh_1: 'Nhánh 1',
  nhanh_2: 'Nhánh 2',
};

/** Returns the effective branch scope for a BQT user. Only Leader is always 'all'. */
export function getEffectiveBranchScope(profile: Profile | null | undefined): StaffBranchScope {
  if (!profile || profile.status !== 'active') {
    return 'nhanh_1';
  }
  if (profile.role === 'leader') {
    return 'all';
  }
  return profile.branch ?? 'all';
}

/** Check whether a BQT profile can view/manage a given member branch. */
export function canAccessBranch(
  profile: Profile | null | undefined,
  targetBranch: ClanBranch | null | undefined
): boolean {
  const scope = getEffectiveBranchScope(profile);
  if (scope === 'all') return true;
  return scope === (targetBranch ?? 'nhanh_1');
}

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
