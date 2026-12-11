import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import ar from '../messages/ar.json';
import en from '../messages/en.json';

function keys(obj: object, prefix = ''): string[] {
  return Object.entries(obj).flatMap(([k, v]) =>
    v && typeof v === 'object' ? keys(v as object, `${prefix}${k}.`) : [`${prefix}${k}`],
  );
}

function placeholders(s: string): string[] {
  return [...s.matchAll(/\{(\w+)/g)].map((m) => m[1] ?? '').sort();
}

function lookup(obj: object, path: string): string {
  return path.split('.').reduce<unknown>((o, k) => (o as Record<string, unknown>)[k], obj) as string;
}

describe('messages', () => {
  it('English and Arabic have exactly the same keys', () => {
    expect(keys(ar).sort()).toEqual(keys(en).sort());
  });

  it('every translation uses the same placeholders', () => {
    for (const k of keys(en)) expect(placeholders(lookup(ar, k)), k).toEqual(placeholders(lookup(en, k)));
  });

  it('no message is empty', () => {
    for (const k of keys(en)) {
      expect(lookup(en, k).trim(), `en ${k}`).not.toBe('');
      expect(lookup(ar, k).trim(), `ar ${k}`).not.toBe('');
    }
  });
});

describe('brand', () => {
  const brand = en.common.brand;

  it('appears in messages only under common.brand', () => {
    for (const [name, msgs] of [['en', en], ['ar', ar]] as const) {
      const hits = keys(msgs).filter((k) => lookup(msgs, k).includes(brand));
      expect(hits, name).toEqual(['common.brand']);
    }
  });

  it('is never hard-coded in source files', () => {
    const files: string[] = [];
    const walk = (dir: string) => {
      for (const f of readdirSync(dir)) {
        const p = join(dir, f);
        if (statSync(p).isDirectory()) walk(p);
        else if (/\.(tsx?|css)$/.test(f)) files.push(p);
      }
    };
    walk(join(import.meta.dirname, '../src'));
    const offenders = files.filter((f) => readFileSync(f, 'utf8').includes(brand));
    expect(offenders).toEqual([]);
  });
});
