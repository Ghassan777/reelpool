import type { Metadata } from 'next';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { AuthShell } from '@/components/auth/auth-shell';
import { LoginForm } from '@/components/auth/login-form';

export async function generateMetadata({ params }: PageProps<'/[locale]/login'>): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale });
  return { title: `${t('auth.login.title')} · ${t('common.brand')}`, robots: { index: false } };
}

export default async function Page({ params, searchParams }: PageProps<'/[locale]/login'>) {
  const { locale } = await params;
  setRequestLocale(locale);
  const next = (await searchParams)['next'];
  return (
    <AuthShell>
      <LoginForm next={typeof next === 'string' ? next : undefined} />
    </AuthShell>
  );
}
