-- V14: indexes for the staff audit-log read (documentations/06 MVP-ADR-28; doc 08 §4K, A-Q6).
-- GET /api/v1/admin/audit-logs filters a half-open occurred_at range of at most 31 days, always
-- with action IN (the caller's category), and orders by occurred_at DESC, id DESC.
-- Plain CREATE INDEX (not CONCURRENTLY): the MVP table is small (A-Q6). Indexes only; the table
-- stays append-only and its triggers and grants are unchanged.

CREATE INDEX ix_audit_logs_occurred ON audit.audit_logs (occurred_at, id);
CREATE INDEX ix_audit_logs_action_occurred ON audit.audit_logs (action, occurred_at);
