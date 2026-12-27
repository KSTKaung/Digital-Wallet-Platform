# Digital Wallet Platform: Design Specifications

| Field | Value |
| --- | --- |
| Document | Design specification set: index |
| Version | 0.2 |
| Baseline commit | `d7d904a7f4f7cbd55342cbbb3def445dbd38a152` (`main`, "feat: ADMIN customer search and reworked wallet management (PR 12) (#76)"); working tree on `chore/docs-refresh` with the PR 13 documentation edits |
| Date | 2026-12-22 |
| Status | Draft, awaiting owner review |
| Previous version | 0.1 (2026-11-27, baseline `27dca4b`), kept unchanged in [revisions/2026-11-27-27dca4b](revisions/2026-11-27-27dca4b/README.md) |
| Related documents | [01](01-overview-and-scope.md) · [02](02-database-schema-design.md) · [03](03-api-interface-specification.md) · [04](04-algorithmic-logic-and-control-flow.md) · [05](05-error-handling-and-security-constraints.md) · [06](06-ui-ux-and-form-design-specification.md) · [07](07-traceability-and-open-questions.md) |

## What this is

This set describes the **Digital Wallet Platform portfolio MVP as it is built**: one modular Spring Boot 4.1 application with a React 19 SPA, backed by one PostgreSQL 18 database. No real money is processed; deposits and withdrawals are simulated.

The documents record what the code does today. Where the code differs from the design documents in `documentations/` (docs 01–08), the difference is reported, not resolved. `documentations/06. PortfolioMvpDecisions.md` stays the decision register, and these specifications defer to it.

## Documents

| # | File | Content |
| --- | --- | --- |
| 01 | [Overview and scope](01-overview-and-scope.md) | Objectives, architecture and module diagram, stack and versions, deployment view, roles and access matrix, functional and non-functional requirements, use cases, scope, implemented vs planned |
| 02 | [Database schema design](02-database-schema-design.md) | All 30 tables in 9 schemas: columns, constraints, indexes, triggers, grants, ERDs, transaction boundaries, lifecycle and purge jobs, concurrency, idempotency, performance |
| 03 | [API interface specification](03-api-interface-specification.md) | Conventions (auth, cookies, Idempotency-Key, correlation id, pagination, formats), the 46-operation inventory, every endpoint with field tables and JSON examples, cross-check against OpenAPI |
| 04 | [Algorithmic logic and control flow](04-algorithmic-logic-and-control-flow.md) | Idempotency engine, deposit, withdrawal, lookup, transfer and risk, held transfers, reconciliation, history, freeze, KYC, auth flows, outbox and its retention purge, the request body limit, investigations, the staff audit-log read, the ADMIN customer search, 10 scheduled jobs, state machines |
| 05 | [Error handling and security constraints](05-error-handling-and-security-constraints.md) | Error model, exception mapping, the catalogue of 44 error codes, error categories, filter chain, path rules, security control table, known gaps |
| 06 | [UI/UX and form design specification](06-ui-ux-and-form-design-specification.md) | Shell, roles and navigation, journeys, 30-screen inventory, design system, page specs, field-level form specs, interactions, API-to-UI mapping, responsive behaviour and accessibility, recommendations |
| 07 | [Traceability and open questions](07-traceability-and-open-questions.md) | Traceability matrix, missing implementation, documentation discrepancies, frontend/backend inconsistencies, technical risks, ranked improvements, unresolved decisions, reconciliation results |

**How the documents relate:**
- 01 is the entry point.
- 02–05 describe the backend, from storage up to security.
- 06 describes the client and links to 03 for every endpoint.
- 07 collects the Discrepancies, Gaps and Open questions from all the others.

Each fact appears in one document only; the others link to it.

## Status labels

| Label | Meaning |
| --- | --- |
| **IMPLEMENTED** | Verified in the current code, migrations or configuration. The evidence is a `path:line` or a `Class#method` reference |
| **DOCUMENTED** | Stated in the project docs (`documentations/`), but not verified in code for this statement |
| **INFERRED** | Reasonably derived but not confirmed explicitly. The source of the inference is given |
| **PROPOSED** | A recommendation. Always kept in a section titled "Recommendations", separate from as-built facts |
| **GAP** | Required by a document or an ADR, but missing or incomplete in the code. Marked "needs backend" where a UI fix depends on the server |
| **OPEN QUESTION** | Needs an owner or architecture decision. Listed in [07](07-traceability-and-open-questions.md#unresolved-decisions) |

A **Discrepancy** is a place where two sources disagree, usually code against a document. Both locations are always given.

## Baseline and working tree

- **Branch and commit:** `main` at `d7d904a` (PR 12 merged as #76). PRs 1–12 and UI-B1/UI-B2 are merged; the tag `v1.0.0-mvp` was created on 2026-12-09 on `9d5c775` (doc 08 §1).
- **The working tree is not clean.** This refresh is PR 13 step 4, on branch `chore/docs-refresh`. No application code is affected. The uncommitted changes are documentation only:
  - modified: `documentations/02. ApiDocumentation.md`, `05. ProductBusiness.md`, `06. PortfolioMvpDecisions.md`, `07. DatabaseRequirements.md`, `08. DeliveryPlan.md`, `08a. PrReviewRecord.md`, and this set (README and 01–07);
  - untracked: `docs/design-specifications/revisions/2026-11-27-27dca4b/`.
  - The specifications describe that working tree: where docs 02, 05 and 06 are cited, the PR 13 versions are meant.
- **Earlier version preserved.** Version 0.1 (README and 01–07, baseline `27dca4b`) was copied unchanged to [revisions/2026-11-27-27dca4b/](revisions/2026-11-27-27dca4b/) before anything was rewritten.
- **Changes since 0.1:** PR 8 (1 MiB body limit, connection-level lock and statement timeouts, JPA removed), UI-B1 (design system), UI-B2 (application shells), PR 9 (outbox retention, V13), PR 10 (investigations), PR 11 (staff audit-log read, V14), PR 12 (ADMIN customer search, V15). Each document has a header row or a "Changes" note for its part.
- **Updated in place after 0.2 (UI modernization, doc 08 §4H):** 06 and 07 were brought up to date by UI-B3…B10 (2026-12-22 to 2026-12-24) without a new version number; each changed row names its batch. UI-B10 closed the last design-system debt (no `dark:` class left, Investigations and the Audit log on the B1 components) and moved the open UI recommendations to the doc 08 §5 backlog.
- **Coverage at this baseline:**
  - backend: 11 modules (10 business modules plus `common`), migrations V1–V15, 30 tables in 9 module schemas, 13 API controllers (14 since PR 18; plus the hidden `/error`), 46 operations on 43 paths (48 on 45 since PR 15, 49 on 46 since PR 17, 50 on 47 since PR 18), 44 error codes (26 returned), 10 scheduled jobs;
  - frontend: 30 screens and states (S01–S30), including the PR 10–12 staff screens;
  - forms: the customer and public forms of 06 §6.1–§6.10, and 7 staff forms (06 §6.11.1–§6.11.7).

## How the set was produced

The set was produced by the `/wallet-design-specification` skill (`.claude/skills/wallet-design-specification/`):

| Step | What happened |
| --- | --- |
| 1. Discovery | Read-only `git` commands and file listings |
| 2. Backend analysis | Five read-only `wallet-spec-architect` passes, one for each of areas A–E |
| 3. UI/UX analysis | Three read-only `wallet-ui-ux-designer` passes, given the architect's findings as leads to verify |
| 4. Reconciliation | Main-session checks of forms vs DTOs, API calls, types, validation, roles, workflows, errors, status values and actions ([07](07-traceability-and-open-questions.md#reconciliation-results-step-4)) |
| 5. Writing | The eight documents, refreshed here from the agents’ exact edits, each applied only where its anchor matched exactly once |
| 6. Quality checks | Described below |

**Safety rules followed:**
- No application code, migration, test or `.claude/` file was changed by this run. The `documentations/` edits of PR 13 were made by the PR 13 plan (steps 1–3), outside this skill, with two small doc 06 §4 alignments noted in [07](07-traceability-and-open-questions.md) (D-20, D-21) and the doc 02 freeze path `{customerId}`.
- No command was run against a database or a container.
- Nothing was committed.

**To regenerate:** run `/wallet-design-specification` (or `/wallet-design-specification <area>` for `overview`, `database`, `api`, `logic`, `security` or `ui`). The skill copies any existing files to `revisions/<date>-<hash>/` before it writes.

## Quality checks performed

Run on 2026-12-22 for version 0.2:

1. **Files.** README and 01–07 exist; the 0.1 copies in `revisions/2026-11-27-27dca4b/` were compared with the 0.1 files and found identical before the rewrite.
2. **Tables and code fences.** A script checked every Markdown table for a consistent column count and every code fence for closing and a language tag: no issues remain (two malformed rows in 06 §7.1 were found and fixed).
3. **Links and anchors.** Every relative link and `#anchor` within the set resolves to a file and a heading that exist (one stale anchor, `#api-inventory`, was fixed after 03 numbered its inventory heading).
4. **Mermaid diagrams.** 49 blocks (`flowchart`, `sequenceDiagram`, `stateDiagram-v2`, `erDiagram`) were reviewed by hand and scanned for quoted labels and characters that break rendering (`;`, `#`, HTML). No Mermaid renderer is installed in the repository and none was added, so the diagrams have not been rendered.
5. **Forms ↔ endpoints.** Every form in 06 §6 maps to an endpoint in 03; the new forms match `CustomerSearchRequest`, `CloseInvestigationRequest` and the `AuditLogController#list` parameters ([07 reconciliation](07-traceability-and-open-questions.md#reconciliation-results-step-4)).
6. **Spot-checks.** API details (filter `@Order` values, advisory locks, isolation levels, the conditional close, the single-role token) and column definitions (`admin.customer_search_attempts`, the V14 indexes, `auth.users.role`) were re-read in the code; one wrong line citation in 04 was corrected.
7. **Example data.** All examples are synthetic: `customer@example.test`, `3f2c9a4e-0000-4000-8000-…` UUIDs, the Luhn-valid wallet numbers `12345678903` and `98765432103`, and placeholders such as `<access-token>`, `<password>`, `<otp>`. A search for `eyJ`, private-key headers, `password=` and non-`example` email addresses found nothing.
8. **Limits.** Limits are given as configuration keys. Wherever a default value is shown, it is labelled as an illustration from `application.yaml`.
