import { defineRouting } from 'next-intl/routing';

export const routing = defineRouting({
  locales: ['en', 'ar'],
  defaultLocale: 'en',
  // Every URL carries its language (/en/..., /ar/...): shareable, cacheable, crawlable.
  localePrefix: 'always',
});

export type Locale = (typeof routing.locales)[number];

/** Arabic is right-to-left. Layout uses logical CSS (ms-/me-/ps-/pe-/start/end) so it mirrors. */
export function dirFor(locale: Locale): 'ltr' | 'rtl' {
  return locale === 'ar' ? 'rtl' : 'ltr';
}
