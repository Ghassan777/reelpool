import { getTranslations } from 'next-intl/server';
import { Button } from '@/components/ui/button';
import { Container } from '@/components/ui/container';
import { Link } from '@/i18n/navigation';
import { LanguageSwitcher } from './language-switcher';
import { Logo } from './logo';

/** The header can't see the session (the cookie belongs to the API host), so signed-in pages hide the auth links. */
export async function SiteHeader({ showSections = false, showAuthLinks = true }: { showSections?: boolean; showAuthLinks?: boolean }) {
  const t = await getTranslations();
  return (
    <header className="sticky top-0 z-20 border-b border-line/70 bg-canvas/85 backdrop-blur">
      <Container className="flex h-16 items-center gap-6">
        <Logo />
        {showSections ? (
          <nav aria-label={t('nav.howItWorks')} className="hidden items-center gap-1 md:flex">
            {(['how', 'trust'] as const).map((id) => (
              <a key={id} href={`#${id}`} className="rounded-md px-3 py-2 text-sm text-ink-muted hover:text-ink">
                {t(id === 'how' ? 'nav.howItWorks' : 'nav.trust')}
              </a>
            ))}
          </nav>
        ) : null}
        <div className="ms-auto flex items-center gap-1 sm:gap-2">
          <LanguageSwitcher className="hidden sm:inline-flex" />
          {showAuthLinks ? (
            <>
              <Button asChild variant="ghost">
                <Link href="/login">{t('common.logIn')}</Link>
              </Button>
              <Button asChild>
                <Link href="/register">{t('common.getStarted')}</Link>
              </Button>
            </>
          ) : null}
        </div>
      </Container>
    </header>
  );
}
