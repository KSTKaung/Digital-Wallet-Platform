import { describe, expect, it } from 'vitest';
import { emailCertainlyInvalid } from './searchEmail';

// Every expectation below was checked against Hibernate Validator 9.1.5's EmailValidator (the
// server's @Email), run on the same strings on 2026-12-25 (UI-B11). "valid" means @Email accepts
// it, so the browser must let it through.
const LOCAL_64 = 'a'.repeat(64);
const LABEL_63 = 'a'.repeat(63);

describe('emailCertainlyInvalid (spec 06 R28, UI-B11 B11-Q6)', () => {
  it.each([
    'a@b.co',
    'user@localhost',
    'user+tag@x.test',
    'a.b.c@x.test',
    '"a b"@x.test',
    '"a@b"@x.test',
    'a@[127.0.0.1]',
    'a@[IPv6:::1]',
    'a@xn--bcher-kva.example',
    'a@bücher.example',
    'ü@x.test',
    'a_b@x_y.test',
    'A@B.TEST',
    'a@b-c.test',
    'a@b--c.test',
    `${LOCAL_64}@x.test`,
    `a@${LABEL_63}.test`,
  ])('lets %s through (valid for @Email)', (email) => {
    expect(emailCertainlyInvalid(email)).toBe(false);
  });

  it.each([
    'somchai.example.com',
    'a@',
    '@b',
    'a..b@x.test',
    '.a@x.test',
    'a.@x.test',
    'a b@x.test',
    'a@b@x.test',
    'a@-x.test',
    'a@x-.test',
    'a@x..test',
    'a@.x.test',
    'a@x.test.',
    'a@x test',
    'a@x,test',
    `${LOCAL_64}a@x.test`,
    `a@${LABEL_63}a.test`,
    'a@ü..x',
    'a@ü.x.',
  ])('refuses %s (invalid for @Email)', (email) => {
    expect(emailCertainlyInvalid(email)).toBe(true);
  });

  it.each(['a"b@x.test', 'a@[1.2.3]'])(
    'leaves %s to the server (invalid for @Email, but quoted or an IP literal)',
    (email) => {
      expect(emailCertainlyInvalid(email)).toBe(false);
    },
  );
});
