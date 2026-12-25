import { useEffect, useId, useRef, useState, type FormEvent } from 'react';
import { ApiError } from '../../api/client';
import {
  describeError,
  STAFF_ERROR_OVERRIDES,
  validationErrorField,
  type DescribedError,
} from '../../api/errorMessages';
import {
  closeInvestigation,
  INVESTIGATION_OUTCOME_MAX_LENGTH,
  type InvestigationDetail,
} from '../../api/investigations';
import { Button } from '../../components/Button';
import { Card } from '../../components/Card';
import { ConfirmDialog } from '../../components/ConfirmDialog';
import { useFocusFirstInvalid, useSubmitGuard } from '../../components/formHooks';
import { RequiredLegend } from '../../components/RequiredLegend';
import { TextAreaField } from '../../components/TextAreaField';
import { UnsavedChangesGuard } from '../../components/UnsavedChangesGuard';
import { useRateLimitWait } from '../../components/useRateLimitWait';
import { CLOSE_INVESTIGATION_WARNING, OUTCOME_HINT, outcomeError } from './investigationText';
import { reasonTextLength } from './transferReviewText';

/**
 * Closes an `OPEN` investigation with the officer's staff-only outcome (doc 02 §2.7). The browser
 * checks only that the outcome is not blank and not too long; a `400` naming `outcome` is shown on
 * the field. Sending is confirmed in a dialog first, and its confirm button is guarded against a
 * double click. No Idempotency-Key: a repeat finds the investigation closed and gets `409`. Nothing
 * is claimed until the server answers: `200` hands the closed detail to `onClosed`; `409
 * INVALID_INVESTIGATION_STATE` (closed meanwhile) goes to `onRefused`, `404` to `onNotFound`.
 */
export function InvestigationClose({
  investigationId,
  onClosed,
  onRefused,
  onNotFound,
}: {
  investigationId: string;
  onClosed: (detail: InvestigationDetail) => void;
  onRefused: (error: DescribedError) => void;
  onNotFound: () => void;
}) {
  const [outcome, setOutcome] = useState('');
  const [fieldError, setFieldError] = useState<string | undefined>(undefined);
  const [confirming, setConfirming] = useState(false);
  const [dialogError, setDialogError] = useState<DescribedError | null>(null);
  const { busy, run } = useSubmitGuard();
  const wait = useRateLimitWait();
  const formRef = useRef<HTMLFormElement>(null);
  const focusFirstInvalid = useFocusFirstInvalid(formRef);
  const fieldRef = useRef<HTMLTextAreaElement>(null);
  const [refocusField, setRefocusField] = useState(0);
  const legendId = useId();

  // After a server field error the dialog closes and hands focus back to the button that opened
  // it (the dialog's own cleanup). This parent effect runs after that, so the field gets focus last.
  useEffect(() => {
    if (refocusField > 0) {
      fieldRef.current?.focus();
    }
  }, [refocusField]);

  const onReview = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const error = outcomeError(outcome);
    setFieldError(error);
    setDialogError(null);
    if (error) {
      focusFirstInvalid();
      return;
    }
    setConfirming(true);
  };

  const cancel = () => {
    if (!busy) {
      setConfirming(false);
      setDialogError(null);
    }
  };

  const handleError = (caught: unknown) => {
    if (caught instanceof ApiError && caught.errorCode === 'INVALID_INVESTIGATION_STATE') {
      setConfirming(false);
      onRefused(describeError(caught, STAFF_ERROR_OVERRIDES));
      return;
    }
    if (caught instanceof ApiError && caught.status === 404) {
      setConfirming(false);
      onNotFound();
      return;
    }
    if (validationErrorField(caught) === 'outcome') {
      setConfirming(false);
      setFieldError(describeError(caught).message);
      setRefocusField((n) => n + 1);
      return;
    }
    wait.startFrom(caught);
    setDialogError(describeError(caught, STAFF_ERROR_OVERRIDES));
  };

  const confirm = () =>
    void run(async () => {
      setDialogError(null);
      try {
        const result = await closeInvestigation(investigationId, outcome);
        setConfirming(false);
        onClosed(result);
      } catch (caught) {
        handleError(caught);
      }
    });

  return (
    <Card
      as="section"
      tone="warning"
      aria-labelledby="investigation-close-heading"
      className="space-y-3"
    >
      <h2 id="investigation-close-heading" className="text-lg font-semibold text-slate-900">
        Close this investigation
      </h2>
      <form
        ref={formRef}
        noValidate
        onSubmit={onReview}
        aria-labelledby="investigation-close-heading"
        aria-describedby={legendId}
        className="space-y-3"
      >
        <RequiredLegend id={legendId} />
        <TextAreaField
          ref={fieldRef}
          label="Outcome"
          name="outcome"
          value={outcome}
          onChange={setOutcome}
          hint={OUTCOME_HINT}
          error={fieldError}
          required
          singleLine
          counter={{ max: INVESTIGATION_OUTCOME_MAX_LENGTH, count: reasonTextLength }}
        />
        <Button type="submit" disabled={confirming}>
          Close investigation
        </Button>
      </form>
      <UnsavedChangesGuard dirty={outcome.trim() !== ''} />
      <ConfirmDialog
        open={confirming}
        title="Close this investigation?"
        confirmLabel={wait.label('Yes, close it')}
        confirmDisabled={wait.waiting}
        busyText="Closing…"
        busy={busy}
        error={dialogError}
        onConfirm={confirm}
        onCancel={cancel}
      >
        <p>{CLOSE_INVESTIGATION_WARNING}</p>
        <figure className="mt-2 space-y-1">
          <figcaption className="font-medium">Your outcome (staff only)</figcaption>
          <blockquote className="rounded-md border border-slate-300 bg-white p-3 break-words whitespace-pre-wrap text-slate-900">
            {outcome}
          </blockquote>
        </figure>
      </ConfirmDialog>
    </Card>
  );
}
