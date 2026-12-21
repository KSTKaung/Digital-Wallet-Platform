import { describe, expect, it } from 'vitest';
import { INVESTIGATION_OUTCOME_MAX_LENGTH } from '../../api/investigations';
import { outcomeError } from './investigationText';

// The browser applies the server's TextRules.requireReason rules to the outcome (MVP-ADR-24 Q13
// amendment), so the officer learns of a refused text before the confirmation.
describe('outcomeError (TextRules.requireReason)', () => {
  it.each([
    ['empty', '', 'Enter an outcome.'],
    ['blank', '   \t ', 'Enter an outcome.'],
    [
      'a line break inside',
      'First line\nsecond line',
      'Outcome must be on one line, without line breaks.',
    ],
    [
      'a format character',
      'Closed​now',
      'Outcome must not contain control characters or invisible formatting characters.',
    ],
    [
      '501 code points',
      'a'.repeat(INVESTIGATION_OUTCOME_MAX_LENGTH + 1),
      'Outcome must have at most 500 characters.',
    ],
    ['no letter or digit', '-- ...', 'Outcome must contain a letter or a digit.'],
  ])('refuses %s', (_case, outcome, message) => {
    expect(outcomeError(outcome)).toBe(message);
  });

  it.each([
    ['a plain outcome', 'No fraud found; customer contacted.'],
    ['exactly 500 code points', 'a'.repeat(INVESTIGATION_OUTCOME_MAX_LENGTH)],
    // The server strips the ends before counting, so these are accepted.
    ['500 code points and a trailing space', `${'a'.repeat(INVESTIGATION_OUTCOME_MAX_LENGTH)} `],
    [
      '500 code points and a trailing line break',
      `${'a'.repeat(INVESTIGATION_OUTCOME_MAX_LENGTH)}\n`,
    ],
    // Code points, not UTF-16 units: 300 emoji are 600 units but 300 characters.
    ['300 emoji and a digit', `${'😀'.repeat(300)}1`],
  ])('accepts %s', (_case, outcome) => {
    expect(outcomeError(outcome)).toBeUndefined();
  });
});
