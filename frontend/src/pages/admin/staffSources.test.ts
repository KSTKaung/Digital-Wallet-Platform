import { describe, expect, it } from 'vitest';

// Runs in Node, like transactionScreens.test.ts: the project has no @types/node, so Node's fs is
// read through a variable specifier.
const FS = 'node:fs';
const { readFileSync } = (await import(/* @vite-ignore */ FS)) as {
  readFileSync: (path: URL, encoding: string) => string;
};

const SOURCES = [
  './KycQueuePage.tsx',
  './KycReviewPage.tsx',
  './KycDecision.tsx',
  './TransferReviewQueuePage.tsx',
  './TransferReviewPage.tsx',
  './TransferDecision.tsx',
  './CustomerWalletPage.tsx',
  './StaffDashboard.tsx',
  '../../components/HealthStatus.tsx',
];

describe('Staff screens, Dashboard and Service status (UI-B8, UI-B9)', () => {
  it.each(SOURCES)('%s has no dark: classes (U1)', (path) => {
    expect(readFileSync(new URL(path, import.meta.url), 'utf8')).not.toMatch(/\bdark:/);
  });
});
