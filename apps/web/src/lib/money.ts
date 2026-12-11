/**
 * Display-only formatting of USD amounts (ADR 0005: USD only). Amounts arrive from the API in
 * minor units (cents); the web app never computes money, it only shows it.
 *
 * Arabic UI also shows "$1,500": that is how dollar amounts are written in Lebanon, whereas
 * Intl's Arabic output ("1,500 US$") reads oddly. Render inside <bdi dir="ltr"> (see <Usd>).
 */
const usdWhole = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 });
const usdCents = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', minimumFractionDigits: 2 });

export function formatUsd(amountMinor: bigint | number): string {
  const minor = BigInt(amountMinor);
  const whole = minor % 100n === 0n;
  // Intl accepts bigint/decimal strings, so no float ever touches the amount.
  const dollars = `${minor < 0n ? '-' : ''}${(minor < 0n ? -minor : minor) / 100n}.${String((minor < 0n ? -minor : minor) % 100n).padStart(2, '0')}`;
  return (whole ? usdWhole : usdCents).format(dollars as unknown as number);
}
