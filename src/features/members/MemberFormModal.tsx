import { useEffect, useState, type FormEvent } from 'react';
import { Button } from '../../components/ui/Button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '../../components/ui/Dialog';
import { Input } from '../../components/ui/Input';
import { Select } from '../../components/ui/Select';
import { cn } from '../../lib/cn';
import { safeExternalUrl } from '../../lib/format';
import type { ClanBranch, ClanRole, Member } from '../../types/database';
import { useAuth } from '../auth/AuthContext';
import { getEffectiveBranchScope } from '../auth/permissions';

export const CLAN_ROLES: readonly ClanRole[] = [
  'Leader',
  'Co-Leader',
  'QTV',
  'Thành viên chính thức',
  'Thành viên',
] as const;

export const MEMBER_STATUS_TAGS = [
  'Nghỉ phép dài hạn',
  'TVM chưa đổi tên',
  'Nhắc đóng phạt',
] as const;

export type MemberStatusTag = (typeof MEMBER_STATUS_TAGS)[number];

export function getStatusTagBadgeVariant(tag: string) {
  if (tag === 'Nghỉ phép dài hạn') return 'cobalt' as const;
  if (tag === 'TVM chưa đổi tên') return 'warning' as const;
  if (tag === 'Nhắc đóng phạt') return 'danger' as const;
  return 'neutral' as const;
}

export function getRoleBadgeVariant(role: ClanRole) {
  if (role === 'Leader') return 'warning' as const;
  if (role === 'Co-Leader' || role === 'QTV') return 'cobalt' as const;
  return 'neutral' as const;
}

export function getLocalIsoDate(date = new Date()): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function parseIsoYearMonth(isoDate: string): { year: number; month: number } {
  const match = /^(\d{4})-(\d{2})/.exec(isoDate.trim());
  if (match) {
    return { year: Number(match[1]), month: Number(match[2]) };
  }
  const now = new Date();
  return { year: now.getFullYear(), month: now.getMonth() + 1 };
}

export interface MemberFormSubmitPayload {
  ingameName: string;
  gameId: string;
  facebookName: string | null;
  facebookUrl: string | null;
  clanRole: ClanRole;
  branch: ClanBranch;
  joinedAt: string;
  recruitedByMemberId: string | null;
  incrementRecruiterTtv: boolean;
  statusTags: string[];
}

export interface MemberFormModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  member: Member | null;
  activeMembers: Member[];
  allMembers?: Member[];
  canManageTtv: boolean;
  onSubmit: (payload: MemberFormSubmitPayload) => Promise<void>;
}

/** Add/Edit member modal with optional recruiter selection and auto +1 TTV prompt. */
export function MemberFormModal({
  open,
  onOpenChange,
  member,
  activeMembers,
  allMembers,
  canManageTtv,
  onSubmit,
}: MemberFormModalProps) {
  const isEditing = Boolean(member);
  const { profile } = useAuth();
  const effectiveScope = getEffectiveBranchScope(profile);
  const defaultBranch: ClanBranch = effectiveScope === 'nhanh_2' ? 'nhanh_2' : 'nhanh_1';

  const [ingameName, setIngameName] = useState('');
  const [gameId, setGameId] = useState('');
  const [facebookName, setFacebookName] = useState('');
  const [facebookUrl, setFacebookUrl] = useState('');
  const [clanRole, setClanRole] = useState<ClanRole>('Thành viên');
  const [branch, setBranch] = useState<ClanBranch>(defaultBranch);
  const [joinedAt, setJoinedAt] = useState(getLocalIsoDate);
  const [recruitedByMemberId, setRecruitedByMemberId] = useState('');
  const [incrementRecruiterTtv, setIncrementRecruiterTtv] = useState(true);
  const [statusTags, setStatusTags] = useState<string[]>([]);

  const [ingameError, setIngameError] = useState<string | undefined>();
  const [gameIdError, setGameIdError] = useState<string | undefined>();
  const [facebookUrlError, setFacebookUrlError] = useState<string | undefined>();
  const [joinedAtError, setJoinedAtError] = useState<string | undefined>();
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!open) {
      return;
    }
    if (member) {
      setIngameName(member.ingame_name);
      setGameId(member.game_id);
      setFacebookName(member.facebook_name ?? '');
      setFacebookUrl(member.facebook_url ?? '');
      setClanRole(member.clan_role);
      setBranch(member.branch ?? defaultBranch);
      setJoinedAt(member.joined_at);
      setRecruitedByMemberId(member.recruited_by_member_id ?? '');
      setIncrementRecruiterTtv(false);
      setStatusTags(member.status_tags ?? []);
    } else {
      setIngameName('');
      setGameId('');
      setFacebookName('');
      setFacebookUrl('');
      setClanRole('Thành viên');
      setBranch(defaultBranch);
      setJoinedAt(getLocalIsoDate());
      setRecruitedByMemberId('');
      setIncrementRecruiterTtv(true);
      setStatusTags([]);
    }
    setIngameError(undefined);
    setGameIdError(undefined);
    setFacebookUrlError(undefined);
    setJoinedAtError(undefined);
    setSubmitError(null);
  }, [open, member, defaultBranch]);

  const recruiterOptions = activeMembers.filter((candidate) => candidate.id !== member?.id);
  const departedRecruiterFallback =
    member?.recruited_by_member_id &&
    !recruiterOptions.some((candidate) => candidate.id === member.recruited_by_member_id)
      ? (allMembers ?? []).find(
          (candidate) =>
            candidate.id === member.recruited_by_member_id && candidate.id !== member.id
        ) ?? null
      : null;
  const { year: joinYear, month: joinMonth } = parseIsoYearMonth(joinedAt);
  const showAutoTtvOption = !isEditing && canManageTtv && recruitedByMemberId.trim() !== '';

  const toggleStatusTag = (tag: string) => {
    setStatusTags((prev) =>
      prev.includes(tag) ? prev.filter((item) => item !== tag) : [...prev, tag]
    );
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setIngameError(undefined);
    setGameIdError(undefined);
    setFacebookUrlError(undefined);
    setJoinedAtError(undefined);
    setSubmitError(null);

    const trimmedIngame = ingameName.trim();
    const trimmedGameId = gameId.trim();
    const trimmedFbName = facebookName.trim();
    const trimmedFbUrl = facebookUrl.trim();
    const trimmedJoinedAt = joinedAt.trim();

    let hasError = false;
    if (!trimmedIngame) {
      setIngameError('Vui lòng nhập tên Ingame.');
      hasError = true;
    }
    if (!trimmedGameId) {
      setGameIdError('Vui lòng nhập ID Game.');
      hasError = true;
    }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(trimmedJoinedAt)) {
      setJoinedAtError('Ngày gia nhập không hợp lệ.');
      hasError = true;
    }

    let normalizedFbUrl: string | null = null;
    if (trimmedFbUrl) {
      const safe = safeExternalUrl(trimmedFbUrl);
      if (!safe) {
        setFacebookUrlError('Link Facebook phải bắt đầu bằng http:// hoặc https://.');
        hasError = true;
      } else {
        normalizedFbUrl = safe;
      }
    }

    if (hasError) {
      return;
    }

    setSubmitting(true);
    try {
      await onSubmit({
        ingameName: trimmedIngame,
        gameId: trimmedGameId,
        facebookName: trimmedFbName || null,
        facebookUrl: normalizedFbUrl,
        clanRole,
        branch,
        joinedAt: trimmedJoinedAt,
        recruitedByMemberId: recruitedByMemberId || null,
        incrementRecruiterTtv: showAutoTtvOption && incrementRecruiterTtv,
        statusTags,
      });
      onOpenChange(false);
    } catch (err) {
      setSubmitError(err instanceof Error ? err.message : 'Không thể lưu thông tin thành viên.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-xl">
        <DialogHeader>
          <DialogTitle>{isEditing ? 'Chỉnh sửa thành viên' : 'Thêm thành viên mới'}</DialogTitle>
          <DialogDescription>
            {isEditing
              ? 'Cập nhật hồ sơ thành viên, chức vụ hoặc người tuyển.'
              : 'Thành viên mới sẽ bắt đầu nghĩa vụ đóng quỹ từ tháng kế tiếp sau tháng gia nhập.'}
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="mt-4 flex flex-col gap-4" noValidate>
          {submitError && (
            <div
              role="alert"
              className="rounded-lg border border-[var(--status-unpaid)]/40 bg-[var(--status-unpaid-bg)] px-3 py-2 text-xs font-medium text-[var(--status-unpaid)]"
            >
              {submitError}
            </div>
          )}

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <Input
              label="Tên Ingame"
              value={ingameName}
              onChange={(e) => setIngameName(e.target.value)}
              placeholder="VD: ACE_SunGod"
              error={ingameError}
              required
            />

            <Input
              label="ID Game"
              value={gameId}
              onChange={(e) => setGameId(e.target.value)}
              placeholder="VD: 512345678"
              className="font-mono-data"
              error={gameIdError}
              required
            />
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <Input
              label="Tên Facebook"
              value={facebookName}
              onChange={(e) => setFacebookName(e.target.value)}
              placeholder="VD: Minh Nguyễn"
            />

            <Input
              label="Link Facebook"
              value={facebookUrl}
              onChange={(e) => setFacebookUrl(e.target.value)}
              placeholder="https://facebook.com/..."
              error={facebookUrlError}
            />
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <Select
              label="Chức vụ"
              value={clanRole}
              onChange={(e) => setClanRole(e.target.value as ClanRole)}
            >
              {CLAN_ROLES.map((role) => (
                <option key={role} value={role}>
                  {role}
                </option>
              ))}
            </Select>

            <Input
              label="Ngày gia nhập"
              type="date"
              value={joinedAt}
              onChange={(e) => setJoinedAt(e.target.value)}
              className="font-mono-data"
              error={joinedAtError}
              hint="Bắt đầu tính quỹ từ tháng kế tiếp."
              required
            />
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <Select
              label="Nhánh"
              value={branch}
              onChange={(e) => setBranch(e.target.value as ClanBranch)}
              disabled={effectiveScope !== 'all'}
            >
              <option value="nhanh_1">Nhánh 1</option>
              <option value="nhanh_2">Nhánh 2</option>
            </Select>

            <Select
              label="Người tuyển"
              value={recruitedByMemberId}
              onChange={(e) => setRecruitedByMemberId(e.target.value)}
            >
              <option value="">-- Không có / Tự gia nhập --</option>
              {departedRecruiterFallback && (
                <option value={departedRecruiterFallback.id}>
                  {departedRecruiterFallback.ingame_name} ({departedRecruiterFallback.game_id}) — Đã rời clan
                </option>
              )}
              {recruiterOptions.map((candidate) => (
                <option key={candidate.id} value={candidate.id}>
                  {candidate.ingame_name} ({candidate.game_id})
                </option>
              ))}
            </Select>
          </div>

          {showAutoTtvOption && (
            <label className="flex items-start gap-2.5 rounded-xl border border-[var(--brand-amber)]/30 bg-[var(--status-warning-bg)] px-3.5 py-3 text-sm cursor-pointer">
              <input
                type="checkbox"
                checked={incrementRecruiterTtv}
                onChange={(e) => setIncrementRecruiterTtv(e.target.checked)}
                className="mt-0.5 h-4 w-4 rounded border-[var(--input-border)] accent-[var(--brand-amber)] cursor-pointer"
              />
              <span className="text-[var(--text-primary)] leading-snug">
                Tự động cộng <strong className="font-mono-data">+1 điểm</strong> Đua Top TTV cho người tuyển trong tháng{' '}
                <span className="font-mono-data font-semibold">
                  T{joinMonth}/{joinYear}
                </span>
              </span>
            </label>
          )}

          <div className="flex flex-col gap-2">
            <span className="text-xs font-medium text-[var(--text-secondary)]">
              Thẻ trạng thái (tuỳ chọn)
            </span>
            <div className="flex flex-wrap gap-2" role="group" aria-label="Thẻ trạng thái">
              {MEMBER_STATUS_TAGS.map((tag) => {
                const selected = statusTags.includes(tag);
                return (
                  <button
                    key={tag}
                    type="button"
                    aria-pressed={selected}
                    onClick={() => toggleStatusTag(tag)}
                    className={cn(
                      'inline-flex items-center rounded-full border px-3 py-1 text-xs font-medium transition-colors cursor-pointer',
                      selected
                        ? tag === 'Nhắc đóng phạt'
                          ? 'border-[var(--status-unpaid)]/50 bg-[var(--status-unpaid-bg)] text-[var(--status-unpaid)]'
                          : tag === 'TVM chưa đổi tên'
                            ? 'border-[var(--status-warning)]/50 bg-[var(--status-warning-bg)] text-[var(--status-warning)]'
                            : 'border-[var(--brand-cobalt)]/50 bg-[var(--brand-cobalt)]/15 text-[var(--brand-cobalt-strong)]'
                        : 'border-[var(--border-subtle)] bg-[var(--bg-elevated)] text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                    )}
                  >
                    {tag}
                  </button>
                );
              })}
            </div>
          </div>

          <DialogFooter>
            <Button
              variant="secondary"
              onClick={() => onOpenChange(false)}
              disabled={submitting}
            >
              Huỷ
            </Button>
            <Button type="submit" loading={submitting}>
              {isEditing ? 'Lưu thay đổi' : 'Lưu thành viên'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
