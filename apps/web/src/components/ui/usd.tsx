import { formatUsd } from '@/lib/money';

/** A USD amount that stays left-to-right inside Arabic text. */
export function Usd({ minor, className }: { minor: bigint | number; className?: string }) {
  return (
    <bdi dir="ltr" className={className}>
      {formatUsd(minor)}
    </bdi>
  );
}
