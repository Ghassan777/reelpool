'use client';

import { LoginRequestSchema, type MeResponse, MeResponseSchema } from '@reelpool/contracts';
import { useTranslations } from 'next-intl';
import { type FormEvent, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Field } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { Link, useRouter } from '@/i18n/navigation';
import { ApiError, api } from '@/lib/api';
import { AuthHeading } from './auth-shell';
import { FormError } from './form-error';
import { MfaStep } from './mfa-step';
import { useErrorMessage } from './use-error-message';

/** Only same-site paths, so ?next= can't send people to another website. */
function safeNext(next: string | undefined): string {
  return next && next.startsWith('/') && !next.startsWith('//') ? next : '/account';
}

export function LoginForm({ next }: { next?: string | undefined }) {
  const t = useTranslations('auth');
  const te = useTranslations('errors');
  const errorMessage = useErrorMessage();
  const router = useRouter();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [fieldErrors, setFieldErrors] = useState<{ email?: string; password?: string }>({});
  const [formError, setFormError] = useState<{ message: string; requestId?: string | undefined } | null>(null);
  const [busy, setBusy] = useState(false);
  const [pendingMfa, setPendingMfa] = useState<MeResponse | null>(null);

  async function submit(event: FormEvent) {
    event.preventDefault();
    setFormError(null);
    const parsed = LoginRequestSchema.safeParse({ email, password });
    if (!parsed.success) {
      const paths = new Set(parsed.error.issues.map((i) => String(i.path[0])));
      setFieldErrors({
        ...(paths.has('email') ? { email: te('email') } : {}),
        ...(paths.has('password') ? { password: te('password') } : {}),
      });
      return;
    }
    setFieldErrors({});
    setBusy(true);
    try {
      const me = await api('/auth/login', { method: 'POST', body: parsed.data, schema: MeResponseSchema });
      if (me.session.mfaRequired && !me.session.mfaPassed) setPendingMfa(me);
      else router.push(safeNext(next));
    } catch (e) {
      setFormError({
        message: errorMessage(e, { UNAUTHENTICATED: te('invalidCredentials'), FORBIDDEN: te('accountInactive') }),
        requestId: e instanceof ApiError ? e.requestId : undefined,
      });
    } finally {
      setBusy(false);
    }
  }

  if (pendingMfa) {
    return (
      <MfaStep
        me={pendingMfa}
        onPassed={() => router.push(safeNext(next))}
        onSignedOut={() => {
          setPendingMfa(null);
          setPassword('');
          setFormError({ message: te('tooManyCodes') });
        }}
      />
    );
  }

  return (
    <div>
      <AuthHeading title={t('login.title')} subtitle={t('login.subtitle')} />
      <form onSubmit={submit} noValidate className="flex flex-col gap-5">
        <FormError message={formError?.message ?? null} requestId={formError?.requestId} />
        <Field label={t('fields.email')} error={fieldErrors.email}>
          <Input type="email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" dir="ltr" required />
        </Field>
        <Field label={t('fields.password')} error={fieldErrors.password}>
          <Input type="password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="current-password" required />
        </Field>
        <Button type="submit" size="lg" disabled={busy}>
          {t('login.submit')}
        </Button>
        <p className="text-center text-sm text-ink-muted">
          {t('login.noAccount')}{' '}
          <Link href="/register" className="font-medium text-brand hover:underline">
            {t('login.register')}
          </Link>
        </p>
      </form>
    </div>
  );
}
