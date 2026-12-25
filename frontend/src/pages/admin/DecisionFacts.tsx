import type { ReactNode } from 'react';

export interface DecisionFact {
  term: string;
  value: ReactNode;
}

/**
 * The facts a confirmation repeats, so the officer sees what they are deciding without scrolling
 * back (spec 06 R21). Values come from the loaded detail; a missing value shows as "—".
 */
export function DecisionFacts({ facts, label }: { facts: DecisionFact[]; label: string }) {
  return (
    <dl aria-label={label} className="space-y-1 text-sm">
      {facts.map((fact) => (
        <div key={fact.term} className="grid gap-1 sm:grid-cols-3">
          <dt className="font-medium">{fact.term}</dt>
          <dd className="break-words sm:col-span-2">{fact.value ?? '—'}</dd>
        </div>
      ))}
    </dl>
  );
}
