'use client';

import { Languages } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { Link, usePathname } from '@/i18n/navigation';
import { cn } from '@/lib/cn';

/** Links to the same page in the other language. */
export function LanguageSwitcher({ className }: { className?: string }) {
  const t = useTranslations('common');
  const locale = useLocale();
  const pathname = usePathname();
  const other = locale === 'ar' ? 'en' : 'ar';
  return (
    <Link
      href={pathname}
      locale={other}
      lang={other}
      aria-label={t('switchLanguageLabel')}
      className={cn('inline-flex h-10 items-center gap-1.5 rounded-md px-3 text-sm font-medium text-ink-muted hover:bg-surface-sunken hover:text-ink', className)}
    >
      <Languages className="size-4" aria-hidden />
      {t('switchLanguage')}
    </Link>
  );
}
