import * as SwitchPrimitive from '@radix-ui/react-switch';
import { forwardRef, type ComponentPropsWithoutRef, type ElementRef } from 'react';
import { cn } from '../../lib/cn';

export type SwitchProps = ComponentPropsWithoutRef<typeof SwitchPrimitive.Root>;

/** Accessible toggle switch primitive built on Radix Switch with visible focus ring. */
export const Switch = forwardRef<ElementRef<typeof SwitchPrimitive.Root>, SwitchProps>(
  ({ className, ...props }, ref) => (
    <SwitchPrimitive.Root
      ref={ref}
      className={cn(
        'peer inline-flex h-6 w-11 shrink-0 cursor-pointer items-center rounded-full border transition-colors duration-150',
        'border-[var(--border-subtle)] bg-[var(--bg-elevated)]',
        'data-[state=checked]:border-[var(--brand-amber)] data-[state=checked]:bg-[var(--brand-amber)]',
        'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--focus-ring)]',
        'disabled:cursor-not-allowed disabled:opacity-50',
        className
      )}
      {...props}
    >
      <SwitchPrimitive.Thumb
        className={cn(
          'pointer-events-none block h-5 w-5 rounded-full bg-[var(--palette-white)] shadow-sm transition-transform duration-150',
          'translate-x-0.5 data-[state=checked]:translate-x-5'
        )}
      />
    </SwitchPrimitive.Root>
  )
);

Switch.displayName = 'Switch';
