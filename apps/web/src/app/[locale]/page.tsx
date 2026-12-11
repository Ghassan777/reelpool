import { ArrowRight, BadgeCheck, Gauge, Scale, ScrollText } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { getFormatter, getTranslations, setRequestLocale } from 'next-intl/server';
import { SiteFooter } from '@/components/site/site-footer';
import { SiteHeader } from '@/components/site/site-header';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Container } from '@/components/ui/container';
import { Usd } from '@/components/ui/usd';
import { Link } from '@/i18n/navigation';

/**
 * Illustrative numbers only (labelled "Example" on the page). Chosen so no creator exceeds a
 * 30% share, so the plain proportional split shown here matches what the reward engine would pay.
 */
const EXAMPLE = {
  poolCents: 150_000,
  creators: [
    { views: 90_000, payoutCents: 45_000 },
    { views: 80_000, payoutCents: 40_000 },
    { views: 70_000, payoutCents: 35_000 },
    { views: 60_000, payoutCents: 30_000 },
  ],
};

export default async function HomePage({ params }: PageProps<'/[locale]'>) {
  const { locale } = await params;
  setRequestLocale(locale);

  return (
    <>
      <SiteHeader showSections />
      <main id="main" className="flex-1">
        <Hero />
        <HowItWorks />
        <Trust />
        <CallToAction />
      </main>
      <SiteFooter />
    </>
  );
}

async function Hero() {
  const t = await getTranslations('home');
  return (
    <section className="relative overflow-hidden">
      <div
        aria-hidden
        className="pointer-events-none absolute inset-x-0 top-0 -z-10 h-[520px] bg-[radial-gradient(60%_60%_at_70%_0%,var(--color-brand-soft),transparent_70%)] rtl:bg-[radial-gradient(60%_60%_at_30%_0%,var(--color-brand-soft),transparent_70%)]"
      />
      <Container className="grid items-center gap-12 py-16 sm:py-24 lg:grid-cols-[1.1fr_0.9fr]">
        <div className="flex flex-col items-start gap-6">
          <Badge>
            <span className="size-1.5 rounded-full bg-brand" aria-hidden />
            {t('hero.badge')}
          </Badge>
          <h1 className="text-4xl font-semibold tracking-tight text-balance sm:text-5xl lg:text-6xl">{t('hero.title')}</h1>
          <p className="max-w-xl text-lg text-pretty text-ink-muted">{t('hero.subtitle')}</p>
          <div className="flex flex-wrap gap-3">
            <Button asChild size="lg">
              <Link href={{ pathname: '/register', query: { as: 'business' } }}>
                {t('hero.ctaBusiness')}
                <ArrowRight className="rtl:-scale-x-100" aria-hidden />
              </Link>
            </Button>
            <Button asChild size="lg" variant="secondary">
              <Link href={{ pathname: '/register', query: { as: 'creator' } }}>{t('hero.ctaCreator')}</Link>
            </Button>
          </div>
        </div>
        <ExampleCampaign />
      </Container>
    </section>
  );
}

async function ExampleCampaign() {
  const t = await getTranslations('home.example');
  const tc = await getTranslations('common');
  const format = await getFormatter();
  const totalViews = EXAMPLE.creators.reduce((sum, c) => sum + c.views, 0);
  const maxViews = Math.max(...EXAMPLE.creators.map((c) => c.views));

  return (
    <Card className="relative flex flex-col gap-5 p-6 sm:p-8">
      <div className="flex items-center justify-between gap-4">
        <p className="text-sm font-medium text-ink-muted">{t('label')}</p>
        <span className="rounded-full border border-line px-2.5 py-0.5 text-xs text-ink-subtle">{tc('example')}</span>
      </div>
      <div>
        <p className="text-sm text-ink-muted">{t('pool')}</p>
        <p className="text-4xl font-semibold tracking-tight tabular-nums"><Usd minor={EXAMPLE.poolCents} /></p>
      </div>
      <ul className="flex flex-col gap-4">
        {EXAMPLE.creators.map((c, i) => (
          <li key={i} className="flex flex-col gap-1.5">
            <div className="flex items-baseline justify-between gap-4 text-sm">
              <span className="font-medium">{t('creator', { n: format.number(i + 1) })}</span>
              <Usd minor={c.payoutCents} className="font-semibold tabular-nums" />
            </div>
            <div className="h-2 overflow-hidden rounded-full bg-surface-sunken">
              <div className="h-full rounded-full bg-brand" style={{ width: `${(c.views / maxViews) * 100}%` }} />
            </div>
            <div className="flex justify-between gap-4 text-xs text-ink-subtle tabular-nums">
              <span>{t('views', { count: format.number(c.views) })}</span>
              <span>{t('share', { percent: format.number(c.views / totalViews, { style: 'percent', maximumFractionDigits: 1 }) })}</span>
            </div>
          </li>
        ))}
      </ul>
      <p className="border-t border-line pt-4 text-sm text-ink-muted">{t('caption')}</p>
    </Card>
  );
}

async function HowItWorks() {
  const t = await getTranslations('home.how');
  const sides = ['businesses', 'creators'] as const;
  return (
    <section id="how" className="scroll-mt-20 border-y border-line bg-surface py-20">
      <Container className="flex flex-col gap-12">
        <div className="max-w-2xl">
          <h2 className="text-3xl font-semibold tracking-tight sm:text-4xl">{t('title')}</h2>
          <p className="mt-3 text-lg text-ink-muted">{t('subtitle')}</p>
        </div>
        <div className="grid gap-10 lg:grid-cols-2">
          {sides.map((side) => (
            <div key={side} id={side} className="scroll-mt-20">
              <h3 className="mb-5 text-sm font-semibold uppercase tracking-wider text-brand">{t(`${side}.title`)}</h3>
              <ol className="flex flex-col gap-4">
                {(['step1', 'step2', 'step3'] as const).map((step, i) => (
                  <li key={step} className="flex gap-4 rounded-lg border border-line bg-canvas p-5">
                    <span className="grid size-8 shrink-0 place-items-center rounded-full bg-brand-soft text-sm font-semibold text-brand-strong tabular-nums">
                      {i + 1}
                    </span>
                    <div>
                      <p className="font-semibold">{t(`${side}.${step}.title`)}</p>
                      <p className="mt-1 text-ink-muted">{t(`${side}.${step}.body`)}</p>
                    </div>
                  </li>
                ))}
              </ol>
            </div>
          ))}
        </div>
      </Container>
    </section>
  );
}

async function Trust() {
  const t = await getTranslations('home.trust');
  const items: { key: 'source' | 'labels' | 'fair' | 'money'; icon: LucideIcon }[] = [
    { key: 'source', icon: Gauge },
    { key: 'labels', icon: BadgeCheck },
    { key: 'fair', icon: Scale },
    { key: 'money', icon: ScrollText },
  ];
  return (
    <section id="trust" className="scroll-mt-20 py-20">
      <Container className="flex flex-col gap-12">
        <div className="max-w-2xl">
          <h2 className="text-3xl font-semibold tracking-tight sm:text-4xl">{t('title')}</h2>
          <p className="mt-3 text-lg text-ink-muted">{t('subtitle')}</p>
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          {items.map(({ key, icon: Icon }) => (
            <Card key={key} className="flex flex-col gap-3">
              <span className="grid size-10 place-items-center rounded-md bg-brand-soft text-brand-strong">
                <Icon className="size-5" aria-hidden />
              </span>
              <h3 className="text-lg font-semibold">{t(`${key}.title`)}</h3>
              <p className="text-ink-muted">{t(`${key}.body`)}</p>
            </Card>
          ))}
        </div>
      </Container>
    </section>
  );
}

async function CallToAction() {
  const t = await getTranslations('home.cta');
  return (
    <section className="pb-20">
      <Container>
        <div className="flex flex-col items-start gap-6 rounded-xl bg-ink px-8 py-12 text-canvas sm:flex-row sm:items-center sm:justify-between sm:px-12">
          <div>
            <h2 className="text-2xl font-semibold tracking-tight sm:text-3xl">{t('title')}</h2>
            <p className="mt-2 text-canvas/70">{t('body')}</p>
          </div>
          <Button asChild size="lg" className="bg-canvas text-ink hover:bg-white">
            <Link href="/register">{t('button')}</Link>
          </Button>
        </div>
      </Container>
    </section>
  );
}
