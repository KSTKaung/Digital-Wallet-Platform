import { describe, expect, it } from 'vitest';

// Every source file of the app, as text (Vite's raw import; no Node fs needed). Tests are left
// out: they name the class to check that it is absent.
const SOURCES = import.meta.glob<string>(['./**/*.{ts,tsx}', '!./**/*.test.{ts,tsx}'], {
  query: '?raw',
  import: 'default',
  eager: true,
});

describe('UI sources (documentations/08 §4H U1, B10-Q4)', () => {
  it('finds the app sources', () => {
    expect(Object.keys(SOURCES).length).toBeGreaterThan(100);
    expect(Object.keys(SOURCES)).toContain('./pages/admin/StaffDashboard.tsx');
  });

  // Light theme only. index.css still defines the `dark` variant so that it never applies, so a
  // class that slips in does nothing; this test keeps it from slipping in.
  it.each(Object.keys(SOURCES))('%s has no dark: classes', (path) => {
    expect(SOURCES[path]).not.toMatch(/\bdark:/);
  });
});
