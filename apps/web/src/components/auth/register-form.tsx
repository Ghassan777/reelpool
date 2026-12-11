'use client';

import { CountriesResponseSchema, RegisterRequestSchema, RegisterResponseSchema } from '@reelpool/contracts';
import { MailCheck } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { RadioGroup } from 'radix-ui';
import { type FormEvent, useEffect, useMemo, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Field } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { Link, useRouter } from '@/i18n/navigation';
import { ApiError, api } from '@/lib/api';
import { cn } from '@/lib/cn';
import { AuthHeading } from './auth-shell';
import { FormError } from './form-error';
import { useErrorMessage } from './use-error-message';

type AccountType = 'creator' | 'business';
type FieldName = 'email' | 'password' | 'countryCode';

export function RegisterForm({ initialAccountType }: { initialAccountType: AccountType }) {
  const t = useTranslations('auth');
  const te = useTranslations('errors');
  const locale = useLocale();
  const errorMessage = useErrorMessage();
  const router = useRouter();

  const [accountType, setAccountType] = useState<AccountType>(initialAccountType);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [countries, setCountries] = useState<{ code: string; name: string }[] | null>(null);
  const [countryCode, setCountryCode] = useState('');
  const [fieldErrors, setFieldErrors] = useState<Partial<Record<FieldName, string>>>({});
  const [formError, setFormError] = useState<{ message: string; requestId?: string | undefined } | null>(null);
  const [busy, setBusy] = useState(false);
  const [sentTo, setSentTo] = useState<string | null>(null);

  const regionNames = useMemo(() => new Intl.DisplayNames([locale], { type: 'region' }), [locale]);

  useEffect(() => {
    api('/countries', { schema: CountriesResponseSchema })
      .then(({ countries: list }) => {
        setCountries(list);
        if (list.length === 1 && list[0]) setCountryCode(list[0].code);
      })
      .catch((e: unknown) => {
        setCountries([]);
        setFormError({ message: errorMessage(e) });
      });
    // Load once on mount; errorMessage only translates, so it doesn't need to be a dependency.
  }, []);

  const messageFor: Record<FieldName, string> = {
    email: te('email'),
    password: te('password'),
    countryCode: te('countryClosed'),
  };

  function errorsFromPaths(paths: string[]): Partial<Record<FieldName, string>> {
    const out: Partial<Record<FieldName, string>> = {};
    for (const p of paths) if (p in messageFor) out[p as FieldName] = messageFor[p as FieldName];
    return out;
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    setFormError(null);
    // Same schema as the API, for instant feedback. The API validates again.
    const parsed = RegisterRequestSchema.safeParse({ email, password, accountType, countryCode, locale });
    if (!parsed.success) {
      setFieldErrors(errorsFromPaths(parsed.error.issues.map((i) => String(i.path[0] ?? ''))));
      return;
    }
    setFieldErrors({});
    setBusy(true);
    try {
      const res = await api('/auth/register', { method: 'POST', body: parsed.data, schema: RegisterResponseSchema });
      if (res.status === 'verification_skipped') {
        // Development without an email provider: the account is already verified, so sign in.
        await api('/auth/login', { method: 'POST', body: { email: parsed.data.email, password: parsed.data.password } });
        router.push('/account');
        return;
      }
      setSentTo(parsed.data.email);
    } catch (e) {
      if (e instanceof ApiError && e.code === 'VALIDATION_FAILED' && e.fieldPaths().length > 0) {
        setFieldErrors(errorsFromPaths(e.fieldPaths()));
      } else {
        setFormError({ message: errorMessage(e), requestId: e instanceof ApiError ? e.requestId : undefined });
      }
    } finally {
      setBusy(false);
    }
  }

  if (sentTo) {
    return (
      <div className="flex flex-col items-start gap-4">
        <span className="grid size-12 place-items-center rounded-full bg-brand-soft text-brand-strong">
          <MailCheck className="size-6" aria-hidden />
        </span>
        <h1 className="text-3xl font-semibold tracking-tight">{t('register.sentTitle')}</h1>
        <p className="text-ink-muted">
          {t.rich('register.sentBody', { email: sentTo, b: (c) => <bdi className="font-semibold text-ink">{c}</bdi> })}
        </p>
      </div>
    );
  }

  const types: { value: AccountType; label: string; hint: string }[] = [
    { value: 'creator', label: t('accountType.creator'), hint: t('accountType.creatorHint') },
    { value: 'business', label: t('accountType.business'), hint: t('accountType.businessHint') },
  ];

  return (
    <div>
      <AuthHeading title={t('register.title')} subtitle={t('register.subtitle')} />
      <form onSubmit={submit} noValidate className="flex flex-col gap-5">
        <FormError message={formError?.message ?? null} requestId={formError?.requestId} />

        <fieldset className="flex flex-col gap-2">
          <legend className="mb-1.5 text-sm font-medium">{t('accountType.label')}</legend>
          <RadioGroup.Root
            value={accountType}
            onValueChange={(v) => setAccountType(v as AccountType)}
            className="grid grid-cols-2 gap-3"
            aria-label={t('accountType.label')}
          >
            {types.map((type) => (
              <RadioGroup.Item
                key={type.value}
                value={type.value}
                className={cn(
                  'flex flex-col items-start gap-1 rounded-lg border bg-surface p-4 text-start transition-colors',
                  'border-line-strong hover:border-ink-subtle data-[state=checked]:border-brand data-[state=checked]:bg-brand-soft',
                )}
              >
                <span className="font-semibold">{type.label}</span>
                <span className="text-sm text-ink-muted">{type.hint}</span>
              </RadioGroup.Item>
            ))}
          </RadioGroup.Root>
        </fieldset>

        <Field label={t('fields.email')} error={fieldErrors.email}>
          <Input type="email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" dir="ltr" required />
        </Field>

        <Field label={t('fields.password')} hint={t('fields.passwordHint')} error={fieldErrors.password}>
          <Input
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            autoComplete="new-password"
            minLength={12}
            required
          />
        </Field>

        <Field label={t('fields.country')} error={fieldErrors.countryCode ?? (countries?.length === 0 ? t('register.noCountries') : undefined)}>
          <select
            value={countryCode}
            onChange={(e) => setCountryCode(e.target.value)}
            disabled={!countries || countries.length === 0}
            className="h-10 w-full rounded-md border border-line-strong bg-surface px-3 text-sm focus-visible:border-brand focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/25"
          >
            {countries === null ? <option value="">{t('loading')}</option> : null}
            {countries && countries.length > 1 ? <option value="" /> : null}
            {countries?.map((c) => (
              <option key={c.code} value={c.code}>
                {regionNames.of(c.code) ?? c.name}
              </option>
            ))}
          </select>
        </Field>

        <Button type="submit" size="lg" disabled={busy || !countries?.length}>
          {t('register.submit')}
        </Button>

        <p className="text-center text-sm text-ink-muted">
          {t('register.haveAccount')}{' '}
          <Link href="/login" className="font-medium text-brand hover:underline">
            {t('register.logIn')}
          </Link>
        </p>
      </form>
    </div>
  );
}
