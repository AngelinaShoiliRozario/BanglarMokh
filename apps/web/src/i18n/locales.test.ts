import { describe, expect, it } from 'vitest';
import { bn } from './locales/bn';
import { en } from './locales/en';
import { pt } from './locales/pt';

/** { a: { b: 'x' } } -> { 'a.b': 'x' } */
function flatten(value: unknown, prefix = ''): Record<string, string> {
  if (typeof value === 'string') return { [prefix]: value };
  const out: Record<string, string> = {};
  for (const [key, child] of Object.entries(value as Record<string, unknown>)) Object.assign(out, flatten(child, prefix ? `${prefix}.${key}` : key));
  return out;
}

const placeholders = (text: string) => [...text.matchAll(/\{\{\s*(\w+)\s*\}\}/g)].map((m) => m[1] ?? '').sort();

const base = flatten(en);
const languages = { bn: flatten(bn), pt: flatten(pt) };

describe('translations', () => {
  it('has a lot of texts, so the test is not empty by mistake', () => {
    expect(Object.keys(base).length).toBeGreaterThan(500);
  });

  for (const [name, texts] of Object.entries(languages)) {
    describe(name, () => {
      it('has exactly the same keys as English', () => {
        expect(Object.keys(texts).sort()).toEqual(Object.keys(base).sort());
      });

      it('has no empty text', () => {
        const empty = Object.entries(texts)
          .filter(([, text]) => text.trim() === '')
          .map(([key]) => key);
        expect(empty).toEqual([]);
      });

      it('uses the same {{placeholders}} as English in every text', () => {
        const wrong = Object.entries(base)
          .filter(([key, text]) => JSON.stringify(placeholders(text)) !== JSON.stringify(placeholders(texts[key] ?? '')))
          .map(([key]) => key);
        expect(wrong).toEqual([]);
      });
    });
  }

  it('never puts the product name in as a loose word: it comes in through {{app}}', () => {
    const loose = Object.entries(base)
      .filter(([, text]) => /banglarmokh/i.test(text) && !/\{\{app\}\}/.test(text))
      .map(([key]) => key);
    // The only allowed place is the example address in the story link form, which is a placeholder, not copy.
    expect(loose.filter((key) => !key.includes('placeholder') && !key.includes('Placeholder'))).toEqual([]);
  });
});
