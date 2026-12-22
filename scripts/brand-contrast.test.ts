import { readFileSync } from 'node:fs';
import { parse } from 'postcss';
import { expect, it } from 'vitest';

const css = parse(readFileSync('src/index.css', 'utf8'));

function luminance(hex: string) {
  expect(hex).toMatch(/^#[0-9a-f]{6}$/i);
  const [r, g, b] = [1, 3, 5].map(offset => {
    const value = parseInt(hex.slice(offset, offset + 2), 16) / 255;
    return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

// Browsers without contrast-color() rely on the explicit theme pairs.
it.each([':root', '.dark', '.christmas', '.dark.christmas', '.sakura', '.dark.sakura'])(
  '%s keeps normal and emphasized brand controls readable',
  selector => {
    const tokens = new Map<string, string>();
    css.walkRules(selector, rule => {
      rule.walkDecls(decl => { tokens.set(decl.prop, decl.value); });
    });
    for (const suffix of ['', '-strong']) {
      const bg = luminance(tokens.get('--brand' + suffix)!);
      const fg = luminance(tokens.get('--on-brand' + suffix)!);
      const ratio = (Math.max(bg, fg) + 0.05) / (Math.min(bg, fg) + 0.05);
      expect(ratio, selector + ' --brand' + suffix).toBeGreaterThanOrEqual(4.5);
    }
  },
);
