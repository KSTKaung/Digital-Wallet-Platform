// @vitest-environment node
import { describe, expect, it } from 'vitest';

// The ECMA-262 side of openapi/pattern-examples.json (documentations/08 §4T, P19-Q2): every
// pattern the contract publishes compiles with the u flag, and each request pattern accepts and
// refuses the shared examples exactly as the server's @Pattern rules do (OpenApiAccuracyIT checks
// the Java side). Read with Node's fs, as tokens.test.ts does (the project has no @types/node).
const FS = 'node:fs';
const { readFileSync } = (await import(/* @vite-ignore */ FS)) as {
  readFileSync: (path: URL, encoding: string) => string;
};

type Json = null | boolean | number | string | Json[] | { [key: string]: Json };

const document = JSON.parse(
  readFileSync(new URL('../../../openapi/openapi.json', import.meta.url), 'utf8'),
) as Json;
const examples = JSON.parse(
  readFileSync(new URL('../../../openapi/pattern-examples.json', import.meta.url), 'utf8'),
) as { fields: Record<string, { accept: string[]; refuse: string[] }> };

function patterns(node: Json, found: string[] = []): string[] {
  if (Array.isArray(node)) {
    node.forEach((element) => patterns(element, found));
  } else if (node !== null && typeof node === 'object') {
    for (const [key, value] of Object.entries(node)) {
      if (key === 'pattern' && typeof value === 'string') {
        found.push(value);
      } else {
        patterns(value, found);
      }
    }
  }
  return found;
}

function publishedPattern(field: string): string {
  const [schema, property] = field.split('.') as [string, string];
  const schemas = (document as { components: { schemas: Record<string, Json> } }).components
    .schemas;
  const value = (schemas[schema] as { properties: Record<string, { pattern?: string }> })
    .properties[property]?.pattern;
  if (value === undefined) {
    throw new Error(`${field} has no published pattern`);
  }
  return value;
}

describe('the published patterns', () => {
  it('compile as anchored ECMA-262 expressions with the u flag', () => {
    const all = patterns(document);
    expect(all.length).toBeGreaterThan(25);
    for (const pattern of all) {
      expect(() => new RegExp(pattern, 'u'), pattern).not.toThrow();
      expect(pattern.startsWith('^') && pattern.endsWith('$'), pattern).toBe(true);
    }
  });

  it.each(Object.entries(examples.fields))(
    '%s accepts and refuses the shared examples',
    (field, { accept, refuse }) => {
      const pattern = new RegExp(publishedPattern(field), 'u');
      for (const value of accept) {
        expect(pattern.test(value), `${field} accepts ${JSON.stringify(value)}`).toBe(true);
      }
      for (const value of refuse) {
        expect(pattern.test(value), `${field} refuses ${JSON.stringify(value)}`).toBe(false);
      }
    },
  );
});
