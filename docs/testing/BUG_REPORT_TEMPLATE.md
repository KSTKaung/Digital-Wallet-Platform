# Bug report template

Copy the block below for each defect found during a manual run. Name the copy after the bug ID, for example `BUG-001`. Put the bug ID in the failing case's **Notes / Bug ID** column in [MANUAL_TEST_CASES.md](MANUAL_TEST_CASES.md) and in the bug list of [TEST_EXECUTION_SUMMARY.md](TEST_EXECUTION_SUMMARY.md).

**Never include** a password, access or refresh token, OTP, reset token, real personal data or the content of `.env` in a report. Refer to accounts by their key (CUST-A, ADMIN …) and to secrets as "the current password". Screenshots must not show a token, a code or a full document reference.

---

```markdown
## BUG-NNN · <one-line summary: what is wrong, where>

| Field | Value |
| --- | --- |
| Bug ID | BUG-NNN |
| Reported by / date | <tester> / <YYYY-MM-DD> |
| Test case | TC-<AREA>-<NNN> (step <n>) |
| Module | <e.g. Transfer, KYC decision, Audit log> |
| Severity | Critical / Major / Minor / Trivial (see below) |
| Priority | P0 / P1 / P2 (proposed; the owner decides) |
| Execution | Browser / API / DB / Log |
| Role and account | <e.g. CUSTOMER, CUST-A> |
| Build | commit `<hash>` (`git rev-parse --short HEAD`), `docker compose ps` all healthy: yes / no |
| Environment | OS, browser and version, window width; web app address (`http://localhost:5173`) |
| Related potential issue | PI-NN or — |

### Preconditions
<State before step 1: balances, KYC status, wallet status, held transfers, the time relative to the 10-minute risk window or the Bangkok day.>

### Steps to reproduce
1. …
2. …
3. …

### Expected result
<What the case says should happen, quoting the exact text, status or value.>

### Actual result
<What happened, quoting the exact text, HTTP status and errorCode.>

### Evidence
- Correlation ID from the error notice ("Reference: …") or the `correlationId` of the response body: `<id>`
- HTTP request and response (method, path, status, error body). Remove the `Authorization` header and any token.
- Screenshot or screen recording (no secrets visible).
- Backend log lines for the correlation ID: `docker compose logs backend | grep <correlationId>`
- Database query and result, if a DB case failed (read-only queries only).

### Impact
<Who is affected and how: money integrity, data exposure, blocked flow, wording.>

### Reproducibility
Always / Sometimes (n of m tries) / Once

### Notes
<Workaround, first commit where it appears, links to doc sections (doc 02 §…, doc 06 MVP-ADR-…), suspected cause, if known.>
```

---

## Severity guide

| Severity | Use when | Examples in this application |
| --- | --- | --- |
| Critical | money integrity, security or data exposure; no workaround | a balance changes twice for one idempotent request; a ledger transaction does not balance; a customer reads another customer's transfer; a password, token or OTP appears in a log or response; a frozen wallet moves money |
| Major | a main flow is blocked or a business rule is wrong | KYC approval does not create a wallet; a limit boundary is off by one satang; a held transfer cannot be approved; an error code differs from doc 02 / doc 06 |
| Minor | the flow works, but behaviour or wording is wrong or confusing | the wrong message for a known error; the focus is not moved to the field with the error; a layout issue at one width |
| Trivial | cosmetic | a typo, spacing, an icon misaligned |

## Status values

New → Triaged (owner decision) → In progress → Fixed (commit `<hash>`) → Verified (case re-run and passed) or Reopened. Use Won't fix or Duplicate of BUG-NNN where the owner decides so.
