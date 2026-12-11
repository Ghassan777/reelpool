'use client';

import type { MeResponse } from '@reelpool/contracts';
import { MfaSetupResponseSchema } from '@reelpool/contracts';
import { useTranslations } from 'next-intl';
import { QRCodeSVG } from 'qrcode.react';
import { type FormEvent, useEffect, useRef, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Field } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { ApiError, api } from '@/lib/api';
import { AuthHeading } from './auth-shell';
import { FormError } from './form-error';
import { useErrorMessage } from './use-error-message';

interface Props {
  me: MeResponse;
  onPassed: () => void;
  /** Called when the API ends the session (too many wrong codes). */
  onSignedOut: () => void;
}

/** Second step of login for sessions that owe a TOTP code: enrol first if MFA isn't set up yet. */
export function MfaStep({ me, onPassed, onSignedOut }: Props) {
  const t = useTranslations('auth');
  const te = useTranslations('errors');
  const errorMessage = useErrorMessage();
  const enrolling = !me.user.mfaEnabled;

  const [setup, setSetup] = useState<{ otpauthUri: string; secret: string } | null>(null);
  const [code, setCode] = useState('');
  const [fieldError, setFieldError] = useState<string>();
  const [formError, setFormError] = useState<{ message: string; requestId?: string | undefined } | null>(null);
  const [busy, setBusy] = useState(false);
  const started = useRef(false);

  useEffect(() => {
    // The ref keeps React's development double-run from issuing two secrets.
    if (!enrolling || started.current) return;
    started.current = true;
    api('/auth/mfa/setup', { method: 'POST', schema: MfaSetupResponseSchema })
      .then(setSetup)
      .catch((e: unknown) => setFormError({ message: errorMessage(e), requestId: e instanceof ApiError ? e.requestId : undefined }));
  }, [enrolling, errorMessage]);

  async function submit(event: FormEvent) {
    event.preventDefault();
    setFieldError(undefined);
    setFormError(null);
    if (!/^\d{6}$/.test(code.trim())) {
      setFieldError(te('code'));
      return;
    }
    setBusy(true);
    try {
      await api(enrolling ? '/auth/mfa/enable' : '/auth/mfa/verify', { method: 'POST', body: { code: code.trim() } });
      onPassed();
    } catch (e) {
      if (e instanceof ApiError && e.code === 'UNAUTHENTICATED') {
        onSignedOut();
        return;
      }
      if (e instanceof ApiError && e.code === 'VALIDATION_FAILED') {
        const used = (e.details as { issues?: { code?: string }[] } | undefined)?.issues?.some((i) => i.code === 'code_used');
        setFieldError(used ? te('codeUsed') : te('invalidCode'));
      } else {
        setFormError({ message: errorMessage(e), requestId: e instanceof ApiError ? e.requestId : undefined });
      }
      setCode('');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div>
      <AuthHeading
        title={enrolling ? t('mfa.setupTitle') : t('mfa.verifyTitle')}
        subtitle={enrolling ? t('mfa.setupBody') : t('mfa.verifyBody')}
      />
      {enrolling && setup ? (
        <div className="mb-6 flex flex-col items-center gap-4 rounded-lg border border-line bg-surface p-6">
          <QRCodeSVG value={setup.otpauthUri} size={176} marginSize={2} title={t('mfa.setupTitle')} />
          <div className="w-full text-center">
            <p className="text-sm text-ink-muted">{t('mfa.manualKey')}</p>
            <code dir="ltr" className="mt-1 block break-all rounded-md bg-surface-sunken px-3 py-2 font-mono text-sm tracking-wider">
              {setup.secret.match(/.{1,4}/g)?.join(' ')}
            </code>
          </div>
        </div>
      ) : null}
      <form onSubmit={submit} noValidate className="flex flex-col gap-5">
        <FormError message={formError?.message ?? null} requestId={formError?.requestId} />
        <Field label={t('fields.code')} error={fieldError}>
          <Input
            value={code}
            onChange={(e) => setCode(e.target.value)}
            inputMode="numeric"
            autoComplete="one-time-code"
            maxLength={6}
            dir="ltr"
            className="text-center font-mono text-lg tracking-[0.5em]"
            autoFocus
          />
        </Field>
        <Button type="submit" size="lg" disabled={busy || (enrolling && !setup)}>
          {enrolling ? t('mfa.setupSubmit') : t('mfa.verifySubmit')}
        </Button>
      </form>
    </div>
  );
}
