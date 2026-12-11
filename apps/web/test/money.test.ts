import { describe, expect, it } from 'vitest';
import { formatUsd } from '../src/lib/money';

describe('formatUsd', () => {
  it('shows whole dollars without cents', () => {
    expect(formatUsd(150_000)).toBe('$1,500');
    expect(formatUsd(0n)).toBe('$0');
  });

  it('shows cents when there are any, exactly', () => {
    expect(formatUsd(53_333n)).toBe('$533.33');
    expect(formatUsd(5n)).toBe('$0.05');
    expect(formatUsd(-1_250n)).toBe('-$12.50');
  });

  it('is exact beyond float precision', () => {
    expect(formatUsd(900_719_925_474_099_301n)).toBe('$9,007,199,254,740,993.01');
  });
});
