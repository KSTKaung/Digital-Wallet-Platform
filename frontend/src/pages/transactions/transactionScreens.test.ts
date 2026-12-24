import { describe, expect, it } from 'vitest';

// Runs in Node, like moneyScreens.test.ts: the project has no @types/node, so Node's fs is read
// through a variable specifier.
const FS = 'node:fs';
const { readFileSync } = (await import(/* @vite-ignore */ FS)) as {
  readFileSync: (path: URL, encoding: string) => string;
};

const SOURCES = [
  './TransactionsPage.tsx',
  './TransactionsLayout.tsx',
  '../transfer/TransfersPage.tsx',
  '../transfer/TransferDetailPage.tsx',
  '../transfer/TransferParts.tsx',
  '../../components/CopyButton.tsx',
];

describe('Transactions section (UI-B7)', () => {
  it.each(SOURCES)('%s has no dark: classes (U1)', (path) => {
    const source = readFileSync(new URL(path, import.meta.url), 'utf8');
    expect(source).not.toMatch(/dark:/);
  });
});
