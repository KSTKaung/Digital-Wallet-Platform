import { useCallback, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { listInvestigations, type InvestigationSummary } from '../../api/investigations';
import { STAFF_ERROR_OVERRIDES } from '../../api/errorMessages';
import { BangkokTime } from '../../components/BangkokTime';
import { useLoad, usePageParam } from '../../components/dataHooks';
import { LoadErrorNotice } from '../../components/ErrorNotice';
import { useFocusOn } from '../../components/formHooks';
import { Pager } from '../../components/Pager';
import { RefreshFailed } from '../../components/RefreshFailed';
import { SelectField } from '../../components/SelectField';
import { StatusChip } from '../../components/StatusChip';
import { LINK_CLASSES, SECONDARY_BUTTON_CLASSES } from '../../components/SubmitButton';
import { formatMoney } from '../../format/money';
import {
  DEFAULT_INVESTIGATION_FILTER,
  EMPTY_INVESTIGATIONS_MESSAGES,
  filterLabel,
  INVESTIGATION_FILTER_OPTIONS,
  investigationStatusLabel,
  investigationStatusTone,
  isInvestigationFilter,
  type InvestigationFilter,
} from './investigationText';

/**
 * The filter from `?status=` (not sensitive). A missing or unknown value is the default (Open).
 * Changing it goes back to page 1; the default has no parameter.
 */
function useFilterParam(): [InvestigationFilter, (filter: InvestigationFilter) => void] {
  const [params, setParams] = useSearchParams();
  const raw = params.get('status');
  const filter = isInvestigationFilter(raw) ? raw : DEFAULT_INVESTIGATION_FILTER;
  const setFilter = useCallback(
    (next: InvestigationFilter) =>
      setParams(next === DEFAULT_INVESTIGATION_FILTER ? {} : { status: next }),
    [setParams],
  );
  return [filter, setFilter];
}

/**
 * `/admin/investigations` (COMPLIANCE_OFFICER): investigations opened by blocked transfers, newest
 * first as the server returns them (doc 02 §2.7). Filter and page live in the URL; refreshed by a
 * button and on window focus (D7), never polled.
 */
export function InvestigationsPage() {
  const [filter, setFilter] = useFilterParam();
  const [page, setPage] = usePageParam();
  const [moved, setMoved] = useState(false);

  return (
    <section aria-labelledby="investigations-heading" className="space-y-4">
      <h1 id="investigations-heading" className="text-xl font-semibold">
        Investigations
      </h1>
      <p className="text-sm text-slate-700 dark:text-slate-300">
        The system opens an investigation when a transfer is blocked by the risk rules. The list
        opens on the open ones.
      </p>
      <div className="max-w-xs">
        <SelectField
          label="Status"
          name="status"
          value={filter}
          onChange={(next) => {
            setMoved(false);
            setFilter(next);
          }}
          options={INVESTIGATION_FILTER_OPTIONS}
        />
      </div>
      <InvestigationList
        key={`${filter}-${page}`}
        filter={filter}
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

function InvestigationList({
  filter,
  page,
  focusHeading,
  onPage,
}: {
  filter: InvestigationFilter;
  page: number;
  focusHeading: boolean;
  onPage: (page: number) => void;
}) {
  const fetcher = useCallback(
    (signal: AbortSignal) =>
      listInvestigations(
        { page: page - 1, ...(filter === 'ALL' ? {} : { status: filter }) },
        signal,
      ),
    [filter, page],
  );
  const { load, refreshing, refreshError, reload, retry } = useLoad(fetcher);
  const headingRef = useRef<HTMLHeadingElement>(null);
  useFocusOn(headingRef, focusHeading);

  return (
    <section aria-labelledby="investigations-list-heading" className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2
          id="investigations-list-heading"
          ref={headingRef}
          tabIndex={-1}
          className="text-lg font-medium focus:outline-none"
        >
          {filterLabel(filter)}, page {page}
        </h2>
        {load.kind === 'loaded' && (
          <button
            type="button"
            onClick={reload}
            disabled={refreshing}
            aria-busy={refreshing}
            className={SECONDARY_BUTTON_CLASSES}
          >
            {refreshing ? 'Refreshing…' : 'Refresh'}
          </button>
        )}
      </div>
      {load.kind === 'loading' && (
        <p role="status" className="text-sm text-slate-600 dark:text-slate-400">
          Loading investigations…
        </p>
      )}
      {load.kind === 'error' && (
        <LoadErrorNotice error={load.error} overrides={STAFF_ERROR_OVERRIDES}>
          <button type="button" onClick={retry} className={`${SECONDARY_BUTTON_CLASSES} mt-2`}>
            Try again
          </button>
        </LoadErrorNotice>
      )}
      {load.kind === 'loaded' && (
        <>
          {refreshError && (
            <RefreshFailed
              error={refreshError.error}
              what="investigations"
              overrides={STAFF_ERROR_OVERRIDES}
            />
          )}
          <InvestigationTable
            items={load.data.items ?? []}
            filter={filter}
            page={page}
            onPage={onPage}
          />
          <Pager
            label="Investigation pages"
            page={page}
            totalPages={load.data.page?.totalPages ?? 0}
            onPage={onPage}
          />
        </>
      )}
    </section>
  );
}

function InvestigationTable({
  items,
  filter,
  page,
  onPage,
}: {
  items: InvestigationSummary[];
  filter: InvestigationFilter;
  page: number;
  onPage: (page: number) => void;
}) {
  if (items.length === 0) {
    return page > 1 ? (
      <div className="space-y-2">
        <p>There are no investigations on this page.</p>
        <button type="button" onClick={() => onPage(1)} className={SECONDARY_BUTTON_CLASSES}>
          Go to the first page
        </button>
      </div>
    ) : (
      <p>{EMPTY_INVESTIGATIONS_MESSAGES[filter]}</p>
    );
  }
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-left text-sm">
        <caption className="sr-only">Investigations, newest first</caption>
        <thead>
          <tr className="border-b border-slate-300 dark:border-slate-600">
            <th scope="col" className="py-2 pr-4 font-medium">
              Opened
            </th>
            <th scope="col" className="py-2 pr-4 font-medium">
              Status
            </th>
            <th scope="col" className="py-2 pr-4 text-right font-medium">
              Amount
            </th>
            <th scope="col" className="py-2 pr-4 text-right font-medium">
              Score
            </th>
            <th scope="col" className="py-2 pr-4 font-medium">
              Closed
            </th>
            <th scope="col" className="py-2 font-medium">
              <span className="sr-only">Details</span>
            </th>
          </tr>
        </thead>
        <tbody>
          {items.map((item, index) => (
            <tr
              key={item.investigationId ?? index}
              className="border-b border-slate-200 align-top last:border-0 dark:border-slate-700"
            >
              <td className="py-2 pr-4">
                <BangkokTime value={item.openedAt} />
              </td>
              <td className="py-2 pr-4">
                <StatusChip tone={investigationStatusTone(item.status)}>
                  {investigationStatusLabel(item.status)}
                </StatusChip>
              </td>
              <td className="py-2 pr-4 text-right whitespace-nowrap">
                {formatMoney(item.amount, item.currency)}
              </td>
              <td className="py-2 pr-4 text-right">{item.score ?? '—'}</td>
              <td className="py-2 pr-4">
                <BangkokTime value={item.closedAt} fallback="Not closed" />
              </td>
              <td className="py-2">
                {item.investigationId !== undefined && (
                  <Link
                    to={`/admin/investigations/${encodeURIComponent(item.investigationId)}`}
                    className={LINK_CLASSES}
                  >
                    {item.status === 'OPEN' ? 'Review' : 'Details'}{' '}
                    <span className="sr-only">
                      of the investigation for {formatMoney(item.amount, item.currency)}
                    </span>
                  </Link>
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
