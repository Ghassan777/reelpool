import { cva, type VariantProps } from 'class-variance-authority';
import type { ComponentProps } from 'react';
import { cn } from '@/lib/cn';

const alertVariants = cva('rounded-md border px-4 py-3 text-sm', {
  variants: {
    tone: {
      info: 'border-brand/20 bg-brand-soft text-ink',
      success: 'border-success/20 bg-success-soft text-success',
      warning: 'border-warning/20 bg-warning-soft text-warning',
      danger: 'border-danger/20 bg-danger-soft text-danger',
    },
  },
  defaultVariants: { tone: 'info' },
});

export function Alert({ className, tone, ...props }: ComponentProps<'div'> & VariantProps<typeof alertVariants>) {
  // Errors interrupt screen readers; everything else is announced politely.
  const role = tone === 'danger' ? 'alert' : 'status';
  return <div role={role} className={cn(alertVariants({ tone }), className)} {...props} />;
}
