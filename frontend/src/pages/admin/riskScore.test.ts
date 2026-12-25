import { describe, expect, it } from 'vitest';
import { formatRiskScore } from './riskScore';

describe('formatRiskScore (spec 06 R23)', () => {
  it.each([
    [62, '62 / 100'],
    [0, '0 / 100'],
    [100, '100 / 100'],
    [null, '—'],
    [undefined, '—'],
  ])('shows %s as %s', (score, text) => {
    expect(formatRiskScore(score)).toBe(text);
  });
});
