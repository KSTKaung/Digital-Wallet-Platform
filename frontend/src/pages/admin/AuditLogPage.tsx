import { useEffect, useRef, useState, type FormEvent } from 'react';
import { useAuth } from '../../auth/authContext';
import {
  auditActionsFor,
  listAuditLogs,
  type AuditLogEntry,
  type AuditLogPage as AuditLogPageData,
  type AuditRole,
} from '../../api/auditLogs';
import { STAFF_ERROR_OVERRIDES } from '../../api/errorMessages';
import { ApiError } from '../../api/http';
import { BangkokTime } from '../../components/BangkokTime';
import { EmptyState } from '../../components/EmptyState';
import { LoadErrorNotice } from '../../components/ErrorNotice';
import { useFocusOn } from '../../components/formHooks';
import { Pager } from '../../components/Pager';
import { SelectField } from '../../components/SelectField';
import { LoadingSkeleton } from '../../components/Skeleton';
import { StatusChip } from '../../components/StatusChip';
import { SECONDARY_BUTTON_CLASSES, SubmitButton } from '../../components/SubmitButton';
import { TextField } from '../../components/TextField';
import { bangkokToday } from '../../format/dateTime';
import {
  actorTypeLabel,
  auditResultLabel,
  auditResultTone,
  cappedTo,
  RESULT_OPTIONS,
  validateAuditDraft,
  type AuditDraft,
  type AuditDraftErrors,
  type AuditFilters,
} from './auditLogText';

function initialDraft(): AuditDraft {
  const today = bangkokToday();
  return {
    from: today,
    to: today,
    action: '',
    resource: '',
    resourceId: '',
    actorId: '',
    result: '',
  };
}

interface Applied {
  /** Changes on every search and reload, so applying the same filters again reloads. */
  seq: number;
  /** The end of the To day (before capping), kept to recompute `filters.to` on a reload. */
  rangeTo: string;
  /** Sent for every page of this search; `to` is fixed when the search starts. */
  filters: AuditFilters;
}

function search(seq: number, filters: AuditFilters): Applied {
  const rangeTo = filters.to ?? '';
  return { seq, rangeTo, filters: { ...filters, to: cappedTo(filters.from, rangeTo, new Date()) } };
}

function initialApplied(draft: AuditDraft): Applied {
  const checked = validateAuditDraft(draft);
  // Today to today is always valid; anything else is a programming error.
  if (!checked.ok) {
    throw new Error('The default audit range must be valid');
  }
  return search(0, checked.filters);
}

/**
 * `/admin/audit-log` (ADMIN and COMPLIANCE_OFFICER): the audit entries of the role's category in a
 * Bangkok day range, newest first (doc 02 §2.7; MVP-ADR-28). Read-only. Filters and page stay in
 * the page's state, not the URL (an actor or resource id is not something to keep in a link).
 * Every successful read is itself audited by the server, so the list is refreshed by the Apply and
 * Refresh buttons only, never on window focus or by polling.
 */
export function AuditLogPage() {
  const { hasRole } = useAuth();
  const role: AuditRole = hasRole('ADMIN') ? 'ADMIN' : 'COMPLIANCE_OFFICER';
  const actions = auditActionsFor(role);

  const [draft, setDraft] = useState<AuditDraft>(initialDraft);
  const [errors, setErrors] = useState<AuditDraftErrors>({});
  const [applied, setApplied] = useState<Applied>(() => initialApplied(initialDraft()));
  const [page, setPage] = useState(1);
  const [moved, setMoved] = useState(false);
  const formRef = useRef<HTMLFormElement>(null);

  function update<K extends keyof AuditDraft>(key: K, value: AuditDraft[K]) {
    setDraft((current) => ({ ...current, [key]: value }));
  }

  function apply(event: FormEvent) {
    event.preventDefault();
    const checked = validateAuditDraft(draft);
    if (!checked.ok) {
      setErrors(checked.errors);
      // Focus the first field in error, in form order.
      queueMicrotask(() =>
        formRef.current?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus(),
      );
      return;
    }
    setErrors({});
    setMoved(false);
    setPage(1);
    setApplied((current) => search(current.seq + 1, checked.filters));
  }

  const actionOptions = [
    { value: '', label: 'All actions' },
    ...actions.map((action) => ({ value: action, label: action })),
  ];

  return (
    <section aria-labelledby="audit-log-heading" className="space-y-4">
      <h1 id="audit-log-heading" className="text-xl font-semibold">
        Audit log
      </h1>
      <p className="text-sm text-slate-700 dark:text-slate-300">
        A read-only record of the actions in your area, newest first. Days are Bangkok calendar
        days. Reading the log is itself recorded.
      </p>
      <form
        ref={formRef}
        onSubmit={apply}
        noValidate
        aria-label="Audit log filters"
        className="space-y-4"
      >
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <TextField
            label="From"
            name="from"
            type="date"
            autoComplete="off"
            required
            value={draft.from}
            onChange={(value) => update('from', value)}
            error={errors.from}
          />
          <TextField
            label="To"
            name="to"
            type="date"
            autoComplete="off"
            required
            value={draft.to}
            onChange={(value) => update('to', value)}
            error={errors.to}
            hint="Up to 31 days, From and To included."
          />
          <SelectField
            label="Action"
            name="action"
            value={draft.action}
            onChange={(value) => update('action', value)}
            options={actionOptions}
          />
          <TextField
            label="Resource"
            name="resource"
            autoComplete="off"
            maxLength={60}
            value={draft.resource}
            onChange={(value) => update('resource', value)}
            error={errors.resource}
            hint="Optional, for example WALLET."
          />
          <TextField
            label="Resource ID"
            name="resourceId"
            autoComplete="off"
            value={draft.resourceId}
            onChange={(value) => update('resourceId', value)}
            error={errors.resourceId}
            hint="Optional, a UUID."
          />
          <TextField
            label="Actor ID"
            name="actorId"
            autoComplete="off"
            value={draft.actorId}
            onChange={(value) => update('actorId', value)}
            error={errors.actorId}
            hint="Optional, a UUID."
          />
          <SelectField
            label="Outcome"
            name="result"
            value={draft.result}
            onChange={(value) => update('result', value)}
            options={RESULT_OPTIONS}
          />
        </div>
        <SubmitButton busy={false} busyText="Applying…">
          Apply
        </SubmitButton>
      </form>
      <AuditResults
        key={`${applied.seq}-${page}`}
        filters={applied.filters}
        onRefresh={() =>
          setApplied((current) =>
            search(current.seq + 1, { ...current.filters, to: current.rangeTo }),
          )
        }
        page={page}
        focusHeading={moved}
        onPage={(next) => {
          setMoved(true);
          setPage(next);
        }}
      />
    </section>
  );
}

function AuditResults({
  filters,
  page,
  focusHeading,
  onPage,
  onRefresh,
}: {
  onRefresh: () => void;
  filters: AuditFilters;
  page: number;
  focusHeading: boolean;
  onPage: (page: number) => void;
}) {
  const [state, setState] = useState<
    | { kind: 'loading' }
    | { kind: 'error'; error: unknown }
    | { kind: 'loaded'; data: AuditLogPageData }
  >({ kind: 'loading' });
  const headingRef = useRef<HTMLHeadingElement>(null);
  useFocusOn(headingRef, focusHeading);

  useEffect(() => {
    const controller = new AbortController();
    listAuditLogs({ ...filters, page: page - 1 }, controller.signal)
      .then((data) => {
        if (!controller.signal.aborted) {
          setState({ kind: 'loaded', data });
        }
      })
      .catch((error: unknown) => {
        if (!controller.signal.aborted) {
          setState({ kind: 'error', error });
        }
      });
    return () => controller.abort();
  }, [filters, page]);

  return (
    <section aria-labelledby="audit-results-heading" className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2
          id="audit-results-heading"
          ref={headingRef}
          tabIndex={-1}
          className="text-lg font-medium focus:outline-none"
        >
          Entries, page {page}
        </h2>
        {state.kind === 'loaded' && (
          <button type="button" onClick={onRefresh} className={SECONDARY_BUTTON_CLASSES}>
            Refresh
          </button>
        )}
      </div>
      {state.kind === 'loading' && <LoadingSkeleton label="Loading audit entries…" />}
      {state.kind === 'error' && (
        <LoadErrorNotice error={state.error} overrides={STAFF_ERROR_OVERRIDES}>
          {/* The same filters would be refused again; only a changed search can help. */}
          {!isValidationError(state.error) && (
            <button
              type="button"
              onClick={onRefresh}
              className={`${SECONDARY_BUTTON_CLASSES} mt-2`}
            >
              Try again
            </button>
          )}
        </LoadErrorNotice>
      )}
      {state.kind === 'loaded' && (
        <>
          <AuditTable items={state.data.items} page={page} onPage={onPage} />
          <Pager
            label="Audit log pages"
            page={page}
            totalPages={state.data.page.totalPages}
            onPage={onPage}
          />
        </>
      )}
    </section>
  );
}

function AuditTable({
  items,
  page,
  onPage,
}: {
  items: AuditLogEntry[];
  page: number;
  onPage: (page: number) => void;
}) {
  if (items.length === 0) {
    return (
      <EmptyState
        title="No audit entries in this range."
        description={
          page > 1 ? 'There are no entries on this page.' : 'Try another range or other filters.'
        }
        action={
          page > 1 ? (
            <button type="button" onClick={() => onPage(1)} className={SECONDARY_BUTTON_CLASSES}>
              Go to the first page
            </button>
          ) : undefined
        }
      />
    );
  }
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-left text-sm">
        <caption className="sr-only">Audit entries, newest first</caption>
        <thead>
          <tr className="border-b border-slate-300 dark:border-slate-600">
            <th scope="col" className="py-2 pr-4 font-medium">
              Time
            </th>
            <th scope="col" className="py-2 pr-4 font-medium">
              Action
            </th>
            <th scope="col" className="py-2 pr-4 font-medium">
              Outcome
            </th>
            <th scope="col" className="py-2 pr-4 font-medium">
              Actor
            </th>
            <th scope="col" className="py-2 pr-4 font-medium">
              Resource
            </th>
            <th scope="col" className="py-2 font-medium">
              Correlation ID
            </th>
          </tr>
        </thead>
        <tbody>
          {items.map((item) => (
            <tr
              key={item.id}
              className="border-b border-slate-200 align-top last:border-0 dark:border-slate-700"
            >
              <td className="py-2 pr-4 whitespace-nowrap">
                <BangkokTime value={item.occurredAt} />
              </td>
              <td className="py-2 pr-4 font-mono text-xs break-all">{item.action}</td>
              <td className="py-2 pr-4">
                <StatusChip tone={auditResultTone(item.result)}>
                  {auditResultLabel(item.result)}
                </StatusChip>
              </td>
              <td className="py-2 pr-4">
                <div>{actorTypeLabel(item.actorType)}</div>
                <div className="font-mono text-xs break-all">{item.actorId ?? '—'}</div>
              </td>
              <td className="py-2 pr-4">
                <div className="font-mono text-xs break-all">{item.resource}</div>
                <div className="font-mono text-xs break-all">{item.resourceId ?? '—'}</div>
              </td>
              <td className="py-2 font-mono text-xs break-all">{item.correlationId ?? '—'}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function isValidationError(error: unknown): boolean {
  return error instanceof ApiError && error.errorCode === 'VALIDATION_ERROR';
}
