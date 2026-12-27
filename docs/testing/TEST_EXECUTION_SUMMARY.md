# Test execution summary

Fill in this summary at the end of each manual run. Keep one copy per run, for example `TEST_EXECUTION_SUMMARY-2026-12-28.md`, or keep the run history in §7.

## 1. Run details

| Field | Value |
| --- | --- |
| Run ID | RUN-<NN> |
| Tester(s) | |
| Start / end (Asia/Bangkok) | |
| Commit under test | `<git rev-parse --short HEAD>` (plan baseline: `3d1d1cb`) |
| Branch | |
| Environment | Docker Compose local stack, `SPRING_PROFILES_ACTIVE=local`, web app at `http://localhost:5173` |
| Fresh database volume | yes / no |
| Configuration changes from `application.yaml` defaults | none / <list> |
| Browser(s) and version | |
| Screen widths tested | e.g. 1280 px, 375 px |
| Plan and case versions | [MANUAL_TEST_PLAN.md](MANUAL_TEST_PLAN.md) 1.1, [MANUAL_TEST_CASES.md](MANUAL_TEST_CASES.md) 1.1 |

## 2. Results by priority

| Priority | Planned | Pass | Fail | Blocked | Not Tested |
| --- | --- | --- | --- | --- | --- |
| P0 | 67 | | | | |
| P1 | 71 | | | | |
| P2 | 58 | | | | |
| **Total** | **196** | | | | |

## 3. Results by area

| Area | Cases | Planned | Pass | Fail | Blocked | Not Tested |
| --- | --- | --- | --- | --- | --- | --- |
| Environment | TC-ENV | 3 | | | | |
| Registration and verification | TC-AUTH | 13 | | | | |
| Sign-in and sessions | TC-SES | 14 | | | | |
| Password reset, change, history | TC-PWD | 9 | | | | |
| Profile | TC-PRF | 5 | | | | |
| KYC | TC-KYC | 15 | | | | |
| Wallet | TC-WAL | 6 | | | | |
| Deposit | TC-DEP | 10 | | | | |
| Withdrawal | TC-WDR | 6 | | | | |
| Transfer | TC-TRF | 12 | | | | |
| Risk scoring | TC-RSK | 6 | | | | |
| Transfer review | TC-REV | 10 | | | | |
| Investigations | TC-INV | 5 | | | | |
| Staff dashboard | TC-STF | 4 | | | | |
| Admin customer search | TC-ADM | 7 | | | | |
| Freeze and unfreeze | TC-FRZ | 8 | | | | |
| Transaction history | TC-TXN | 9 | | | | |
| Audit log | TC-AUD | 8 | | | | |
| Role-based access | TC-RBAC | 9 | | | | |
| Validation and errors | TC-VAL | 11 | | | | |
| Idempotency | TC-IDM | 7 | | | | |
| Data consistency | TC-DATA | 9 | | | | |
| UI/UX | TC-UX | 10 | | | | |
| **Total** | | **196** | | | | |

## 4. Results by execution type

| Execution | Planned | Pass | Fail | Blocked | Not Tested |
| --- | --- | --- | --- | --- | --- |
| Browser | 154 | | | | |
| API | 33 | | | | |
| DB | 7 | | | | |
| Log | 2 | | | | |

## 5. Bugs raised

| Bug ID | Summary | Case | Severity | Priority | Status |
| --- | --- | --- | --- | --- | --- |
| | | | | | |

## 6. Potential issues (from the plan §9): outcome

| ID | Short description | Case | Observed | Owner decision |
| --- | --- | --- | --- | --- |
| PI-01 | README address `127.0.0.1:5173` vs the origin check on refresh and logout | TC-SES-007 | | README gives `localhost:5173`; opt-in origin in `.env` (PR 16) |
| PI-02 | README demo step 7 describes the old "Wallet freeze" screen | TC-ADM-001 | | README step 7 rewritten (PR 16) |
| PI-03 | Client and server email checks differ on Wallet management | TC-ADM-005 | | |
| PI-04 | `SELF_TRANSFER` not reachable through the UI | TC-TRF-003, TC-VAL-009 | | |
| PI-05 | Long timers cannot be tested quickly | TC-REV-009, TC-REV-010, TC-SES-011, TC-AUTH-013, TC-PWD-005 | | |
| PI-06 | The deposit note is returned to its owner (W1 narrowing awaiting confirmation) | TC-TXN-002 | | |
| PI-07 | No email or written confirmation of a customer's own freeze | TC-FRZ-007 | | |
| PI-08 | Overview figures read at most 100 history items | TC-UX-010 | | Server totals (PR 17) |
| PI-09 | Staff-as-party and own-KYC decisions not testable manually | — | not executable | |
| PI-10 | Dashboard "Rejected by staff" also counts approvals rejected for a frozen wallet | TC-STF-003 | | |

## 7. Blocked and not-tested cases

| Case | Reason | Needed to unblock |
| --- | --- | --- |
| | | |

## 8. Data consistency checks

| Check | Case | Result |
| --- | --- | --- |
| Every ledger transaction balanced | TC-DATA-001 | |
| Wallet balances = ledger balances | TC-DATA-002 | |
| Reserved = held transfers | TC-DATA-003 | |
| Ledger append-only | TC-DATA-004 | |
| Daily limit usage | TC-DATA-005 | |
| Email outbox delivered | TC-DATA-006 | |
| Reconciliation run, `mismatches=0`, and the same run on the Dashboard | TC-DATA-007 | |
| Dashboard figures = the run and the database | TC-STF-003 | |
| Monthly totals = the history sums | TC-TXN-009 | |
| No search term or secret in audit rows | TC-DATA-008 | |
| No secret in the backend log | TC-DATA-009 | |

## 9. Exit criteria (plan §6)

| Criterion | Met? | Note |
| --- | --- | --- |
| Every P0 case executed and passed | yes / no | |
| Every P1 case executed; each failure has a bug and an owner decision | yes / no | |
| P2 cases executed or marked Blocked with a reason | yes / no | |
| Potential issues reviewed by the owner | yes / no | |

## 10. Conclusion

<Two or three sentences: the overall quality, the main risks found, and the recommendation (release / release with known issues / do not release). The owner makes the decision.>

| Role | Name | Date | Decision |
| --- | --- | --- | --- |
| Tester | | | |
| Owner | | | |
