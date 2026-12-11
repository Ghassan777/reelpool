import { getTranslations } from 'next-intl/server';
import { Container } from '@/components/ui/container';
import { LanguageSwitcher } from './language-switcher';
import { Logo } from './logo';

export async function SiteFooter() {
  const t = await getTranslations();
  return (
    <footer className="border-t border-line">
      <Container className="flex flex-col gap-4 py-10 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-col gap-2">
          <Logo />
          <p className="text-sm text-ink-muted">{t('home.footer.markets')}</p>
        </div>
        <div className="flex items-center gap-4">
          <LanguageSwitcher />
          <p className="text-sm text-ink-subtle">
            {t('home.footer.rights', { year: new Date().getFullYear(), brand: t('common.brand') })}
          </p>
        </div>
      </Container>
    </footer>
  );
}
