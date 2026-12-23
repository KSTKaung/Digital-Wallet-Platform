// Country display for ISO 3166-1 alpha-2 codes, from the browser's own Intl data (no list is
// shipped). The server checks the code against its ISO list (CustomerProfileRules).

/** "TH" → "Thailand (TH)" where the browser knows the name; the code itself otherwise. */
export function countryName(code: string | null | undefined): string | undefined {
  if (!code) {
    return undefined;
  }
  try {
    const name = new Intl.DisplayNames(['en'], { type: 'region' }).of(code);
    return name && name !== code ? `${name} (${code})` : code;
  } catch {
    return code;
  }
}

/**
 * The browser's name for what the customer typed, "Thailand (TH)", or '' while the trimmed,
 * upper-cased value is not 2 letters or the browser does not know the code. Display only: the
 * server checks the code against its own ISO list.
 */
export function typedCountryName(typed: string): string {
  const code = typed.trim().toUpperCase();
  if (!/^[A-Z]{2}$/.test(code)) {
    return '';
  }
  const name = countryName(code);
  // countryName returns the bare code when Intl has no name; "Unknown Region" is Intl's ZZ.
  return name === undefined || name === code || name.startsWith('Unknown') ? '' : name;
}
