import { describe, expect, it } from 'vitest';

// Runs in Node, like styles/tokens.test.ts: the project has no @types/node, so Node's fs is read
// through a variable specifier.
const FS = 'node:fs';
const { readFileSync } = (await import(/* @vite-ignore */ FS)) as {
  readFileSync: (path: URL, encoding: string) => string;
};

const SOURCES = [
  '../wallet/MoneyMovementPage.tsx',
  '../wallet/WalletLimitsView.tsx',
  '../wallet/WalletNotActive.tsx',
  '../../components/MoneyReview.tsx',
  '../transfer/TransferPage.tsx',
  '../transfer/TransferParts.tsx',
  '../transfer/CancelTransfer.tsx',
];

describe('money screens (UI-B5)', () => {
  it.each(SOURCES)('%s has no dark: classes (U1)', (path) => {
    const source = readFileSync(new URL(path, import.meta.url), 'utf8');
    expect(source).not.toMatch(/dark:/);
  });

  it.each(SOURCES)('%s never uses a toast for a money result (U8)', (path) => {
    const source = readFileSync(new URL(path, import.meta.url), 'utf8');
    expect(source).not.toMatch(/useToast|ToastProvider/);
  });
});
