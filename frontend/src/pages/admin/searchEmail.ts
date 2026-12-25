// The browser's email check for the ADMIN customer search (spec 06 R28, spec 07 X20; UI-B11
// B11-Q6). The server validates the email with Hibernate Validator's @Email (9.1.5,
// AbstractEmailValidator and DomainNameUtil) only after the attempt has been counted against the
// 10-a-minute search limit (MVP-ADR-29), so an email the browser lets through and the server
// refuses costs one search. This check refuses only what @Email certainly refuses and lets the
// server decide everything else: it must never refuse an email @Email accepts.

/**
 * @Email's local-part characters (LOCAL_PART_ATOM), case-insensitive. Java matches code points, so
 * a character outside the BMP is refused there, while this regex (no u flag) matches its two
 * surrogates and lets it through to the server: the allowed direction (UI-B11 review N3).
 */
const ATOM = "[a-z0-9!#$%&'*+/=?^_`{|}~\\u0080-\\uffff-]";
/** An unquoted local part: atoms separated by single dots (LOCAL_PART_PATTERN without quotes). */
const UNQUOTED_LOCAL_PART = new RegExp(`^${ATOM}+(?:\\.${ATOM}+)*$`, 'i');
/** @Email's ASCII domain characters (DOMAIN_CHARS_WITHOUT_DASH without the non-ASCII range). */
const DOMAIN_CHAR = "[a-z0-9!#$%&'*+/=?^_`{|}~]";
/** Labels without a leading or trailing dash, separated by single dots (DomainNameUtil.DOMAIN). */
const ASCII_DOMAIN = new RegExp(
  `^${DOMAIN_CHAR}+(?:-+${DOMAIN_CHAR}+)*(?:\\.${DOMAIN_CHAR}+(?:-+${DOMAIN_CHAR}+)*)*$`,
  'i',
);
/** MAX_LOCAL_PART_LENGTH and MAX_DOMAIN_PART_LENGTH (the domain counted after IDN.toASCII). */
const MAX_LOCAL_PART_LENGTH = 64;
const MAX_DOMAIN_LENGTH = 255;
/** IDN.toASCII, which the server runs first, refuses a label longer than 63 characters. */
const MAX_LABEL_LENGTH = 63;
// eslint-disable-next-line no-control-regex -- ASCII is exactly U+0000 to U+007F
const ASCII = /^[\u0000-\u007f]*$/;

/**
 * True when @Email certainly refuses `email` (already trimmed). Like @Email it splits at the last
 * "@". A quoted local part (`"a b"@x.test`) and an IP-literal domain (`a@[127.0.0.1]`) are left to
 * the server, and so is a non-ASCII domain except for an empty label or a trailing dot, because
 * the server checks its IDN.toASCII form, which the browser cannot reproduce exactly. A dot in the
 * domain is not required: `a@localhost` is a valid @Email.
 */
export function emailCertainlyInvalid(email: string): boolean {
  const at = email.lastIndexOf('@');
  if (at <= 0 || at === email.length - 1) {
    return true;
  }
  const local = email.slice(0, at);
  const domain = email.slice(at + 1);

  if (local.length > MAX_LOCAL_PART_LENGTH) {
    return true;
  }
  if (!local.includes('"') && !UNQUOTED_LOCAL_PART.test(local)) {
    return true;
  }

  if (domain.startsWith('[') && domain.endsWith(']')) {
    return false;
  }
  if (domain.endsWith('.') || domain.split('.').includes('')) {
    return true;
  }
  if (ASCII.test(domain)) {
    return (
      domain.length > MAX_DOMAIN_LENGTH ||
      domain.split('.').some((label) => label.length > MAX_LABEL_LENGTH) ||
      !ASCII_DOMAIN.test(domain)
    );
  }
  return false;
}
