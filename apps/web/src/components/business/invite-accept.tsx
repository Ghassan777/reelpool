'use client';

import { AcceptInvitationResponseSchema, type InvitationPreview, InvitationPreviewSchema } from '@reelpool/contracts';
import { useTranslations } from 'next-intl';
import { useEffect, useRef, useState } from 'react';
import { AuthHeading } from '@/components/auth/auth-shell';
import { FormError } from '@/components/auth/form-error';
import { useErrorMessage } from '@/components/auth/use-error-message';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Link } from '@/i18n/navigation';
import { ApiError, api } from '@/lib/api';

type State =
  | { kind: 'loading' }
  | { kind: 'signedOut' }
  | { kind: 'verifyFirst' }
  | { kind: 'invalid' }
  | { kind: 'ready'; preview: InvitationPreview }
  | { kind: 'joined'; business: string };

/** Accepting is an explicit click; previewing is safe to do on load (it changes nothing). */
export function InviteAccept({ token }: { token: string | null }) {
  const t = useTranslations('business.invite');
  const tr = useTranslations('business.roles');
  const errorMessage = useErrorMessage();
  const [state, setState] = useState<State>({ kind: 'loading' });
  const [error, setError] = useState<{ message: string; requestId?: string | undefined } | null>(null);
  const [busy, setBusy] = useState(false);
  const started = useRef(false);

  useEffect(() => {
    if (started.current) return;
    started.current = true;
    if (!token) {
      setState({ kind: 'invalid' });
      return;
    }
    api('/invitations/preview', { method: 'POST', body: { token }, schema: InvitationPreviewSchema })
      .then((preview) => setState({ kind: 'ready', preview }))
      .catch((e: unknown) => {
        if (e instanceof ApiError && e.code === 'UNAUTHENTICATED') setState({ kind: 'signedOut' });
        else if (e instanceof ApiError && e.code === 'EMAIL_NOT_VERIFIED') setState({ kind: 'verifyFirst' });
        else if (e instanceof ApiError && (e.code === 'BAD_REQUEST' || e.code === 'VALIDATION_FAILED')) setState({ kind: 'invalid' });
        else setError({ message: errorMessage(e), requestId: e instanceof ApiError ? e.requestId : undefined });
      });
  }, [token, errorMessage]);

  async function accept(preview: InvitationPreview) {
    setBusy(true);
    setError(null);
    try {
      await api('/invitations/accept', { method: 'POST', body: { token }, schema: AcceptInvitationResponseSchema });
      setState({ kind: 'joined', business: preview.businessName });
    } catch (e) {
      setError({ message: errorMessage(e), requestId: e instanceof ApiError ? e.requestId : undefined });
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex flex-col gap-5">
      <AuthHeading title={t('title')} />
      <FormError message={error?.message ?? null} requestId={error?.requestId} />
      {state.kind === 'invalid' ? <Alert tone="danger">{t('invalid')}</Alert> : null}
      {state.kind === 'verifyFirst' ? <Alert tone="warning">{t('verifyFirst')}</Alert> : null}
      {state.kind === 'signedOut' ? (
        <>
          <p className="text-ink-muted">{t('signedOut')}</p>
          <div className="flex gap-3">
            <Button asChild>
              <Link href={{ pathname: '/login', query: { next: `/invite?token=${token ?? ''}` } }}>{t('logIn')}</Link>
            </Button>
            <Button asChild variant="secondary">
              <Link href={{ pathname: '/register', query: { as: 'business' } }}>{t('register')}</Link>
            </Button>
          </div>
        </>
      ) : null}
      {state.kind === 'ready' ? (
        state.preview.forYou ? (
          <>
            <p className="text-lg">{t('body', { business: state.preview.businessName, role: tr(state.preview.role) })}</p>
            <Button size="lg" className="self-start" disabled={busy} onClick={() => accept(state.preview)}>
              {t('accept')}
            </Button>
          </>
        ) : (
          <Alert tone="warning">{t('notForYou', { email: state.preview.email })}</Alert>
        )
      ) : null}
      {state.kind === 'joined' ? (
        <>
          <Alert tone="success">{t('accepted', { business: state.business })}</Alert>
          <Button asChild size="lg" className="self-start">
            <Link href="/business">{t('open')}</Link>
          </Button>
        </>
      ) : null}
    </div>
  );
}
