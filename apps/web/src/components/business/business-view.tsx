'use client';

import { type Business, BusinessListResponseSchema } from '@reelpool/contracts';
import { useTranslations } from 'next-intl';
import { useEffect, useState } from 'react';
import { AuthHeading } from '@/components/auth/auth-shell';
import { FormError } from '@/components/auth/form-error';
import { MfaStep } from '@/components/auth/mfa-step';
import { useErrorMessage } from '@/components/auth/use-error-message';
import { useMe } from '@/components/auth/use-me';
import { Alert } from '@/components/ui/alert';
import { Card } from '@/components/ui/card';
import { useRouter } from '@/i18n/navigation';
import { api } from '@/lib/api';
import { BusinessForm } from './business-form';
import { TeamSection } from './team-section';

/** MVP: one business per user is shown (the first they belong to). */
export function BusinessView() {
  const t = useTranslations('business');
  const ta = useTranslations('auth');
  const errorMessage = useErrorMessage();
  const router = useRouter();
  const { me, signedOut, error: meError, reload } = useMe();
  const [businesses, setBusinesses] = useState<Business[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (signedOut) router.replace('/login');
  }, [signedOut, router]);

  const ready = me && me.user.status === 'ACTIVE' && (!me.session.mfaRequired || me.session.mfaPassed);
  useEffect(() => {
    if (!ready) return;
    api('/businesses', { schema: BusinessListResponseSchema })
      .then((r) => setBusinesses(r.businesses))
      .catch((e: unknown) => setError(errorMessage(e)));
    // errorMessage only translates.
  }, [ready]);

  if (meError) return <FormError message={errorMessage(meError)} />;
  if (!me) return <p className="text-ink-muted">{ta('loading')}</p>;
  if (me.session.mfaRequired && !me.session.mfaPassed) {
    return <MfaStep me={me} onPassed={() => void reload()} onSignedOut={() => router.replace('/login')} />;
  }
  if (me.user.status !== 'ACTIVE') return <Alert tone="warning">{ta('account.unverifiedBody')}</Alert>;
  if (error) return <FormError message={error} />;
  if (!businesses) return <p className="text-ink-muted">{ta('loading')}</p>;

  const business = businesses[0];
  if (!business) {
    if (!me.permissions.includes('business.create')) return <Alert tone="info">{t('notBusiness')}</Alert>;
    return (
      <div>
        <AuthHeading title={t('create.title')} subtitle={t('create.subtitle')} />
        <BusinessForm countryCode={me.user.countryCode} onSaved={(b) => setBusinesses([b])} />
      </div>
    );
  }

  const canEdit = business.myRole !== 'VIEWER';
  return (
    <div className="flex flex-col gap-10">
      <div>
        <AuthHeading title={business.displayName} subtitle={`${t(`roles.${business.myRole}`)} · ${t('profile.status')}: ${t(`profile.statuses.${business.verificationStatus}`)}`} />
        <Card>
          <h2 className="mb-5 text-xl font-semibold">{t('profile.title')}</h2>
          <BusinessForm
            key={business.id}
            business={business}
            countryCode={business.countryCode}
            readOnly={!canEdit}
            onSaved={(b) => setBusinesses([b, ...businesses.slice(1)])}
          />
        </Card>
      </div>
      <TeamSection business={business} myUserId={me.user.id} onLeft={() => setBusinesses(businesses.slice(1))} />
    </div>
  );
}
