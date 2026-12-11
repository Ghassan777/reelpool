import type { Metadata } from 'next';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { AuthShell } from '@/components/auth/auth-shell';
import { VerifyEmail } from '@/components/auth/verify-email';

export async function generateMetadata({ params }: PageProps<'/[locale]/verify-email'>): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale });
  return { title: `${t('auth.verify.title')} · ${t('common.brand')}`, robots: { index: false } };
}

export default async function Page({ params, searchParams }: PageProps<'/[locale]/verify-email'>) {
  const { locale } = await params;
  setRequestLocale(locale);
  const token = (await searchParams)['token'];
  return (
    <AuthShell>
      <VerifyEmail token={typeof token === 'string' && token.length > 0 ? token : null} />
    </AuthShell>
  );
}
