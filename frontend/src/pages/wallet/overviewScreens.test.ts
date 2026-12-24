import { describe, expect, it } from 'vitest';

// Runs in Node, like moneyScreens.test.ts: the project has no @types/node, so Node's fs is read
// through a variable specifier.
const FS = 'node:fs';
const { readFileSync } = (await import(/* @vite-ignore */ FS)) as {
  readFileSync: (path: URL, encoding: string) => string;
};

describe('Overview and My Wallet (UI-B6)', () => {
  it.each(['./OverviewDashboard.tsx', './ActivityChart.tsx'])(
    '%s never uses a toast (U8)',
    (path) => {
      const source = readFileSync(new URL(path, import.meta.url), 'utf8');
      expect(source).not.toMatch(/useToast|ToastProvider/);
    },
  );
});
