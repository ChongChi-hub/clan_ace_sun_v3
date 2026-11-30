import type { HTMLAttributes } from 'react';
import { cn } from '../../lib/cn';

export type BadgeVariant = 'neutral' | 'success' | 'danger' | 'warning' | 'cobalt';

export interface BadgeProps extends HTMLAttributes<HTMLSpanElement> {
  variant?: BadgeVariant;
}

const variantClasses: Record<BadgeVariant, string> = {
  neutral: 'bg-[var(--bg-elevated)] text-[var(--text-muted)] border-[var(--border-subtle)]',
  success: 'bg-[var(--status-paid-bg)] text-[var(--status-paid)] border-[var(--status-paid)]/30',
  danger: 'bg-[var(--status-unpaid-bg)] text-[var(--status-unpaid)] border-[var(--status-unpaid)]/30',
  warning: 'bg-[var(--status-warning-bg)] text-[var(--status-warning)] border-[var(--status-warning)]/30',
  cobalt: 'bg-[var(--brand-cobalt)]/15 text-[var(--brand-cobalt-strong)] border-[var(--brand-cobalt)]/30',
};

/** Compact status pill with high-contrast semantic tokens and nowrap guard. */
export function Badge({ className, variant = 'neutral', ...props }: BadgeProps) {
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1 whitespace-nowrap rounded-full border px-2.5 py-0.5 text-xs font-medium',
        variantClasses[variant],
        className
      )}
      {...props}
    />
  );
}
