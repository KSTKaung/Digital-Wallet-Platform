---
name: wallet-design-specification
description: Generate comprehensive technical architecture, database, API, business logic, error handling, security and UI/UX design specifications for the Digital Wallet application by coordinating the wallet-spec-architect and wallet-ui-ux-designer agents, then reconciling their findings and writing docs/design-specifications/. Use when asked to produce, refresh or audit the design specifications, an ERD, an API spec, form or screen specs, or as-built system documentation.
argument-hint: "[all | overview | database | api | logic | security | ui]"
---

# Digital Wallet design specification

Produces the as-built design specification set in `docs/design-specifications/`. The agents investigate (read-only); this skill, running in the main session, discovers the repository, delegates, reconciles and writes the documents.

`$ARGUMENTS` selects the scope. Empty or `all` runs everything. A single area (`overview`, `database`, `api`, `logic`, `security`, `ui`) regenerates only its document plus `README.md` and `07-traceability-and-open-questions.md`.

## Rules for the whole run
- Documentation only. Write and edit **only** under `docs/design-specifications/`. Never modify Java, TypeScript, CSS, SQL, tests, build files, `CLAUDE.md`, `documentations/` or `.claude/`.
- No destructive commands, no git history changes, no commit or push, no dependency installs, no database or container commands. Allowed shell commands are read-only: `git status`, `git log`, `git branch`, `git rev-parse`, listing files.
- Never read `.env`. Never write secrets, passwords, JWTs, refresh tokens, OTPs, private keys or real personal data; examples use synthetic data.
- Never present an assumption as a fact. Keep the agents' labels: IMPLEMENTED, DOCUMENTED, PROPOSED, INFERRED, GAP, OPEN QUESTION.
- Do not ask the owner what the code or docs already answer. Ask only for a decision that is genuinely theirs, and otherwise record it as an OPEN QUESTION.

## Step 1: Repository discovery (fresh every run)
Do not reuse findings from an earlier run or from memory.
1. `git status`, current branch, `git log --oneline -5`; record the commit hash as the specification baseline.
2. List the backend modules and layers (`backend/src/main/java/com/portfolio/wallet/*`), migrations (`backend/src/main/resources/db/migration`), controllers (`*Controller.java`), config (`application*.yaml`), frontend folders (`frontend/src/*`, pages, routes, components, api), `openapi/openapi.json`, `documentations/`, `README.md`, `CLAUDE.md`.
3. Read versions from `backend/pom.xml`, `frontend/package.json`, `compose.yaml`.
4. Note uncommitted changes: the specification describes the working tree, and the README must say so if it is not clean.
5. Check `docs/design-specifications/`. If it already holds files, copy them to `docs/design-specifications/revisions/<YYYY-MM-DD>-<short-hash-of-their-baseline-or-"previous">/` **before** writing anything, and tell the owner. Never delete or overwrite a previous version without that copy.

Write a short discovery summary (modules, migration range, endpoint count, screen count, baseline commit) and pass it to both agents.

## Step 2: Architecture analysis (`wallet-spec-architect`)
One agent answer cannot hold all five areas at full depth, so run it as separate focused calls. Run independent calls in parallel:
| Call | Areas | Feeds document |
| --- | --- | --- |
| 2a | A. Overview and scope | 01 |
| 2b | B. Database schema design (all migrations) | 02 |
| 2c | C. API interface specification (all controllers) | 03 |
| 2d | D. Algorithmic logic and control flow | 04 |
| 2e | E. Error handling and security constraints | 05 |

Each prompt includes the discovery summary, the area letter from the agent's instructions, the required labels, and: "Return Markdown ready for the document, with evidence; end with Discrepancies, Gaps, Open questions; if you could not cover everything, list what remains." If an answer reports remaining parts, run the agent again for exactly those parts. Keep every Discrepancy, Gap and Open question.

## Step 3: UI/UX analysis (`wallet-ui-ux-designer`)
Pass the discovery summary and the architect's API inventory (2c) and status machines (2d) as **leads to verify**, with the frontend and backend source locations. Run in focused calls:
| Call | Areas |
| --- | --- |
| 3a | A. UX analysis, B. design system, C. screen inventory and page specs |
| 3b | D. form specifications and E. interaction/event specifications, customer screens |
| 3c | D and E for the staff screens (`/admin/**`), F. API-to-UI mapping, G. recommendations |

Same completeness rule: rerun for any remainder.

## Step 4: Cross-agent reconciliation (main session)
Check each pair yourself in the code where the agents disagree or one is silent:
| Check | Compare |
| --- | --- |
| Forms vs DTOs | every form field ↔ request DTO component and its validation annotations |
| API calls vs endpoints | every `frontend/src/api/**` call ↔ a controller mapping and `openapi/openapi.json` |
| Field types vs columns | UI data types ↔ DTO types ↔ SQL column types (money `NUMERIC(19,2)`, 2 decimals) |
| Validation | client rules ↔ server rules (length, pattern, required, decimals) |
| Roles | UI guards and nav ↔ `SecurityConfig` and `@PreAuthorize` |
| Workflows | UI step sequence ↔ service logic and transaction boundaries |
| Errors | UI messages ↔ `ErrorCode` and the error codes each endpoint can return |
| Status values | UI chips and filters ↔ domain enums and SQL `CHECK` lists |
| Actions | every UI action ↔ a backend capability; every backend capability ↔ UI or a stated reason it has none |

Record each result as consistent or as a Discrepancy with both locations. Never resolve a contradiction by editing what the code says, and never fill a gap with an invented value.

## Step 5: Write the documents
Create `docs/design-specifications/` with:
| File | Content | Source |
| --- | --- | --- |
| `README.md` | index, project overview (short), status, version and baseline commit, date, label legend, how the documents relate, how to regenerate (`/wallet-design-specification`) | discovery |
| `01-overview-and-scope.md` | overview, architecture diagram, stack, modules, roles, use cases, functional and non-functional requirements, in/out of scope, implemented vs planned | 2a |
| `02-database-schema-design.md` | per-table definitions, constraints, indexes, triggers, grants, ERDs, transaction boundaries, lifecycle, concurrency, idempotency, performance | 2b |
| `03-api-interface-specification.md` | API inventory, endpoint details by module, field tables, JSON examples, status and error codes, idempotency, pagination | 2c |
| `04-algorithmic-logic-and-control-flow.md` | workflows, sequence diagrams, flowcharts, state machines, transaction lifecycle, idempotency and concurrency | 2d |
| `05-error-handling-and-security-constraints.md` | exception handling, error body, error-code catalogue, security architecture, control table (threat, protection, mechanism, location, gaps, recommendations), known gaps | 2e |
| `06-ui-ux-and-form-design-specification.md` | UX overview, journeys, screen inventory, navigation, design system, page specs, form and field specs, events, API-to-UI mapping, validation and error presentation, responsive, accessibility, recommendations | 3a–3c |
| `07-traceability-and-open-questions.md` | traceability matrix (requirement → table → API → logic → screen), missing implementation, documentation gaps, frontend/backend inconsistencies, technical risks, recommended improvements, unresolved decisions | Step 4 and every agent's lists |

Writing rules:
- Each fact appears once; other documents cross-reference it with a relative link (`[API inventory](03-api-interface-specification.md#api-inventory)`).
- Every document starts with a header table: document, version, baseline commit, date, status (Draft), related documents.
- Keep PROPOSED content in clearly titled "Recommendations" sections, separate from as-built facts.
- Cite source paths and classes; keep JSON examples identical in shape to the DTOs.
- Write large documents in sections (several edits), not one oversized write.

## Step 6: Quality assurance
1. All eight files exist (README plus 01–07).
2. Tables have consistent column counts; every code fence is closed and tagged.
3. Mermaid: review each block against the allowed diagram types and syntax (quoted labels, no HTML, valid arrows, `erDiagram` cardinality tokens). No renderer is installed and none may be added, so say the check was a manual review.
4. Every relative link and anchor resolves to a heading that exists.
5. Every form in 06 maps to an endpoint in 03 and its fields to the DTO.
6. Spot-check at least five API details and five column definitions against the code; anything that cannot be traced is corrected or labelled.
7. Every Discrepancy, Gap and Open question from Steps 2–4 appears in 07.
8. Terminology, status values and role names are the same in every document.
9. Grep the output for secrets or real data patterns (`eyJ`, `BEGIN PRIVATE KEY`, `password=`, real-looking emails outside `example.test`).

## Completion report
Tell the owner: baseline commit, files written (and the revision folder if earlier files were preserved), counts (tables, endpoints, workflows, screens, forms), the QA results with anything that failed, the most important discrepancies and gaps, and the open questions that need their decision. Nothing is committed; the owner decides.
