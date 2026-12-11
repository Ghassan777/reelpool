'use client';

import { type MeResponse, MeResponseSchema } from '@reelpool/contracts';
import { useTranslations } from 'next-intl';
import { type ReactNode, useCallback, useEffect, useState } from 'react';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Link, useRouter } from '@/i18n/navigation';
import { ApiError, api } from '@/lib/api';
import { AuthHeading } from './auth-shell';
import { FormError } from './form-error';
import { MfaStep } from './mfa-step';
import { useErrorMessage } from './use-error-message';

/** The signed-in home for now. Signed-out visitors are sent to /login. */
export function AccountView() {
  const t = useTranslations('auth');
  const tb = useTranslations('business');
  const errorMessage = useErrorMessage();
  const router = useRouter();
  const [me, setMe] = useState<MeResponse | null>(null);
  const [error, setError] = useState<{ message: string; requestId?: string | undefined } | null>(null);
  const [resent, setResent] = useState(false);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      setMe(await api('/auth/me', { schema: MeResponseSchema }));
    } catch (e) {
      if (e instanceof ApiError && e.code === 'UNAUTHENTICATED') router.replace('/login');
      else setError({ message: errorMessage(e), requestId: e instanceof ApiError ? e.requestId : undefined });
    }
  }, [router, errorMessage]);

  useEffect(() => {
    void load();
    // Load once on mount.
  }, []);

  async function run(action: () => Promise<void>) {
    setBusy(true);
    setError(null);
    try {
      await action();
    } catch (e) {
      setError({ message: errorMessage(e), requestId: e instanceof ApiError ? e.requestId : undefined });
    } finally {
      setBusy(false);
    }
  }

  if (!me) {
    return error ? <FormError message={error.message} requestId={error.requestId} /> : <p className="text-ink-muted">{t('loading')}</p>;
  }

  if (me.session.mfaRequired && !me.session.mfaPassed) {
    return <MfaStep me={me} onPassed={() => void load()} onSignedOut={() => router.replace('/login')} />;
  }

  const verified = me.user.emailVerified;
  return (
    <div className="flex flex-col gap-6">
      <AuthHeading title={t('account.title')} />
      <FormError message={error?.message ?? null} requestId={error?.requestId} />

      {!verified ? (
        <Alert tone="warning" className="flex flex-col items-start gap-3">
          <p>{t('account.unverifiedBody')}</p>
          {resent ? (
            <p className="font-medium">{t('account.resent')}</p>
          ) : (
            <Button
              size="sm"
              variant="secondary"
              disabled={busy}
              onClick={() => run(async () => {
                await api('/auth/resend-verification', { method: 'POST' });
                setResent(true);
              })}
            >
              {t('account.resend')}
            </Button>
          )}
        </Alert>
      ) : (
        <Alert tone="info">{t('account.comingSoon')}</Alert>
      )}

      <Card className="p-0">
        <dl className="divide-y divide-line">
          <Row label={t('account.email')}>
            <bdi>{me.user.email}</bdi>
          </Row>
          <Row label={t('account.status')}>
            <span className={verified ? 'text-success' : 'text-warning'}>{verified ? t('account.verified') : t('account.unverified')}</span>
          </Row>
          <Row label={t('account.roles')}>
            {me.roles.map((r) => (t.has(`roles.${r.key}`) ? t(`roles.${r.key}`) : r.key)).join(' · ')}
          </Row>
          <Row label={t('account.mfa')}>{me.user.mfaEnabled ? t('account.mfaOn') : t('account.mfaOff')}</Row>
        </dl>
      </Card>

      <div className="flex flex-wrap gap-3">
        {verified && me.roles.some((r) => r.key === 'business') ? (
          <Button asChild>
            <Link href="/business">{tb('nav')}</Link>
          </Button>
        ) : null}
        <Button
          variant="secondary"
          disabled={busy}
          onClick={() => run(async () => {
            await api('/auth/logout', { method: 'POST' });
            router.replace('/');
          })}
        >
          {t('account.logOut')}
        </Button>
        <Button
          variant="ghost"
          disabled={busy}
          onClick={() => run(async () => {
            await api('/auth/logout-all', { method: 'POST' });
            router.replace('/');
          })}
        >
          {t('account.logOutEverywhere')}
        </Button>
      </div>
    </div>
  );
}

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-1 px-6 py-4 sm:flex-row sm:items-center sm:justify-between">
      <dt className="text-sm text-ink-muted">{label}</dt>
      <dd className="font-medium">{children}</dd>
    </div>
  );
}
