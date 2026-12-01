import { Award, Crown, Medal, Trophy } from 'lucide-react';
import { Badge } from '../../components/ui/Badge';
import { Card, CardContent } from '../../components/ui/Card';
import { cn } from '../../lib/cn';
import type { Member } from '../../types/database';

export interface TtvPodiumEntry {
  member: Member;
  score: number;
}

export interface TtvPodiumProps {
  entries: TtvPodiumEntry[];
  periodLabel: string;
}

const RANK_CONFIG = [
  {
    rank: 1,
    label: 'Top 1',
    Icon: Crown,
    cardClass:
      'border-[var(--brand-amber)]/50 bg-gradient-to-b from-[var(--brand-amber)]/15 to-[var(--bg-surface)] md:order-2 md:-translate-y-2',
    badgeVariant: 'warning' as const,
    iconColor: 'text-[var(--brand-amber)]',
    scoreColor: 'text-[var(--brand-amber)]',
  },
  {
    rank: 2,
    label: 'Top 2',
    Icon: Medal,
    cardClass:
      'border-[var(--brand-cobalt)]/45 bg-gradient-to-b from-[var(--brand-cobalt)]/12 to-[var(--bg-surface)] md:order-1',
    badgeVariant: 'cobalt' as const,
    iconColor: 'text-[var(--brand-cobalt-strong)]',
    scoreColor: 'text-[var(--brand-cobalt-strong)]',
  },
  {
    rank: 3,
    label: 'Top 3',
    Icon: Award,
    cardClass:
      'border-[var(--status-warning)]/35 bg-gradient-to-b from-[var(--status-warning)]/10 to-[var(--bg-surface)] md:order-3',
    badgeVariant: 'neutral' as const,
    iconColor: 'text-[var(--status-warning)]',
    scoreColor: 'text-[var(--status-warning)]',
  },
] as const;

/**
 * Top 3 Podium cards for Đua Top TTV (full year or selected month).
 * Keeps DOM order `#1 -> #2 -> #3` for accessibility while elevating `#1` centrally on desktop.
 */
export function TtvPodium({ entries, periodLabel }: TtvPodiumProps) {
  const topEntries = entries.filter((entry) => entry.score > 0).slice(0, 3);

  if (topEntries.length === 0) {
    return (
      <Card data-testid="ttv-podium">
        <CardContent className="flex flex-col items-center justify-center gap-2 py-10 text-center">
          <Trophy className="h-8 w-8 text-[var(--text-muted)] opacity-50" aria-hidden="true" />
          <p className="text-sm font-medium text-[var(--text-primary)]">
            Chưa có điểm TTV trong {periodLabel}
          </p>
          <p className="text-xs text-[var(--text-muted)]">
            Cập nhật điểm tuyển thành viên ở bảng bên dưới để vinh danh Top 3.
          </p>
        </CardContent>
      </Card>
    );
  }

  return (
    <div
      data-testid="ttv-podium"
      className="grid grid-cols-1 gap-4 md:grid-cols-3 md:items-end"
    >
      {topEntries.map((entry, idx) => {
        const config = RANK_CONFIG[idx];
        const Icon = config.Icon;

        return (
          <Card
            key={entry.member.id}
            className={cn(
              'relative overflow-hidden transition-transform duration-150',
              config.cardClass
            )}
          >
            <CardContent className="flex flex-col gap-3 p-5">
              <div className="flex items-center justify-between gap-2">
                <Badge variant={config.badgeVariant} className="font-mono-data font-bold">
                  <Icon className={cn('h-3.5 w-3.5', config.iconColor)} aria-hidden="true" />
                  <span>{config.label}</span>
                </Badge>
                <span className="text-xs text-[var(--text-muted)]">{periodLabel}</span>
              </div>

              <div className="min-w-0">
                <div className="flex items-center gap-1.5">
                  <p className="truncate text-lg font-bold text-[var(--text-primary)]">
                    {entry.member.ingame_name}
                  </p>
                  {entry.member.branch && (
                    <Badge
                      variant={entry.member.branch === 'nhanh_2' ? 'cobalt' : 'neutral'}
                      className="shrink-0 text-[10px] px-1.5 py-0"
                    >
                      {entry.member.branch === 'nhanh_2' ? 'N2' : 'N1'}
                    </Badge>
                  )}
                </div>
                <p className="mt-0.5 text-xs font-mono-data text-[var(--text-muted)]">
                  ID: {entry.member.game_id} · {entry.member.clan_role}
                </p>
              </div>

              <div className="mt-1 flex items-baseline justify-between border-t border-[var(--border-subtle)] pt-3">
                <span className="text-xs font-medium uppercase tracking-wider text-[var(--text-muted)]">
                  Tổng tuyển
                </span>
                <span className={cn('text-2xl font-bold font-mono-data', config.scoreColor)}>
                  {entry.score}{' '}
                  <span className="text-xs font-medium text-[var(--text-muted)]">TV</span>
                </span>
              </div>
            </CardContent>
          </Card>
        );
      })}
    </div>
  );
}
