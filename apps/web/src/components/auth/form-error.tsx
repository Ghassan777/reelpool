'use client';

import { useTranslations } from 'next-intl';
import { Alert } from '@/components/ui/alert';

/** A form-level error. Shows the request id so support can find the log line. */
export function FormError({ message, requestId }: { message: string | null; requestId?: string | undefined }) {
  const t = useTranslations('errors');
  if (!message) return null;
  return (
    <Alert tone="danger">
      <p>{message}</p>
      {requestId ? <p className="mt-1 text-xs opacity-70" dir="ltr">{t('reference', { id: requestId })}</p> : null}
    </Alert>
  );
}
