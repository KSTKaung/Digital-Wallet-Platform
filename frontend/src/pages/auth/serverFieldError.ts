import { describeError, validationErrorField } from '../../api/errorMessages';

/**
 * When `caught` is a server VALIDATION_ERROR that names one of the form's fields, returns that
 * form field and the described message so the page can mark the field instead of the top notice.
 * `fields` maps the request field name to the form field (e.g. `identifier` to `email`). Any other
 * error (401, INVALID_OTP, 429, network...) returns undefined.
 */
export function serverFieldError<F extends string>(
  caught: unknown,
  fields: Readonly<Record<string, F>>,
): { field: F; message: string } | undefined {
  const named = validationErrorField(caught);
  if (named === undefined || !Object.prototype.hasOwnProperty.call(fields, named)) {
    return undefined;
  }
  return { field: fields[named]!, message: describeError(caught).message };
}
