import type { Metadata } from 'next';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { AuthShell } from '@/components/auth/auth-shell';
import { RegisterForm } from '@/components/auth/register-form';

export async function generateMetadata({ params }: PageProps<'/[locale]/register'>): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale });
  return { title: `${t('auth.register.title')} · ${t('common.brand')}`, robots: { index: false } };
}

export default async function Page({ params, searchParams }: PageProps<'/[locale]/register'>) {
  const { locale } = await params;
  setRequestLocale(locale);
  const as = (await searchParams)['as'];
  return (
    <AuthShell>
      <RegisterForm initialAccountType={as === 'business' ? 'business' : 'creator'} />
    </AuthShell>
  );
}
