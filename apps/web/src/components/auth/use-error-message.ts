'use client';

import { useTranslations } from 'next-intl';
import { ApiError } from '@/lib/api';

/**
 * Turns any thrown error into a translated message. API messages are English and meant for
 * logs; the UI branches on the stable error code instead. Per-screen overrides go first.
 */
export function useErrorMessage() {
  const t = useTranslations('errors');
  return (error: unknown, overrides: Partial<Record<string, string>> = {}): string => {
    if (!(error instanceof ApiError)) return t('generic');
    const override = overrides[error.code];
    if (override) return override;
    if (error.code === 'NETWORK') return t('network');
    if (error.code === 'RATE_LIMITED') return t('rateLimited');
    return t('generic');
  };
}
