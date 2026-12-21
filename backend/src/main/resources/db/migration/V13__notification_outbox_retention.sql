-- V13: PR 9, email outbox retention (documentations/08 §4I; doc 06 MVP-ADR-27, amending MVP-ADR-02,
-- MVP-ADR-25 "Retention" and doc 07 D29). V1–V12 are unchanged; V9's comments that outbox rows are
-- never deleted describe the table before this migration.
--
-- A SENT or FAILED row may be deleted once it has been final for more than 30 days; nothing else
-- may be deleted, by any role but the table owner and superusers, who can disable triggers. The
-- scheduled purge (notification.application.OutboxPurgeService) is the only caller. "Final for more
-- than 30 days" is measured on updated_at: the database sets it on every change (V9), and V9's
-- update guard refuses any change once the row is SENT or FAILED, so it is the time the row became
-- final (owner, 2026-12-21, R-Q2). The 30 days are a floor here (R-Q1): the configured retention
-- period may be longer, never shorter; a shorter period needs a new migration and an ADR. They are
-- written as 720 hours, not '30 days': a day interval is a calendar step in the session time zone
-- and spans 23 or 25 hours across a daylight-saving change, while the purge measures exact seconds
-- (security review, PR 9). Hours keep the trigger and the purge on the same measure in every zone.
--
-- The floor also keeps the review reminder's deduplication (doc 07 D29): a TRANSFER_REVIEW_EXPIRING
-- row must exist until its transfer's review deadline (24 hours after the hold), and the application
-- refuses to start unless the review duration is shorter than the retention period.
--
-- Locks: CREATE INDEX takes a SHARE lock on notification.notifications for the length of the
-- build, which holds back outbox inserts (and so the business transactions that write them) for
-- that time. The table is small in this deployment and the migration runs at startup, before the
-- application takes traffic, so a plain build is used (owner, 2026-12-21, R-Q5). A large outbox
-- would need CREATE INDEX CONCURRENTLY in a migration of its own, outside a transaction.

-- Only rows final for more than 30 days can go -------------------------------------------------
CREATE FUNCTION notification.refuse_delete_unless_expired() RETURNS trigger
  LANGUAGE plpgsql
  SET search_path = pg_catalog, pg_temp
AS $$
BEGIN
  IF OLD.status NOT IN ('SENT', 'FAILED') OR OLD.updated_at >= now() - interval '720 hours' THEN
    RAISE EXCEPTION 'notification %: only a SENT or FAILED row final for more than 30 days can be deleted',
      OLD.event_id
      USING ERRCODE = 'restrict_violation';
  END IF;
  RETURN OLD;
END;
$$;

CREATE TRIGGER trg_notifications_delete_expired_only
  BEFORE DELETE ON notification.notifications
  FOR EACH ROW EXECUTE FUNCTION notification.refuse_delete_unless_expired();

-- TRUNCATE fires no row trigger, so it is refused by a statement trigger of its own, on top of the
-- revoked privilege (R-Q4).
CREATE FUNCTION notification.refuse_truncate() RETURNS trigger
  LANGUAGE plpgsql
  SET search_path = pg_catalog, pg_temp
AS $$
BEGIN
  RAISE EXCEPTION 'TRUNCATE on %.% is not allowed', TG_TABLE_SCHEMA, TG_TABLE_NAME
    USING ERRCODE = 'restrict_violation';
END;
$$;

CREATE TRIGGER trg_notifications_no_truncate
  BEFORE TRUNCATE ON notification.notifications
  FOR EACH STATEMENT EXECUTE FUNCTION notification.refuse_truncate();

-- The purge: final rows, oldest first. PENDING rows stay out of the index, as the dispatcher's
-- index leaves the final ones out.
CREATE INDEX ix_notifications_final_updated
  ON notification.notifications (updated_at, event_id)
  WHERE status IN ('SENT', 'FAILED');

-- The runtime role may now delete, within the trigger's limits. TRUNCATE stays revoked (V9).
GRANT DELETE ON notification.notifications TO ${app_role};
