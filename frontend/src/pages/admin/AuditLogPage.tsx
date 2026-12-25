import {
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type FormEvent,
} from 'react';
import { Link } from 'react-router';
import { useAuth } from '../../auth/authContext';
import {
  AUDIT_ACTION_GROUPS,
  auditActionOptionLabel,
  listAuditLogs,
  type AuditLogEntry,
  type AuditLogPage as AuditLogPageData,
  type AuditRole,
} from '../../api/auditLogs';
import { STAFF_ERROR_OVERRIDES } from '../../api/errorMessages';
import { ApiError } from '../../api/http';
import { BangkokTime } from '../../components/BangkokTime';
import { Button } from '../../components/Button';
import { Card } from '../../components/Card';
import { CopyButton } from '../../components/CopyButton';
import { EmptyState } from '../../components/EmptyState';
import { LoadErrorNotice } from '../../components/ErrorNotice';
import { useFocusFirstInvalid, useFocusOn } from '../../components/formHooks';
import { Pager } from '../../components/Pager';
import { RefreshFailed } from '../../components/RefreshFailed';
import { RequiredLegend } from '../../components/RequiredLegend';
import { SelectField } from '../../components/SelectField';
import { LoadingSkeleton } from '../../components/Skeleton';
import { StatusChip } from '../../components/StatusChip';
import { TextField } from '../../components/TextField';
import { LINK_CLASSES } from '../../components/SubmitButton';
import { useRateLimitWait } from '../../components/useRateLimitWait';
import { auditResourceLink } from './auditLinks';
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
  /** Changes on every Apply (a new search); a Refresh keeps it, so the rows stay on screen. */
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

/** What the read in flight is for: Apply and Refresh say so on their buttons. */
type Busy = 'load' | 'apply' | 'refresh';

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

  const [draft, setDraft] = useState<AuditDraft>(initialDraft);
  const [errors, setErrors] = useState<AuditDraftErrors>({});
  const [applied, setApplied] = useState<Applied>(() => initialApplied(initialDraft()));
  const [page, setPage] = useState(1);
  const [moved, setMoved] = useState(false);
  const formRef = useRef<HTMLFormElement>(null);
  // The first field in error, in form order, in the commit that marks it.
  const focusFirstInvalid = useFocusFirstInvalid(formRef);
  const legendId = useId();
  // Every successful read is audited (AUDIT_LOG_READ), so no second read starts while one is in
  // flight (spec 06 R26). The ref blocks a second click before the re-render disables the button.
  const [busy, setBusyState] = useState<Busy | null>('load');
  const busyRef = useRef<Busy | null>('load');
  const setBusy = useCallback((next: Busy | null) => {
    busyRef.current = next;
    setBusyState(next);
  }, []);
  // A 429 with Retry-After holds Apply and Refresh for that long (spec 06 R7).
  const wait = useRateLimitWait();
  const startWait = wait.startFrom;
  const onSettled = useCallback(
    (error?: unknown) => {
      setBusy(null);
      if (error !== undefined) {
        startWait(error);
      }
    },
    [setBusy, startWait],
  );
  // A browser moves the focus off a button that becomes disabled (Chromium sends it to the body),
  // so the button that started a read gets it back once the read has settled.
  const returnFocus = useRef<HTMLElement | null>(null);
  function rememberFocus() {
    const active = document.activeElement;
    returnFocus.current = active instanceof HTMLButtonElement ? active : null;
  }
  useLayoutEffect(() => {
    const target = returnFocus.current;
    // During a rate-limit wait the button stays disabled, so the focus waits for its end (R7).
    if (busy !== null || wait.waiting || !target) {
      return;
    }
    returnFocus.current = null;
    const active = document.activeElement;
    if (target.isConnected && (active === null || active === document.body)) {
      target.focus();
    }
  }, [busy, wait.waiting]);

  function update<K extends keyof AuditDraft>(key: K, value: AuditDraft[K]) {
    setDraft((current) => ({ ...current, [key]: value }));
  }

  function apply(event: FormEvent) {
    event.preventDefault();
    if (busyRef.current !== null || wait.waiting) {
      return;
    }
    const checked = validateAuditDraft(draft);
    if (!checked.ok) {
      setErrors(checked.errors);
      focusFirstInvalid();
      return;
    }
    setErrors({});
    setMoved(false);
    setPage(1);
    rememberFocus();
    setBusy('apply');
    setApplied((current) => search(current.seq + 1, checked.filters));
  }

  function refresh() {
    if (busyRef.current !== null || wait.waiting) {
      return;
    }
    rememberFocus();
    setBusy('refresh');
    // The same search with a new `to` (the end of the To day, capped at now).
    setApplied((current) => search(current.seq, { ...current.filters, to: current.rangeTo }));
  }

  // Plain labels in groups, the code in brackets; the value sent is the code (B12-Q5).
  const actionGroups = AUDIT_ACTION_GROUPS[role].map((group) => ({
    label: group.label,
    options: group.actions.map((action) => ({
      value: action,
      label: auditActionOptionLabel(action),
    })),
  }));

  return (
    <section aria-labelledby="audit-log-heading" className="space-y-4">
      <h1 id="audit-log-heading" className="text-xl font-semibold">
        Audit log
      </h1>
      <p className="text-sm text-slate-700">
        A read-only record of the actions in your area, newest first. Days are Bangkok calendar
        days. Reading the log is itself recorded.
      </p>
      <Card as="div">
        <form
          ref={formRef}
          onSubmit={apply}
          noValidate
          aria-label="Audit log filters"
          aria-describedby={legendId}
          className="space-y-4"
        >
          <RequiredLegend id={legendId} />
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
              options={[{ value: '', label: 'All actions' }]}
              groups={actionGroups}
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
          <Button
            type="submit"
            busy={busy === 'apply'}
            busyText="Applying…"
            disabled={(busy !== null && busy !== 'apply') || wait.waiting}
          >
            {wait.label('Apply')}
          </Button>
        </form>
      </Card>
      <AuditResults
        key={`${applied.seq}-${page}`}
        filters={applied.filters}
        busy={busy}
        // The linked screens are the compliance officer's (U18).
        links={role === 'COMPLIANCE_OFFICER'}
        waitLabel={wait.waiting ? wait.label : null}
        onRefresh={refresh}
        onSettled={onSettled}
        page={page}
        focusHeading={moved}
        onPage={(next) => {
          if (busyRef.current !== null) {
            return;
          }
          setBusy('load');
          setMoved(true);
          setPage(next);
        }}
      />
    </section>
  );
}

type ResultsState =
  | { kind: 'loading' }
  | { kind: 'error'; error: unknown }
  | { kind: 'loaded'; data: AuditLogPageData };

/**
 * One search and page. A Refresh passes new `filters` (a new `to`) to the same instance, so the
 * rows stay on screen and a failed Refresh keeps them with RefreshFailed (spec 06 R27); a new search
 * or page remounts it.
 */
function AuditResults({
  filters,
  busy,
  page,
  focusHeading,
  links,
  waitLabel,
  onPage,
  onRefresh,
  onSettled,
}: {
  filters: AuditFilters;
  busy: Busy | null;
  /** While a rate-limit wait runs: the "Wait N s" label for Refresh and Try again; otherwise null. */
  waitLabel: ((text: string) => string) | null;
  page: number;
  focusHeading: boolean;
  /** Whether a row links to the screen of its resource (U18). */
  links: boolean;
  onPage: (page: number) => void;
  onRefresh: () => void;
  /** Called when a read has answered (with no argument) or failed (with the error). */
  onSettled: (error?: unknown) => void;
}) {
  const [state, setState] = useState<ResultsState>({ kind: 'loading' });
  const [refreshError, setRefreshError] = useState<{ error: unknown } | null>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const hasData = useRef(false);
  const settled = useRef(onSettled);
  useLayoutEffect(() => {
    settled.current = onSettled;
  }, [onSettled]);
  useFocusOn(headingRef, focusHeading);

  useEffect(() => {
    const controller = new AbortController();
    listAuditLogs({ ...filters, page: page - 1 }, controller.signal)
      .then((data) => {
        if (controller.signal.aborted) {
          return;
        }
        hasData.current = true;
        setState({ kind: 'loaded', data });
        setRefreshError(null);
        settled.current();
      })
      .catch((error: unknown) => {
        if (controller.signal.aborted) {
          return;
        }
        if (hasData.current) {
          setRefreshError({ error });
        } else {
          setState({ kind: 'error', error });
        }
        settled.current(error);
      });
    return () => controller.abort();
  }, [filters, page]);

  return (
    <Card aria-labelledby="audit-results-heading" className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2
          id="audit-results-heading"
          ref={headingRef}
          tabIndex={-1}
          className="text-lg font-semibold text-slate-900 focus:outline-none"
        >
          Entries, page {page}
        </h2>
        {state.kind === 'loaded' && (
          <Button
            variant="secondary"
            size="sm"
            onClick={onRefresh}
            busy={busy === 'refresh'}
            busyText="Refreshing…"
            disabled={(busy !== null && busy !== 'refresh') || waitLabel !== null}
          >
            {waitLabel ? waitLabel('Refresh') : 'Refresh'}
          </Button>
        )}
      </div>
      {state.kind === 'loading' && <LoadingSkeleton label="Loading audit entries…" />}
      {state.kind === 'error' && (
        <LoadErrorNotice error={state.error} overrides={STAFF_ERROR_OVERRIDES}>
          {/* The same filters would be refused again; only a changed search can help. */}
          {!isValidationError(state.error) && (
            <Button
              variant="secondary"
              size="sm"
              onClick={onRefresh}
              busy={busy === 'refresh'}
              busyText="Trying again…"
              disabled={waitLabel !== null}
              className="mt-2"
            >
              {waitLabel ? waitLabel('Try again') : 'Try again'}
            </Button>
          )}
        </LoadErrorNotice>
      )}
      {state.kind === 'loaded' && (
        <>
          {refreshError && (
            <RefreshFailed
              error={refreshError.error}
              what="audit entries"
              overrides={STAFF_ERROR_OVERRIDES}
            />
          )}
          <AuditTable items={state.data.items} page={page} onPage={onPage} links={links} />
          <Pager
            label="Audit log pages"
            page={page}
            totalPages={state.data.page.totalPages}
            onPage={onPage}
            disabled={busy !== null}
          />
        </>
      )}
    </Card>
  );
}

function AuditTable({
  items,
  page,
  onPage,
  links,
}: {
  items: AuditLogEntry[];
  page: number;
  onPage: (page: number) => void;
  links: boolean;
}) {
  if (items.length === 0) {
    return (
      <EmptyState
        title={page > 1 ? 'There are no entries on this page.' : 'No audit entries in this range.'}
        description={
          page > 1
            ? 'Entries can move to earlier pages while you page through them.'
            : 'Try another range or other filters.'
        }
        action={
          page > 1 ? (
            <Button variant="secondary" size="sm" onClick={() => onPage(1)}>
              Go to the first page
            </Button>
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
          <tr className="border-b border-slate-300 text-slate-600">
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
          {items.map((item) => {
            const link = links ? auditResourceLink(item) : null;
            return (
              <tr key={item.id} className="border-b border-slate-200 align-top last:border-0">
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
                  {/* Copy for the Resource ID filter or a ticket (spec 06 R19). */}
                  <CopyButton value={item.resourceId} label="resource ID" />
                  {link && (
                    <div>
                      <Link to={link.to} className={`text-sm ${LINK_CLASSES}`}>
                        {link.label}
                      </Link>
                    </div>
                  )}
                </td>
                <td className="py-2">
                  <div className="font-mono text-xs break-all">{item.correlationId ?? '—'}</div>
                  <CopyButton value={item.correlationId} label="correlation ID" />
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

function isValidationError(error: unknown): boolean {
  return error instanceof ApiError && error.errorCode === 'VALIDATION_ERROR';
}
