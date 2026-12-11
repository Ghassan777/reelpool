import type { ReactNode } from 'react';
import { SiteHeader } from '@/components/site/site-header';
import { Container } from '@/components/ui/container';

/** Centred, narrow layout shared by the sign-up, login, verify and account screens. */
export function AuthShell({ children, wide = false, signedIn = false }: { children: ReactNode; wide?: boolean; signedIn?: boolean }) {
  return (
    <>
      <SiteHeader showAuthLinks={!signedIn} />
      <main id="main" className="flex-1 py-12 sm:py-20">
        <Container className={wide ? 'max-w-2xl' : 'max-w-md'}>{children}</Container>
      </main>
    </>
  );
}

export function AuthHeading({ title, subtitle }: { title: string; subtitle?: string }) {
  return (
    <div className="mb-8">
      <h1 className="text-3xl font-semibold tracking-tight">{title}</h1>
      {subtitle ? <p className="mt-2 text-ink-muted">{subtitle}</p> : null}
    </div>
  );
}
