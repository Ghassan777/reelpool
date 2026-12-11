'use client';

import { CircleCheck, CircleX } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { type ReactNode, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Link } from '@/i18n/navigation';
import { ApiError, api } from '@/lib/api';
import { AuthHeading } from './auth-shell';
import { FormError } from './form-error';
import { useErrorMessage } from './use-error-message';

/**
 * Confirms only on a click, never on page load: email security scanners open links
 * automatically, and the token is single-use.
 */
export function VerifyEmail({ token }: { token: string | null }) {
  const t = useTranslations('auth.verify');
  const errorMessage = useErrorMessage();
  const [state, setState] = useState<'idle' | 'busy' | 'done' | 'invalid'>('idle');
  const [formError, setFormError] = useState<{ message: string; requestId?: string | undefined } | null>(null);

  async function confirm() {
    if (!token) return;
    setState('busy');
    setFormError(null);
    try {
      await api('/auth/verify-email', { method: 'POST', body: { token } });
      setState('done');
    } catch (e) {
      if (e instanceof ApiError && (e.code === 'BAD_REQUEST' || e.code === 'VALIDATION_FAILED')) {
        setState('invalid');
      } else {
        setState('idle');
        setFormError({ message: errorMessage(e), requestId: e instanceof ApiError ? e.requestId : undefined });
      }
    }
  }

  if (!token || state === 'invalid') {
    return (
      <Result icon={<CircleX className="size-6" aria-hidden />} tone="danger" title={t('invalidTitle')} body={token ? t('invalidBody') : t('missingToken')}>
        <Button asChild size="lg" variant="secondary">
          <Link href="/login">{t('continue')}</Link>
        </Button>
      </Result>
    );
  }

  if (state === 'done') {
    return (
      <Result icon={<CircleCheck className="size-6" aria-hidden />} tone="success" title={t('successTitle')} body={t('successBody')}>
        <Button asChild size="lg">
          <Link href="/account">{t('continue')}</Link>
        </Button>
      </Result>
    );
  }

  return (
    <div className="flex flex-col gap-5">
      <AuthHeading title={t('title')} subtitle={t('body')} />
      <FormError message={formError?.message ?? null} requestId={formError?.requestId} />
      <Button size="lg" onClick={confirm} disabled={state === 'busy'}>
        {t('submit')}
      </Button>
    </div>
  );
}

function Result({
  icon,
  tone,
  title,
  body,
  children,
}: {
  icon: ReactNode;
  tone: 'success' | 'danger';
  title: string;
  body: string;
  children: ReactNode;
}) {
  return (
    <div className="flex flex-col items-start gap-4">
      <span className={tone === 'success' ? 'grid size-12 place-items-center rounded-full bg-success-soft text-success' : 'grid size-12 place-items-center rounded-full bg-danger-soft text-danger'}>
        {icon}
      </span>
      <h1 className="text-3xl font-semibold tracking-tight">{title}</h1>
      <p className="text-ink-muted">{body}</p>
      {children}
    </div>
  );
}
