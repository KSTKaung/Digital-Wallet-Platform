# Test data: manual testing

| Item | Value |
| --- | --- |
| Document | Test data for the manual test cases |
| Baseline | `main` at `f48ed40` (PR 15 merged 2026-12-27) |
| Related | [MANUAL_TEST_PLAN.md](MANUAL_TEST_PLAN.md) · [MANUAL_TEST_CASES.md](MANUAL_TEST_CASES.md) · [TEST_EXECUTION_SUMMARY.md](TEST_EXECUTION_SUMMARY.md) |

All data below is fictional. Every email address uses the reserved `example.test` domain and every phone number is a made-up Thai mobile number. No real person, document or bank account is used. The money is simulated: the application never contacts a bank.

## 1. Configured values the tests rely on

These are the values in `backend/src/main/resources/application.yaml` at the baseline. The tests assume the stack runs with these defaults. If a value has been changed through an environment variable, recalculate the boundary data before you start.

### 1.1 Money limits (THB, MVP-ADR-18)

| Operation | Minimum | Maximum per transaction | Daily limit (Asia/Bangkok calendar day) |
| --- | --- | --- | --- |
| Deposit | 100.00 | 100,000.00 | 200,000.00 |
| Withdrawal | 100.00 | 30,000.00 | 50,000.00 |
| Transfer, tier Basic | 1.00 | 50,000.00 | 100,000.00 |
| Transfer, tier Verified | 1.00 | 50,000.00 | 500,000.00 |

- Amounts have at most 2 decimals. A non-zero third decimal (`100.005`) is refused and never rounded. Trailing zeros are accepted (`150.500` is `150.50`).
- THB is the only currency.
- The transfer daily limit counts the amounts used plus the amounts held for review (reserved).
- The tier comes from the KYC verification level: Basic gives the **Basic** tier, Full gives the **Verified** tier.

### 1.2 Risk scoring (MVP-ADR-24)

The score is the sum of the highest matching weight for each rule, capped at 100.

| Rule (label on the staff screens) | Condition | Weight |
| --- | --- | --- |
| Transfer amount | amount ≥ 10,000.01 / ≥ 25,000.01 / ≥ 40,000.01 | 10 / 20 / 30 |
| Transfer frequency | the sender's risk assessments in the last 10 minutes, **this transfer included**: ≥ 3 / ≥ 5 / ≥ 8 | 15 / 25 / 35 |
| New recipient | the sender has no earlier **completed** transfer to this recipient | 15 |
| New sender wallet | sender wallet younger than 24 hours / younger than 7 days | 20 / 10 |

| Score | Decision | What the customer sees |
| --- | --- | --- |
| 0–39 | Allow | Transfer completed |
| 40–69 | Monitor | Transfer completed (no visible difference) |
| 70–89 | Manual review | `201`, status `PENDING_REVIEW`, "Transfer held for review", held for at most 24 hours |
| 90–100 | Block | `403 RISK_BLOCKED`, "The transfer was refused.", status `BLOCKED` (Refused), an investigation is opened, no email |

A transfer refused before the risk step creates no risk assessment, so it does not count toward the frequency rule. That covers a validation error, a recipient that is not found, a limit or an insufficient balance.

### 1.3 Time-related values

| Value | Setting |
| --- | --- |
| OTP | 6 digits, valid 5 minutes, 5 wrong attempts per code, 60-second resend cooldown, at most 5 resends per hour |
| Login lockout | 5 failed attempts → locked for 15 minutes |
| Password | 12–128 characters; must not be one of the last 5 passwords |
| Access token / refresh token / reset token | 15 minutes / 7 days / 15 minutes |
| Session idle timeout | 30 minutes (server); the browser warns 5 minutes before its own sign-out at 29 minutes |
| Pending (unverified) account | removed after 24 hours |
| Held transfer | expires 24 hours after it was held; staff reminder email after 12 hours; both jobs run every minute |
| Idempotency record | kept 24 hours |
| Rate limits | sign-in and other auth calls 10 per minute per IP; wallet-number lookup 10 per minute per user and 30 per minute per IP; money POSTs 30 per minute per customer; ADMIN customer search 10 per minute; other calls 300 per minute per user |
| Request body | at most 1 MB |

## 2. Accounts

### 2.1 Staff accounts (created at start-up from `.env`)

Set these four variables in your own `.env` before the first start (see [MANUAL_TEST_PLAN.md §4](MANUAL_TEST_PLAN.md#4-environment-setup)). The values below are suggestions; any values that follow the password policy work. An existing staff account is never changed by a restart.

| Key | Role | Email (`STAFF_*_EMAIL`) | Password (`STAFF_*_PASSWORD`) |
| --- | --- | --- | --- |
| ADMIN | ADMIN | `qa.admin@example.test` | `QaAdmin-Pass-2026` |
| COMPLIANCE | COMPLIANCE_OFFICER | `qa.compliance@example.test` | `QaCompliance-Pass-2026` |

### 2.2 Customer accounts (created during the tests)

| Key | Email | Mobile number | Initial password | Purpose |
| --- | --- | --- | --- | --- |
| CUST-A | `alice.qa@example.test` | `+66810000001` | `AliceQa-Pass-001` | Main sender: deposits, withdrawals, transfers, the hold, cancel and block scenario. KYC Basic → tier Basic |
| CUST-B | `ben.qa@example.test` | `+66810000002` | `BenQa-Pass-0002` | Recipient of A's held transfer, then sender for the reject and wallet-unavailable scenarios; change password. KYC Full → tier Verified |
| CUST-C | `chai.qa@example.test` | `+66810000003` | `ChaiQa-Pass-003` | Warm-up recipient; small balance for insufficient-balance tests; freeze and unfreeze target; self-freeze. KYC Basic → tier Basic |
| CUST-D | `dao.qa@example.test` | `+66810000004` | `DaoQa-Pass-0004` | Lockout, password reset and password history; KYC rejected, then applies again and stays **Pending review**, so it never has a wallet |
| CUST-E | `eve.qa@example.test` | `+66810000005` | `EveQa-Pass-0005` | Registered but **never verified**: sign-in refusal, OTP attempt cap, "No customer found" in the admin search |

**Passwords that change during the run** (write the current one into the execution log):

| Account | Sequence |
| --- | --- |
| CUST-D | `DaoQa-Pass-0004` → reset to `DaoQa-Pass-0005` (TC-PWD-001) → an attempt to reuse `DaoQa-Pass-0004` is refused (TC-PWD-003) → reset to `DaoQa-Pass-0006` (TC-PWD-003). The optional history test TC-PWD-009 then changes it to `DaoQa-Pass-0007` … `DaoQa-Pass-0011` and finally back to `DaoQa-Pass-0006` |
| CUST-B | `BenQa-Pass-0002` → `BenQa-Pass-0003` (TC-PWD-007) |

### 2.3 Profile and KYC data

| Key | Date of birth | Country code | Verification level | Document type | Document reference | First name | Last name |
| --- | --- | --- | --- | --- | --- | --- | --- |
| CUST-A | 1990-04-12 | TH | Basic | ID card | `QA-ID-A-0001` | Alice | Tester |
| CUST-B | 1985-11-03 | TH | Full | Passport | `QA-PP-B-0002` | Ben | Sample |
| CUST-C | 1995-01-20 | TH | Basic | ID card | `QA-ID-C-0003` | Chai | Example |
| CUST-D (1st) | set only **after** TC-KYC-005 | TH | Basic | ID card | `QA-ID-D-0004` | Dao | Demo |
| CUST-D (2nd) | 2000-07-07 | TH | Basic | ID card | `QA-ID-D-0005` | Dao | Demo |

KYC rejection reason for CUST-D (it must not contain the document reference):
`The document details could not be matched. Please check them and apply again.`

Reason that **contains** the document reference, for the negative test TC-KYC-012:
`Reference QA-ID-D-0004 does not match the name.`

### 2.4 Wallet numbers

Wallet numbers are 11 digits with a check digit and are created by the server when KYC is approved. **Do not invent them.** After each approval, copy the number from My Wallet → Wallet details → **Copy**, and write it here in your execution copy:

| Key | Wallet number (fill in) | Tier |
| --- | --- | --- |
| CUST-A | | Basic |
| CUST-B | | Verified |
| CUST-C | | Basic |

Numbers for the negative lookups:

| Purpose | Value |
| --- | --- |
| Wrong format: 10 digits | `1234567890` |
| Wrong format: letters | `12345abc901` |
| Wrong format: spaces inside | `123 456 789 01` |
| Well-formed but almost certainly unknown | change the **last** digit of CUST-C's wallet number (wrong check digit, same 404) |
| The caller's own number | CUST-A's own wallet number while signed in as CUST-A |

## 3. Money plan for the reusable scenario

The cases are ordered so that one set of balances carries the whole run. Use these exact amounts; the boundary cases depend on them.

### 3.1 CUST-A (tier Basic), all on one Bangkok day

| Step | Case | Action | Amount | A available after | Notes |
| --- | --- | --- | --- | --- | --- |
| 1 | TC-DEP-001 | Deposit with the note `Salary test March` | 100,000.00 | 100,000.00 | maximum per transaction (boundary) |
| 2 | TC-DEP-003 | Deposit 99.99 | refused | 100,000.00 | `INVALID_AMOUNT` |
| 3 | TC-DEP-003 | Deposit | 100.00 | 100,100.00 | minimum (boundary) |
| 4 | TC-DEP-004 | Deposit 100,000.01 | refused | 100,100.00 | `SINGLE_LIMIT_EXCEEDED` |
| 5 | TC-DEP-005 | Deposit | 99,900.00 | 200,000.00 | daily total exactly 200,000.00 (boundary) |
| 6 | TC-DEP-005 | Deposit 100.00 | refused | 200,000.00 | `DAILY_LIMIT_EXCEEDED` |
| 7 | TC-WDR-001 | Withdraw | 30,000.00 | 170,000.00 | maximum per transaction (boundary) |
| 8 | TC-WDR-002 | Withdraw 30,000.01 | refused | 170,000.00 | `SINGLE_LIMIT_EXCEEDED` |
| 9 | TC-WDR-003 | Withdraw 99.99 | refused | 170,000.00 | `INVALID_AMOUNT` |
| 10 | TC-WDR-004 | Withdraw | 20,000.00 | 150,000.00 | daily total exactly 50,000.00 (boundary) |
| 11 | TC-WDR-004 | Withdraw 100.00 | refused | 150,000.00 | `DAILY_LIMIT_EXCEEDED` |
| 12 | TC-TRF-005 | Transfer 0.99 to C | refused | 150,000.00 | `INVALID_AMOUNT`, no risk assessment |
| 13 | TC-TRF-006 | Transfer 50,000.01 to C | refused | 150,000.00 | `SINGLE_LIMIT_EXCEEDED`, no risk assessment |
| 14 | TC-RSK-001 | T1: transfer to C | 1.00 | 149,999.00 | **starts the 10-minute window** |
| 15 | TC-RSK-002 | T2: transfer to C | 1.00 | 149,998.00 | |
| 16 | TC-RSK-003 | T3: transfer to B | 40,000.01 | 109,997.99 (reserved 40,000.01) | held for review, score 80 |
| 17 | TC-RSK-004 | T4: transfer to B, then cancel | 40,000.01 | 109,997.99 (reserved back to 40,000.01) | held, then cancelled by the sender |
| 18 | TC-RSK-005 | T5: transfer to B | 40,000.01 | 109,997.99 | refused by the risk rules, score 90 |
| 19 | TC-REV-003 | COMPLIANCE approves T3 | — | 109,997.99 (reserved 0.00) | B receives 40,000.01 |
| 20 | TC-TRF-010 | Transfer to C, **at least 10 minutes after T5** | 50,000.00 | 59,997.99 | completes (Monitor, score 50); transfer used today 90,002.01. Sent sooner, the frequency rule would add 25 and hold it |
| 21 | TC-TRF-011 | Transfer 10,000.00 to C | refused | 59,997.99 | `DAILY_LIMIT_EXCEEDED` (90,002.01 + 10,000.00 > 100,000.00) |
| 22 | TC-TRF-011 | Transfer to C | 9,997.99 | 50,000.00 | daily total exactly 100,000.00 (boundary) |

**Why T3 to T5 get these scores.** The figures below assume CUST-A's wallet is younger than 24 hours and that T1 to T5 all happen within 10 minutes of T1:

| Transfer | Wallet age | Frequency (count) | Amount | New recipient | Score | Result |
| --- | --- | --- | --- | --- | --- | --- |
| T1 → C 1.00 | 20 | 0 (1) | 0 | 15 | 35 | Completed |
| T2 → C 1.00 | 20 | 0 (2) | 0 | 0 (T1 completed) | 20 | Completed |
| T3 → B 40,000.01 | 20 | 15 (3) | 30 | 15 | 80 | Held for review |
| T4 → B 40,000.01 | 20 | 15 (4) | 30 | 15 (T3 not completed) | 80 | Held, then cancelled |
| T5 → B 40,000.01 | 20 | 25 (5) | 30 | 15 | 90 | Refused (BLOCKED) |

T5 must be sent **after** T4 is cancelled. If T4 were still held, T5 would push the reserved and used total to 120,002.03, above the Basic daily limit of 100,000.00, and T5 would be refused with `DAILY_LIMIT_EXCEEDED` before the risk step.

If CUST-A's wallet is **older than 24 hours but younger than 7 days**, the age weight is 10. T3 and T4 then score 70, which is still Manual review. T5 scores 80 and is held instead of blocked. To get a block, send the blocked transfer as the 8th within 10 minutes (10 + 35 + 30 + 15 = 90), or start again with a newer wallet. If the 10-minute window runs out, wait 10 minutes for the count to fall back to zero and restart from T1.

### 3.2 CUST-B (tier Verified)

| Step | Case | Action | Amount | B available after |
| --- | --- | --- | --- | --- |
| 1 | TC-REV-003 | receives T3 from A | +40,000.01 | 40,000.01 |
| 2 | TC-REV-005 | Deposit | 50,000.00 | 90,000.01 |
| 3 | TC-REV-005 | H-B1: transfer to A (starts B's window) | 1.00 | 90,000.00 |
| 4 | TC-REV-005 | H-B2: transfer to A | 1.00 | 89,999.00 |
| 5 | TC-REV-005 | H-B3: transfer to C | 40,000.01 | 49,998.99 (reserved 40,000.01) |
| 6 | TC-REV-005 | H-B4: transfer to C | 40,000.01 | 9,998.98 (reserved 80,000.02) |
| 7 | TC-REV-006 | COMPLIANCE rejects H-B4 | — | 49,998.99 (reserved 40,000.01) |
| 8 | TC-REV-007 | ADMIN freezes C, COMPLIANCE approves H-B3, which is rejected instead | — | 89,999.00 (reserved 0.00) |
| 9 | TC-STF-002 | Deposit (the Dashboard refresh check) | 100.00 | 90,099.00 |

H-B1 to H-B4 must be sent within 10 minutes. H-B1 scores 35 (wallet age 20 + new recipient 15), so it completes. H-B2 scores 20 (A is no longer new), so it also completes. H-B3 and H-B4 each score 20 + 15 + 30 + 15 = 80 and are held. The decisions on H-B3 and H-B4 can be made at any time within the 24-hour review window.

### 3.3 CUST-C (tier Basic)

| Step | Case | Action | Amount | C available after |
| --- | --- | --- | --- | --- |
| 1 | TC-DEP-008 / -010 | Deposit (double-clicked Confirm) | 500.00 | 500.00 |
| 2 | TC-WDR-005 | Withdraw 1,000.00 | refused | 500.00 (`INSUFFICIENT_BALANCE`) |
| 3 | TC-TRF-012 | Transfer 600.00 to A, before T1 | refused | 500.00 (`INSUFFICIENT_BALANCE`) |
| 4 | TC-RSK-001, -002 | receives T1 and T2 | +2.00 | 502.00 |
| 5 | TC-TRF-010, -011 | receives 50,000.00 and 9,997.99 | +59,997.99 | 60,499.99 |

## 4. Text inputs for validation

| Purpose | Value |
| --- | --- |
| Password 11 characters (too short) | `Short-Pass1` |
| Password exactly 12 characters (minimum) | `Twelve-Char1` |
| Password 128 characters (maximum) | the letter `a` 120 times followed by `Pass-123` |
| Password 129 characters | the 128-character value plus `x` |
| Mobile number without `+` | `0812345678` |
| Mobile number too short | `+6681234` (7 digits) |
| Mobile number valid | `+66812345678` |
| Email without `@` | `alice.qa.example.test` |
| Future date of birth | tomorrow's date |
| Unknown country code | `XX` |
| Country code with a digit | `T1` |
| Document reference 51 characters | `QA-` followed by 48 × `9` |
| Name without a letter | `12345` |
| Deposit note without a letter or digit | `!!!` |
| Deposit note 101 characters | 101 × `n` |
| Transfer description 141 characters | 141 × `d` |
| Transfer description with an emoji (1 code point each) | `Lunch 🍜` (allowed) |
| Staff reason 501 characters | 501 × `r` |
| Staff reason without a letter or digit | `---` |
| Investigation outcome | `Reviewed with the sender; activity was a test sequence. No further action.` |
| Freeze reason | `QA test: freeze requested during the manual test run.` |
| Unfreeze reason | `QA test: checks completed, wallet released.` |
| Transfer reject reason (staff only) | `QA test: recipient details need confirmation.` |
| Audit-log resource | `WALLET` (valid), `wallet` (invalid: lower case) |

## 5. API test helpers

The API-only cases use `curl` from Git Bash or another POSIX shell. Use `http://localhost:5173/api/v1` (through nginx, as the browser does) or `http://127.0.0.1:8080/api/v1` (direct).

```bash
API=http://localhost:5173/api/v1

# Sign in and keep the access token (valid 15 minutes). Repeat when it expires.
TOKEN_A=$(curl -s -X POST "$API/auth/login" \
  -H 'Content-Type: application/json' \
  -d '{"email":"alice.qa@example.test","password":"AliceQa-Pass-001"}' \
  | sed -E 's/.*"accessToken":"([^"]+)".*/\1/')

# A new Idempotency-Key (UUID v4)
KEY=$(cat /proc/sys/kernel/random/uuid 2>/dev/null || powershell -NoProfile -Command "[guid]::NewGuid().ToString()")
```

Never paste a token, a password or an OTP into a bug report. Refer to the account key (CUST-A) instead.

## 6. Database access (read-only checks)

```bash
docker compose exec postgres psql -U wallet -d wallet
```

Run only `SELECT` statements, inside `BEGIN READ ONLY; … ROLLBACK;`. The one exception is TC-DATA-004, which runs a refused `UPDATE` inside a transaction that is rolled back. Never run `DELETE`, `TRUNCATE`, `DROP` or `scripts/dev-down.sh --purge` during a test run.
