'use client';

import { type Business, InviteMemberRequestSchema, type TeamResponse, TeamResponseSchema } from '@reelpool/contracts';
import { useFormatter, useTranslations } from 'next-intl';
import { type FormEvent, useCallback, useEffect, useState } from 'react';
import { FormError } from '@/components/auth/form-error';
import { useErrorMessage } from '@/components/auth/use-error-message';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Field } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { ApiError, api } from '@/lib/api';

const selectClass =
  'h-9 rounded-md border border-line-strong bg-surface px-2 text-sm focus-visible:border-brand focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/25';

export function TeamSection({ business, myUserId, onLeft }: { business: Business; myUserId: string; onLeft: () => void }) {
  const t = useTranslations('business');
  const te = useTranslations('errors');
  const ta = useTranslations('auth');
  const format = useFormatter();
  const errorMessage = useErrorMessage();
  const isOwner = business.myRole === 'OWNER';

  const [team, setTeam] = useState<TeamResponse | null>(null);
  const [error, setError] = useState<{ message: string; requestId?: string | undefined } | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [inviteEmail, setInviteEmail] = useState('');
  const [inviteRole, setInviteRole] = useState<'MANAGER' | 'VIEWER'>('MANAGER');
  const [emailError, setEmailError] = useState<string>();
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    setTeam(await api(`/businesses/${business.id}/team`, { schema: TeamResponseSchema }));
  }, [business.id]);

  useEffect(() => {
    load().catch((e: unknown) => setError({ message: errorMessage(e) }));
    // errorMessage only translates.
  }, [load]);

  async function run(action: () => Promise<void>, overrides: Partial<Record<string, string>> = {}) {
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      await action();
    } catch (e) {
      setError({ message: errorMessage(e, overrides), requestId: e instanceof ApiError ? e.requestId : undefined });
    } finally {
      setBusy(false);
    }
  }

  async function invite(event: FormEvent) {
    event.preventDefault();
    const parsed = InviteMemberRequestSchema.safeParse({ email: inviteEmail, role: inviteRole });
    if (!parsed.success) {
      setEmailError(te('email'));
      return;
    }
    setEmailError(undefined);
    await run(
      async () => {
        await api(`/businesses/${business.id}/invitations`, { method: 'POST', body: parsed.data });
        setInviteEmail('');
        setNotice(t('team.invited', { email: parsed.data.email }));
        await load();
      },
      { CONFLICT: t('team.alreadyMember') },
    );
  }

  const lastOwner = { CONFLICT: t('team.lastOwner') };

  return (
    <section className="flex flex-col gap-4">
      <h2 className="text-xl font-semibold">{t('team.title')}</h2>
      <FormError message={error?.message ?? null} requestId={error?.requestId} />
      {notice ? <Alert tone="success">{notice}</Alert> : null}

      <Card className="p-0">
        <ul className="divide-y divide-line">
          {team?.members.map((m) => {
            const me = m.userId === myUserId;
            return (
              <li key={m.userId} className="flex flex-wrap items-center justify-between gap-3 px-6 py-4">
                <div>
                  <bdi className="font-medium">{m.email}</bdi>
                  {me ? <span className="ms-2 text-sm text-ink-subtle">({t('team.you')})</span> : null}
                </div>
                <div className="flex items-center gap-2">
                  {isOwner && !me ? (
                    <select
                      aria-label={t('team.roleLabel')}
                      className={selectClass}
                      value={m.role}
                      disabled={busy}
                      onChange={(e) =>
                        run(async () => {
                          await api(`/businesses/${business.id}/members/${m.userId}`, { method: 'PATCH', body: { role: e.target.value } });
                          await load();
                        }, lastOwner)
                      }
                    >
                      {(['OWNER', 'MANAGER', 'VIEWER'] as const).map((r) => (
                        <option key={r} value={r}>
                          {t(`roles.${r}`)}
                        </option>
                      ))}
                    </select>
                  ) : (
                    <span className="text-sm text-ink-muted">{t(`roles.${m.role}`)}</span>
                  )}
                  {me || isOwner ? (
                    <Button
                      size="sm"
                      variant="ghost"
                      disabled={busy}
                      onClick={() =>
                        run(async () => {
                          await api(`/businesses/${business.id}/members/${m.userId}`, { method: 'DELETE' });
                          if (me) onLeft();
                          else await load();
                        }, lastOwner)
                      }
                    >
                      {me ? t('team.leave') : t('team.remove')}
                    </Button>
                  ) : null}
                </div>
              </li>
            );
          })}
          {team?.invitations.map((i) => (
            <li key={i.id} className="flex flex-wrap items-center justify-between gap-3 px-6 py-4">
              <div>
                <bdi className="font-medium text-ink-muted">{i.email}</bdi>
                <p className="text-sm text-ink-subtle">
                  {t('team.pending')} · {t(`roles.${i.role}`)} · {t('team.expires', { date: format.dateTime(new Date(i.expiresAt), { dateStyle: 'medium' }) })}
                </p>
              </div>
              <Button
                size="sm"
                variant="ghost"
                disabled={busy}
                onClick={() =>
                  run(async () => {
                    await api(`/businesses/${business.id}/invitations/${i.id}`, { method: 'DELETE' });
                    await load();
                  })
                }
              >
                {t('team.revoke')}
              </Button>
            </li>
          ))}
        </ul>
      </Card>

      {isOwner ? (
        <Card>
          <h3 className="mb-4 font-semibold">{t('team.inviteTitle')}</h3>
          <form onSubmit={invite} noValidate className="flex flex-col gap-4 sm:flex-row sm:items-end">
            <Field label={ta('fields.email')} error={emailError} className="flex-1">
              <Input type="email" value={inviteEmail} onChange={(e) => setInviteEmail(e.target.value)} dir="ltr" />
            </Field>
            <label className="flex flex-col gap-1.5 text-sm font-medium">
              {t('team.roleLabel')}
              <select className={`${selectClass} h-10`} value={inviteRole} onChange={(e) => setInviteRole(e.target.value as 'MANAGER' | 'VIEWER')}>
                <option value="MANAGER">{t('roles.MANAGER')}</option>
                <option value="VIEWER">{t('roles.VIEWER')}</option>
              </select>
            </label>
            <Button type="submit" disabled={busy}>
              {t('team.invite')}
            </Button>
          </form>
          <p className="mt-3 text-sm text-ink-muted">{t(`roleHints.${inviteRole}`)}</p>
        </Card>
      ) : null}
    </section>
  );
}
