// @vitest-environment node
import { describe, expect, it } from 'vitest';

// Runs in Node (no DOM needed), so import.meta.url is a file: URL. The project has no @types/node,
// and Vite's ?raw gives an empty string for CSS under Vitest, so read the stylesheet with Node's
// fs through a variable specifier (no type resolution needed).
const FS = 'node:fs';
const { readFileSync } = (await import(/* @vite-ignore */ FS)) as {
  readFileSync: (path: URL, encoding: string) => string;
};
// Resolved from this file, so the test works whatever directory Vitest runs from.
const css = readFileSync(new URL('../index.css', import.meta.url), 'utf8');

// Tailwind's slate shades are used for general text; their values are fixed by Tailwind.
const SLATE: Record<string, string> = {
  'slate-600': '#475569',
  'slate-900': '#0f172a',
};

function token(name: string): string {
  if (SLATE[name]) return SLATE[name];
  const match = new RegExp(`--color-${name}:\\s*(#[0-9a-fA-F]{6})\\s*;`).exec(css);
  if (!match?.[1]) throw new Error(`token ${name} not found in index.css`);
  return match[1];
}

function luminance(hex: string): number {
  const channels = [1, 3, 5].map((i) => {
    const c = parseInt(hex.slice(i, i + 2), 16) / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * channels[0]! + 0.7152 * channels[1]! + 0.0722 * channels[2]!;
}

function contrast(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi! + 0.05) / (lo! + 0.05);
}

describe('design tokens: WCAG contrast', () => {
  const textPairs: [string, string][] = [
    ['surface', 'primary-600'],
    ['surface', 'primary-700'],
    ['surface', 'danger-600'],
    ['success-700', 'surface'],
    ['success-700', 'success-50'],
    ['warning-800', 'surface'],
    ['warning-800', 'warning-50'],
    ['danger-700', 'surface'],
    ['danger-700', 'danger-50'],
    ['primary-700', 'primary-50'],
    ['slate-600', 'canvas'],
    ['surface', 'navy-900'],
    ['slate-900', 'canvas'],
  ];

  it.each(textPairs)('%s on %s is at least 4.5:1', (fg, bg) => {
    expect(contrast(token(fg), token(bg))).toBeGreaterThanOrEqual(4.5);
  });

  it('border-input on white is at least 3:1', () => {
    expect(contrast(token('border-input'), token('surface'))).toBeGreaterThanOrEqual(3);
  });

  it('keeps the brand colours', () => {
    expect(token('primary-600').toLowerCase()).toBe('#2563eb');
    expect(token('navy-900').toLowerCase()).toBe('#101c36');
    expect(token('canvas').toLowerCase()).toBe('#f1f5f9');
  });
});
