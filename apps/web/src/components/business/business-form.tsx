'use client';

import { type Business, BusinessSchema, CreateBusinessRequestSchema, UpdateBusinessRequestSchema } from '@reelpool/contracts';
import { useTranslations } from 'next-intl';
import { type FormEvent, useState } from 'react';
import { FormError } from '@/components/auth/form-error';
import { useErrorMessage } from '@/components/auth/use-error-message';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Field } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { ApiError, api } from '@/lib/api';

type FieldName = 'legalName' | 'displayName' | 'website';

/** Create (no `business`) or edit the business profile. Read-only when `readOnly`. */
export function BusinessForm({
  business,
  countryCode,
  readOnly = false,
  onSaved,
}: {
  business?: Business;
  countryCode: string;
  readOnly?: boolean;
  onSaved: (b: Business) => void;
}) {
  const t = useTranslations('business');
  const te = useTranslations('errors');
  const errorMessage = useErrorMessage();
  const [values, setValues] = useState({
    legalName: business?.legalName ?? '',
    displayName: business?.displayName ?? '',
    website: business?.website ?? '',
  });
  const [fieldErrors, setFieldErrors] = useState<Partial<Record<FieldName, string>>>({});
  const [formError, setFormError] = useState<{ message: string; requestId?: string | undefined } | null>(null);
  const [saved, setSaved] = useState(false);
  const [busy, setBusy] = useState(false);
  const legalLocked = business !== undefined && business.verificationStatus !== 'UNVERIFIED';

  const set = (k: FieldName) => (e: { target: { value: string } }) => {
    setSaved(false);
    setValues((v) => ({ ...v, [k]: e.target.value }));
  };

  async function submit(event: FormEvent) {
    event.preventDefault();
    setFormError(null);
    setSaved(false);
    const website = values.website.trim();
    const body = business
      ? UpdateBusinessRequestSchema.safeParse({
          ...(legalLocked ? {} : { legalName: values.legalName }),
          displayName: values.displayName,
          website: website === '' ? null : website,
        })
      : CreateBusinessRequestSchema.safeParse({ ...values, website: website === '' ? undefined : website, countryCode });
    if (!body.success) {
      const out: Partial<Record<FieldName, string>> = {};
      for (const i of body.error.issues) {
        const k = String(i.path[0]) as FieldName;
        out[k] = k === 'website' ? t('fields.websiteHint') : te('generic');
      }
      setFieldErrors(out);
      return;
    }
    setFieldErrors({});
    setBusy(true);
    try {
      const result = business
        ? await api(`/businesses/${business.id}`, { method: 'PATCH', body: body.data, schema: BusinessSchema })
        : await api('/businesses', { method: 'POST', body: body.data, schema: BusinessSchema });
      setSaved(Boolean(business));
      onSaved(result);
    } catch (e) {
      setFormError({
        message: errorMessage(e, { CONFLICT: t('profile.legalLocked') }),
        requestId: e instanceof ApiError ? e.requestId : undefined,
      });
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} noValidate className="flex flex-col gap-5">
      <FormError message={formError?.message ?? null} requestId={formError?.requestId} />
      {saved ? <Alert tone="success">{t('profile.saved')}</Alert> : null}
      <Field label={t('fields.displayName')} hint={t('fields.displayNameHint')} error={fieldErrors.displayName}>
        <Input value={values.displayName} onChange={set('displayName')} disabled={readOnly} maxLength={80} required />
      </Field>
      <Field label={t('fields.legalName')} hint={legalLocked ? t('profile.legalLocked') : t('fields.legalNameHint')} error={fieldErrors.legalName}>
        <Input value={values.legalName} onChange={set('legalName')} disabled={readOnly || legalLocked} maxLength={200} required />
      </Field>
      <Field label={t('fields.website')} hint={t('fields.websiteHint')} error={fieldErrors.website}>
        <Input type="url" value={values.website} onChange={set('website')} disabled={readOnly} dir="ltr" placeholder="https://" />
      </Field>
      {readOnly ? null : (
        <Button type="submit" size="lg" disabled={busy} className="self-start">
          {business ? t('profile.save') : t('create.submit')}
        </Button>
      )}
    </form>
  );
}
