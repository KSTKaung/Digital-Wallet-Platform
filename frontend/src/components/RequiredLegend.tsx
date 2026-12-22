/**
 * "Fields marked * are required." for the top of a form. Give the form `aria-describedby={id}` so
 * the legend is read with the form. Unlike the star in Field.tsx (aria-hidden, the control carries
 * `required`), the star here is part of the sentence and stays readable, so the text is complete.
 */
export function RequiredLegend({ id }: { id: string }) {
  return (
    <p id={id} className="text-sm text-slate-600">
      Fields marked <span className="font-medium text-danger-700">*</span> are required.
    </p>
  );
}
