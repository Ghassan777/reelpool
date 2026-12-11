import type { Metadata } from 'next';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { AuthShell } from '@/components/auth/auth-shell';
import { AccountView } from '@/components/auth/account-view';

export async function generateMetadata({ params }: PageProps<'/[locale]/account'>): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale });
  return { title: `${t('auth.account.title')} · ${t('common.brand')}`, robots: { index: false } };
}

export default async function Page({ params }: PageProps<'/[locale]/account'>) {
  const { locale } = await params;
  setRequestLocale(locale);
  return (
    <AuthShell wide signedIn>
      <AccountView />
    </AuthShell>
  );
}
