import { getTranslations } from 'next-intl/server';
import { Link } from '@/i18n/navigation';

/** Wordmark. The name comes from the single brand message key, never hard-coded. */
export async function Logo() {
  const t = await getTranslations('common');
  return (
    <Link href="/" className="inline-flex items-center gap-2 text-lg font-semibold tracking-tight text-ink">
      <span aria-hidden className="grid size-7 place-items-center rounded-md bg-brand text-on-brand">
        <svg viewBox="0 0 16 16" className="size-3.5" fill="currentColor">
          <path d="M4 2.5v11l9-5.5z" />
        </svg>
      </span>
      <span dir="ltr">{t('brand')}</span>
    </Link>
  );
}
