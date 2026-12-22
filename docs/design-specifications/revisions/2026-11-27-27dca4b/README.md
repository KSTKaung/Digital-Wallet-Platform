# Digital Wallet Platform: Design Specifications

| Field | Value |
| --- | --- |
| Document | Design specification set: index |
| Version | 0.1 |
| Baseline commit | `27dca4b33c94e3d94926be08c066f3a4f1540789` (`main`, "docs: record PR 7 delivery (#48)") |
| Date | 2026-11-27 |
| Status | Draft, awaiting owner review |
| Related documents | [01](01-overview-and-scope.md) · [02](02-database-schema-design.md) · [03](03-api-interface-specification.md) · [04](04-algorithmic-logic-and-control-flow.md) · [05](05-error-handling-and-security-constraints.md) · [06](06-ui-ux-and-form-design-specification.md) · [07](07-traceability-and-open-questions.md) |

## What this is

This set describes the **Digital Wallet Platform portfolio MVP as it is built**: one modular Spring Boot 4.1 application with a React 19 SPA, backed by one PostgreSQL 18 database. No real money is processed; deposits and withdrawals are simulated.

The documents record what the code does today. Where the code differs from the design documents in `documentations/` (docs 01–08), the difference is reported, not resolved. `documentations/06. PortfolioMvpDecisions.md` stays the decision register, and these specifications defer to it.

## Documents

| # | File | Content |
| --- | --- | --- |
| 01 | [Overview and scope](01-overview-and-scope.md) | Objectives, architecture and module diagram, stack and versions, deployment view, roles and access matrix, functional and non-functional requirements, use cases, scope, implemented vs planned |
| 02 | [Database schema design](02-database-schema-design.md) | All 29 tables in 8 schemas: columns, constraints, indexes, triggers, grants, ERDs, transaction boundaries, lifecycle and purge jobs, concurrency, idempotency, performance |
| 03 | [API interface specification](03-api-interface-specification.md) | Conventions (auth, cookies, Idempotency-Key, correlation id, pagination, formats), the 40-operation inventory, every endpoint with field tables and JSON examples, cross-check against OpenAPI |
| 04 | [Algorithmic logic and control flow](04-algorithmic-logic-and-control-flow.md) | Idempotency engine, deposit, withdrawal, lookup, transfer and risk, held transfers, reconciliation, history, freeze, KYC, auth flows, outbox, scheduled jobs, state machines |
| 05 | [Error handling and security constraints](05-error-handling-and-security-constraints.md) | Error model, exception mapping, the catalogue of 42 error codes, error categories, filter chain, path rules, security control table, known gaps |
| 06 | [UI/UX and form design specification](06-ui-ux-and-form-design-specification.md) | Shell, roles and navigation, journeys, 27-screen inventory, design system, page specs, field-level form specs, interactions, API-to-UI mapping, responsive behaviour and accessibility, recommendations |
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

- **Branch and commit:** `main` at `27dca4b`. PRs 1–7 are merged; the tag `v1.0.0-mvp` is waiting for the owner's approval (doc 08 §1).
- **The working tree was not clean when these documents were produced.** No application code is affected. The changes were:
  - modified: `CLAUDE.md` (the "Agents and Skills" table and one `common.*` bullet were removed) and `.claude/agents/frontend-engineer.md` (`model: sonnet` added);
  - untracked: `.claude/agents/wallet-spec-architect.md`, `.claude/agents/wallet-ui-ux-designer.md`, `.claude/skills/wallet-design-specification/`.
- **No earlier specification existed.** `docs/` was absent, so there is no `revisions/` folder.
- **Coverage at this baseline:**
  - backend: 11 modules (10 business modules plus `common`), migrations V1–V12, 11 controllers, 40 operations on 37 paths;
  - frontend: 21 screen routes plus 2 catch-alls, giving 27 screens and states;
  - forms: 17 customer and public forms or actions, and 4 staff forms.

## How the set was produced

The set was produced by the `/wallet-design-specification` skill (`.claude/skills/wallet-design-specification/`):

| Step | What happened |
| --- | --- |
| 1. Discovery | Read-only `git` commands and file listings |
| 2. Backend analysis | Five read-only `wallet-spec-architect` passes, one for each of areas A–E |
| 3. UI/UX analysis | Three read-only `wallet-ui-ux-designer` passes, given the architect's findings as leads to verify |
| 4. Reconciliation | Main-session checks of forms vs DTOs, API calls, types, validation, roles, workflows, errors, status values and actions ([07](07-traceability-and-open-questions.md#reconciliation-results-step-4)) |
| 5. Writing | The eight documents, written here |
| 6. Quality checks | Described below |

**Safety rules followed:**
- No application code, migration, test, `documentations/` or `.claude/` file was changed by this run.
- No command was run against a database or a container.
- Nothing was committed.

**To regenerate:** run `/wallet-design-specification` (or `/wallet-design-specification <area>` for `overview`, `database`, `api`, `logic`, `security` or `ui`). The skill copies any existing files to `revisions/<date>-<hash>/` before it writes.

## Quality checks performed

1. **Mermaid diagrams.** These were reviewed by hand against the allowed diagram types: `flowchart`, `sequenceDiagram`, `stateDiagram-v2` and `erDiagram`. No Mermaid renderer is installed in the repository and none was added, so the diagrams have not been rendered.
2. **Example data.** All examples use synthetic values: `customer@example.test`, `3f2c9a4e-0000-4000-8000-…` UUIDs, wallet number `00000000001`, and placeholders such as `<access-token>`, `<password>`, `<otp>`, `<reset-token>`. No secrets and no real personal data appear.
3. **Limits.** Limits are given as configuration keys. Wherever a default value is shown, it is labelled as an illustration from `application.yaml`.
