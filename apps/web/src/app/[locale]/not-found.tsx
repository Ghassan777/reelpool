import { getTranslations } from 'next-intl/server';
import { Button } from '@/components/ui/button';
import { Container } from '@/components/ui/container';
import { Link } from '@/i18n/navigation';

export default async function NotFound() {
  const t = await getTranslations('notFound');
  return (
    <main id="main" className="flex flex-1 items-center">
      <Container className="flex flex-col items-start gap-4 py-24">
        <p className="text-sm font-semibold text-brand">404</p>
        <h1 className="text-3xl font-semibold tracking-tight">{t('title')}</h1>
        <p className="text-ink-muted">{t('body')}</p>
        <Button asChild>
          <Link href="/">{t('home')}</Link>
        </Button>
      </Container>
    </main>
  );
}
