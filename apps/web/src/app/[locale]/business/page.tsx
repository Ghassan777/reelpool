import type { Metadata } from 'next';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { AuthShell } from '@/components/auth/auth-shell';
import { BusinessView } from '@/components/business/business-view';

export async function generateMetadata({ params }: PageProps<'/[locale]/business'>): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale });
  return { title: `${t('business.title')} · ${t('common.brand')}`, robots: { index: false } };
}

export default async function Page({ params }: PageProps<'/[locale]/business'>) {
  const { locale } = await params;
  setRequestLocale(locale);
  return (
    <AuthShell wide signedIn>
      <BusinessView />
    </AuthShell>
  );
}
