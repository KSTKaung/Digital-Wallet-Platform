# Manual test cases: Digital Wallet portfolio MVP

| Item | Value |
| --- | --- |
| Document | Manual test cases |
| Version | 1.1 (Draft) |
| Baseline | `main` at `3d1d1cb` (PR 19 merged 2026-12-28); version 1.0 was written at `f48ed40` (PR 15) |
| Related | [MANUAL_TEST_PLAN.md](MANUAL_TEST_PLAN.md) · [TEST_DATA.md](TEST_DATA.md) · [BUG_REPORT_TEMPLATE.md](BUG_REPORT_TEMPLATE.md) · [TEST_EXECUTION_SUMMARY.md](TEST_EXECUTION_SUMMARY.md) |

## How to use this document

- The cases are listed **in execution order**. Phases follow [MANUAL_TEST_PLAN.md §5](MANUAL_TEST_PLAN.md#5-execution-order-and-dependencies). Each case reuses the accounts and data from the earlier ones.
- **Execution** says where the case runs:
  - **Browser**: the web app at `http://localhost:5173`, with Mailpit at `http://127.0.0.1:8025`.
  - **API**: `curl`, see [TEST_DATA.md §5](TEST_DATA.md#5-api-test-helpers).
  - **DB**: read-only `psql`, see [TEST_DATA.md §6](TEST_DATA.md#6-database-access-read-only-checks).
  - **Log**: `docker compose logs backend`.
- Account keys (CUST-A, ADMIN …), passwords, amounts and wallet numbers refer to [TEST_DATA.md](TEST_DATA.md).
- Texts in "double quotes" are the exact texts in the code. An ellipsis (…) inside a quote stands for the rest of the sentence, which is shown in full where it matters.
- Amounts are shown as the UI formats them, for example `100,000.00 THB`.
- Fill in **Actual result**, **Status** (Not Tested / Pass / Fail / Blocked) and **Notes / Bug ID** for every case.

## Phase 0: Environment

### TC-ENV-001 · The stack starts healthy and the web app reports the service as up

| Module | Priority | Test type | Execution | Required role |
| --- | --- | --- | --- | --- |
| Environment | P0 | Smoke | Browser, Log | Anonymous |

**Preconditions:** [MANUAL_TEST_PLAN.md §4.2](MANUAL_TEST_PLAN.md#42-first-start) is done; the database volume is new.
**Test data:** none.

| # | Step | Expected result |
| --- | --- | --- |
| 1 | Run `docker compose up -d --build --wait` in the repository root | The command ends without an error |
| 2 | Run `docker compose ps` | `postgres`, `backend`, `frontend` and `mailpit` are listed and running (healthy where a health check exists) |
| 3 | Run `docker compose logs backend \| grep -i "flyway\|Started"` | Flyway reports the migrations up to version 15; the application reports that it started. No `ERROR` line about missing secrets |
| 4 | Open `http://localhost:5173` | Page "Home" opens; tab title "Home · Digital Wallet"; the public header shows the brand, the badge "Demo — simulated money", and **Sign in** and **Register** |
| 5 | Look at the "Service status" area | It shows "The service is up" |

**Final expected result:** all four services run, the migrations are applied and the web app reaches the backend.

| Actual result | Status | Notes / Bug ID |
| --- | --- | --- |
|  | Not Tested |  |

### TC-ENV-002 · Mailpit, the health endpoint and the OpenAPI document are reachable

| Module | Priority | Test type | Execution | Required role |
| --- | --- | --- | --- | --- |
| Environment | P2 | Smoke | API, Browser | Anonymous |

**Preconditions:** TC-ENV-001 passed.
**Test data:** none.

| # | Step | Expected result |
| --- | --- | --- |
| 1 | Open `http://127.0.0.1:8025` | The Mailpit inbox opens (empty on a new volume) |
| 2 | Run `curl -s http://localhost:5173/actuator/health` | A JSON body with `"status":"UP"` |
| 3 | Run `curl -s -o /dev/null -w "%{http_code}\n" http://127.0.0.1:8080/v3/api-docs` | `200` (the `local` profile is active) |

**Final expected result:** the supporting services needed by the other cases are reachable.

| Actual result | Status | Notes / Bug ID |
| --- | --- | --- |
|  | Not Tested |  |

### TC-ENV-003 · The OpenAPI document describes the deployed contract (PR 19)

| Module | Priority | Test type | Execution | Required role |
| --- | --- | --- | --- | --- |
| Environment · API contract | P2 | Smoke · Configuration | API | Anonymous |

**Preconditions:** TC-ENV-002 passed (the `local` profile is active).
**Test data:** save the document once: `curl -s http://127.0.0.1:8080/v3/api-docs > api-docs.json`.

| # | Step | Expected result |
| --- | --- | --- |
| 1 | `grep -o '"servers":\[[^]]*\]' api-docs.json` | One server with `"url":"/"` and the description "The same origin as the web app": calls go to the address the document was read from, never to a fixed host |
| 2 | `grep -c '"x-contract-' api-docs.json` | `0`: no internal marker is left in the document |
| 3 | `grep -o '"enum":\["THB"\]' api-docs.json \| wc -l` | `3`: the deposit, withdrawal and transfer requests allow only THB |
| 4 | `grep -o 'refresh_token=<token>; Path=/api/v1/auth; Max-Age=[^"]*' api-docs.json` | 2 lines (sign-in and refresh), each with `Expires`, `Secure`, `HttpOnly` and `SameSite=Strict`; TC-SES-014 compares them with the real header |
| 5 | `grep -o '"413"' api-docs.json \| wc -l`, then `grep -o '"operationId"' api-docs.json \| wc -l` | Both `50`: every operation documents the `413` answer (checked against the server in TC-VAL-011) |
| 6 | `grep -o '"X-Correlation-Id"' api-docs.json \| wc -l` | More than 50: the header is documented on every response |
| 7 | Optional: compare `api-docs.json` with the committed `openapi/openapi.json` in a JSON diff tool | No difference apart from key order and formatting (CI checks the same) |
| 8 | Delete `api-docs.json` | — |

**Final expected result:** the served document is the committed contract: one same-origin server, no internal markers, and the cookie, currency, 413 and correlation-header facts that later cases check against the server.

| Actual result | Status | Notes / Bug ID |
| --- | --- | --- |
|  | Not Tested |  |

## Phase 1: Registration, verification, sign-in and sessions

### TC-AUTH-001 · The signed-out Home shows the welcome card and its links

| Module | Priority | Test type | Execution | Required role |
| --- | --- | --- | --- | --- |
| Registration | P2 | UI/UX | Browser | Anonymous |

**Preconditions:** signed out.
**Test data:** none.

| # | Step | Expected result |
| --- | --- | --- |
| 1 | Open `http://localhost:5173/` | h1 "Home", then a card with the h2 "Welcome to Digital Wallet" |
| 2 | Read the card | Three steps: "Create an account and verify your email.", "Get verified with KYC: your wallet is created when your application is approved.", "Then deposit, withdraw and send THB to other wallets.", and a simulated-money note |
| 3 | Click **Create an account** | Page `/register` opens: tab title "Create account · Digital Wallet", h1 "Create an account" |
| 4 | Go back, click **Sign in** in the card | Page `/login` opens (tab title "Sign in · Digital Wallet") |

**Final expected result:** a new visitor sees what the app does and can reach registration and sign-in.

| Actual result | Status | Notes / Bug ID |
| --- | --- | --- |
|  | Not Tested |  |

### TC-AUTH-002 · Register CUST-A

| Module | Priority | Test type | Execution | Required role |
| --- | --- | --- | --- | --- |
| Registration | P0 | Happy path | Browser | Anonymous |

**Preconditions:** signed out; no account exists for CUST-A's email.
**Test data:** CUST-A: Email `alice.qa@example.test`, Mobile number `+66810000001`, Password and Confirm password `AliceQa-Pass-001`.

| # | Step | Expected result |
| --- | --- | --- |
| 1 | Open `/register` | The form shows Email, Mobile number (hint "International format with country code, for example +66812345678."), Password (hint "12 to 128 characters."), Confirm password, the legend "Fields marked * are required." and the button **Create account** |
| 2 | Fill in the four fields with the test data | Values are accepted while typing (checks run only on submit) |
| 3 | Click **Create account** | The button shows "Creating account…" and is disabled while the request runs |
| 4 | Wait for the answer | The page moves to `/verify` (tab title "Verify your account · Digital Wallet"). The intro reads "Enter the 6-digit code we sent to alice.qa@example.test." Email and password fields are **not** shown |
| 5 | Open Mailpit | One email to `alice.qa@example.test` with the subject "Your verification code", containing a 6-digit code |

**Final expected result:** the account is created as pending verification and a code is emailed. Keep the `/verify` tab open for TC-AUTH-003.

| Actual result | Status | Notes / Bug ID |
| --- | --- | --- |
|  | Not Tested |  |

### TC-AUTH-003 · Verify CUST-A with the emailed code

| Module | Priority | Test type | Execution | Required role |
| --- | --- | --- | --- | --- |
| Email verification | P0 | Happy path · State transition | Browser | Anonymous |

**Preconditions:** TC-AUTH-002 done, within 5 minutes of the email.
**Test data:** the code from the "Your verification code" email.

| # | Step | Expected result |
| --- | --- | --- |
| 1 | On `/verify`, read the Verification code field | Hint "The 6-digit code from our email. A code expires 5 minutes after it is sent." The resend button "Send a new code" is disabled, with "You can request a new code in N seconds." counting down from 60 |
| 2 | Type the code and click **Verify** | The button shows "Verifying…" |
| 3 | Wait for the answer | "Account verified" is shown and focused, with a **Sign in** link. The user is **not** signed in (the header still shows Sign in and Register) |
| 4 | Click **Sign in**, sign in with CUST-A | Sign-in succeeds (detailed in TC-SES-001) |

**Final expected result:** the account moves from `PENDING_VERIFICATION` to active and can sign in.

| Actual result | Status | Notes / Bug ID |
| --- | --- | --- |
|  | Not Tested |  |

### TC-AUTH-004 · Register and verify CUST-B and CUST-D (data preparation)

| Module | Priority | Test type | Execution | Required role |
| --- | --- | --- | --- | --- |
| Registration | P1 | Happy path | Browser | Anonymous |

**Preconditions:** signed out (sign out CUST-A, or use the private window).
**Test data:** CUST-B and CUST-D from [TEST_DATA.md §2.2](TEST_DATA.md#22-customer-accounts-created-during-the-tests).

| # | Step | Expected result |
| --- | --- | --- |
| 1 | Register CUST-B as in TC-AUTH-002 | `/verify` opens with "Enter the 6-digit code we sent to ben.qa@example.test." |
| 2 | Verify with the code from Mailpit | "Account verified" |
| 3 | Repeat steps 1–2 for CUST-D | "Account verified" |

**Final expected result:** CUST-B and CUST-D are verified customer accounts.

| Actual result | Status | Notes / Bug ID |
| --- | --- | --- |
|  | Not Tested |  |

### TC-AUTH-005 · "Send a new code": cooldown, and the new code replaces the old one (CUST-C)

| Module | Priority | Test type | Execution | Required role |
| --- | --- | --- | --- | --- |
| Email verification | P1 | Business rule · Boundary | Browser | Anonymous |

**Preconditions:** signed out; CUST-C not registered yet.
**Test data:** CUST-C.

| # | Step | Expected result |
| --- | --- | --- |
| 1 | Register CUST-C | `/verify` opens; "Send a new code" is disabled and "You can request a new code in N seconds." counts down from 60 |
| 2 | Note the code of the first email (code 1). Wait until the countdown reaches 0 | The button becomes enabled |
| 3 | Click **Send a new code** | The button shows "Sending…", then the notice "If this email is waiting for a code, we have sent a new one. A new code replaces the old one and expires after 5 minutes." The countdown restarts at 60 |
| 4 | In Mailpit, open the second "Your verification code" email (code 2) | Code 2 is a different 6-digit code |
| 5 | Enter **code 1** and click **Verify** | "The code is wrong or has expired. Check the latest email we sent, or request a new code." |
| 6 | Enter **code 2** and click **Verify** | "Account verified" |

**Final expected result:** a resend is possible only after 60 seconds, and only the newest code works.

| Actual result | Status | Notes / Bug ID |
| --- | --- | --- |
|  | Not Tested |  |

### TC-AUTH-006 · Register form validation and password length boundaries

| Module | Priority | Test type | Execution | Required role |
| --- | --- | --- | --- | --- |
| Registration | P1 | Negative · Boundary · Validation | Browser | Anonymous |

**Preconditions:** signed out.
**Test data:** [TEST_DATA.md §4](TEST_DATA.md#4-text-inputs-for-validation); email `boundary.qa@example.test` for the last step.

| # | Step | Expected result |
| --- | --- | --- |
| 1 | Open `/register` and click **Create account** with every field empty | "Enter your email address.", "Enter your mobile number.", "Enter a password.", "Enter the password again." The focus moves to Email (the first invalid field), which has a red border |
| 2 | Email `alice.qa.example.test` (no `@`) | "Enter an email address like name@example.com." |
| 3 | Mobile number `0812345678`, then `+6681234` | Both: "Enter the number in international format, for example +66812345678." |
| 4 | Password `Short-Pass1` (11 characters) | "Password must be 12 to 128 characters." |
| 5 | Password the 129-character value | "Password must be 12 to 128 characters." |
| 6 | Password `Twelve-Char1`, Confirm password `Twelve-Char2` | "The passwords do not match." |
| 7 | Correct every field: Email `boundary.qa@example.test`, Mobile number `+66812345678`, Password and Confirm password `Twelve-Char1` (exactly 12), submit | No field error; `/verify` opens (the 12-character minimum is accepted) |
| 8 | Check that the values were kept after each failed submit (steps 1–6) | The typed values stay in the fields after a refused submit |

**Final expected result:** every client rule shows its message on its own field; 12 characters is accepted, 11 and 129 are refused. The `boundary.qa` account stays unverified and is removed after 24 hours.

| Actual result | Status | Notes / Bug ID |
| --- | --- | --- |
|  | Not Tested |  |

### TC-AUTH-007 · Registering an existing email gets the identical answer and warns the owner

| Module | Priority | Test type | Execution | Required role |
| --- | --- | --- | --- | --- |
| Registration | P0 | Negative · Security (no existence disclosure) | Browser | Anonymous |

**Preconditions:** CUST-A is verified (TC-AUTH-003).
**Test data:** Email `alice.qa@example.test`, Mobile number `+66819999999`, Password `Another-Pass-999`.

| # | Step | Expected result |
| --- | --- | --- |
| 1 | Register with the test data | Same behaviour as a new registration: `/verify` opens with "Enter the 6-digit code we sent to alice.qa@example.test." No message says that the account exists |
| 2 | Open Mailpit | CUST-A has an email "Registration attempt on your account". No "Your verification code" email was sent for this attempt |
| 3 | Sign in as CUST-A with the **original** password `AliceQa-Pass-001` | Sign-in succeeds: the attempt changed nothing |
| 4 | Sign out, then try to sign in with `Another-Pass-999` | "Email or password is incorrect, or the account is temporarily locked. Check your details or try again later." |

**Final expected result:** the answer does not reveal that the email is registered, the owner is warned by email, and the account is unchanged.

| Actual result | Status | Notes / Bug ID |
| --- | --- | --- |
|  | Not Tested |  |

### TC-AUTH-008 · A wrong or badly formed verification code is refused

| Module | Priority | Test type | Execution | Required role |
| --- | --- | --- | --- | --- |
| Email verification | P1 | Negative · Validation | Browser | Anonymous |

**Preconditions:** CUST-E registered (do step 1 now), not verified.
**Test data:** CUST-E; codes `12345`, `abcdef`, and one wrong 6-digit code.

| # | Step | Expected result |
| --- | --- | --- |
| 1 | Register CUST-E | `/verify` opens |
| 2 | Click **Verify** with the field empty | "Enter the 6-digit code." |
| 3 | Enter `12345` and click **Verify** | "The code is 6 digits." (no request is sent) |
| 4 | Enter `abcdef` | "The code is 6 digits." |
| 5 | Enter a wrong 6-digit code (change one digit of the emailed code) | "The code is wrong or has expired. Check the latest email we sent, or request a new code." |

**Final expected result:** the client checks the format; the server's refusal is one generic message.

| Actual result | Status | Notes / Bug ID |
| --- | --- | --- |
|  | Not Tested |  |

### TC-AUTH-009 · After 5 wrong codes the correct code no longer works (CUST-E)

| Module | Priority | Test type | Execution | Required role |
| --- | --- | --- | --- | --- |
| Email verification | P1 | Business rule · Boundary | Browser | Anonymous |

**Preconditions:** TC-AUTH-008 done (1 wrong attempt used on the current code), within 5 minutes of the code.
**Test data:** CUST-E's current code and 4 more wrong codes.

| # | Step | Expected result |
| --- | --- | --- |
| 1 | Enter wrong 6-digit codes until 5 wrong attempts in total have been made on this code | Each time: "The code is wrong or has expired. …" |
| 2 | Enter the **correct** code | The same message: the code is used up after 5 attempts |
| 3 | Do not request a new code | CUST-E stays unverified for TC-AUTH-011 and TC-ADM-003 |

**Final expected result:** a code allows at most 5 attempts, and the refusal after the cap looks like any other wrong code.

| Actual result | Status | Notes / Bug ID |
| --- | --- | --- |
|  | Not Tested |  |

### TC-AUTH-010 · A direct visit to /verify asks for email, password and code

| Module | Priority | Test type | Execution | Required role |
| --- | --- | --- | --- | --- |
| Email verification | P2 | UI/UX | Browser | Anonymous |

**Preconditions:** signed out; open a new tab (the registration hand-off is in memory only).
**Test data:** none.

| # | Step | Expected result |
| --- | --- | --- |
| 1 | Type `http://localhost:5173/verify` in a new tab | The intro reads "Enter your email, your password and the 6-digit code from our email." Fields: Email, Password (hint "The password you chose when you registered."), Verification code |
| 2 | Look at the resend control | "Send a new code" is enabled at once (the countdown starts at 0 on a direct visit) |
| 3 | Click **Send a new code** with the Email empty | The Email field shows "Enter your email address." |
| 4 | Look below the form | "Forgot the password you registered with?" with a **Register again** link |

**Final expected result:** a user who lost the registration tab can still verify.

| Actual result | Status | Notes / Bug ID |
| --- | --- | --- |
|  | Not Tested |  |

### TC-AUTH-011 · An unverified account cannot sign in (CUST-E)

| Module | Priority | Test type | Execution | Required role |
| --- | --- | --- | --- | --- |
| Sign in | P0 | Negative · Security | Browser | Anonymous |

**Preconditions:** CUST-E is unverified (TC-AUTH-009).
**Test data:** CUST-E.

| # | Step | Expected result |
| --- | --- | --- |
| 1 | On `/login`, sign in as CUST-E with the correct password | "Email or password is incorrect, or the account is temporarily locked. Check your details or try again later." |
| 2 | Look at the Password field | It is cleared |

**Final expected result:** an unverified account is refused with the same message as a wrong password.

| Actual result | Status | Notes / Bug ID |
| --- | --- | --- |
|  | Not Tested |  |

### TC-AUTH-012 · API: register answers 201 with the same body for a new and an existing email

| Module | Priority | Test type | Execution | Required role |
| --- | --- | --- | --- | --- |
| Registration | P1 | Security (no existence disclosure) | API | Anonymous |

**Preconditions:** CUST-A exists.
**Test data:** a new email `api.new.qa@example.test`; the existing `alice.qa@example.test`.

| # | Step | Expected result |
| --- | --- | --- |
| 1 | `curl -s -i -X POST $API/auth/register -H 'Content-Type: application/json' -d '{"email":"api.new.qa@example.test","phoneNumber":"+66810000099","password":"ApiNew-Pass-0099"}'` | `201`, body `{"email":"api.new.qa@example.test","status":"PENDING_VERIFICATION"}` |
| 2 | Same request with `"email":"alice.qa@example.test"` | `201`, body `{"email":"alice.qa@example.test","status":"PENDING_VERIFICATION"}`: the same shape and status |
| 3 | Compare the response headers of both | No header or body field tells the two apart (apart from the correlation id and the date) |

**Final expected result:** the API does not reveal whether an email is registered.

| Actual result | Status | Notes / Bug ID |
| --- | --- | --- |
|  | Not Tested |  |

### TC-AUTH-013 · A verification code expires after 5 minutes

| Module | Priority | Test type | Execution | Required role |
| --- | --- | --- | --- | --- |
| Email verification | P2 | Boundary · Time-dependent | Browser | Anonymous |

**Preconditions:** run in phase 10. A new unverified registration, for example `expiry.qa@example.test`.
**Test data:** the code from the email.

| # | Step | Expected result |
| --- | --- | --- |
| 1 | Register `expiry.qa@example.test` and note the time of the email | `/verify` opens |
| 2 | Wait 5 minutes and 30 seconds, then enter the code | "The code is wrong or has expired. Check the latest email we sent, or request a new code." |
| 3 | Click **Send a new code**, enter the new code at once | "Account verified" |

**Final expected result:** a code is valid for 5 minutes; a new code works.

| Actual result | Status | Notes / Bug ID |
| --- | --- | --- |
|  | Not Tested |  |

### TC-SES-001 · A customer signs in and lands on the Overview with the KYC notice

| Module | Priority | Test type | Execution | Required role |
| --- | --- | --- | --- | --- |
| Sign in | P0 | Happy path | Browser | CUSTOMER |

**Preconditions:** CUST-A is verified and has no KYC application yet.
**Test data:** CUST-A.

| # | Step | Expected result |
| --- | --- | --- |
| 1 | Open `/login` | Fields Email and Password, button **Sign in**, links "Forgot your password?" and "New here? Create an account" |
| 2 | Sign in as CUST-A | The page moves to `/`: h1 "Overview" |
| 3 | Look at the Overview | No balance cards; a notice asks to complete KYC ("Complete KYC to continue." or the KYC status notice), with a link to the KYC page |
| 4 | Look at the navigation (a window at least 1024 px wide) | Sidebar: Overview · My Wallet · Deposit · Withdrawal · Transfer; *Activity*: Transactions; *Account*: Profile · Verification · Security |
| 5 | Open the profile menu in the top bar | It shows the role label "Customer", **Security** and **Sign out**; no email or name |

**Final expected result:** a customer without KYC is signed in and directed to KYC.

| Actual result | Status | Notes / Bug ID |
| --- | --- | --- |
|  | Not Tested |  |

### TC-SES-002 · ADMIN signs in and lands on the Dashboard

| Module | Priority | Test type | Execution | Required role |
| --- | --- | --- | --- | --- |
| Sign in | P0 | Happy path · Role | Browser | ADMIN |

**Preconditions:** staff accounts were created at start-up.
**Test data:** ADMIN.

| # | Step | Expected result |
| --- | --- | --- |
| 1 | In the private window, sign in as ADMIN | The page moves to `/admin`: h1 "Dashboard"; the brand area shows "Staff console" |
| 2 | Look at the Dashboard | An **Administration** section with "Updated {time}" and **Refresh**, the cards **Customers**, **Today's completed movements**, **Transfers not completed today**, **Waiting now** and **Reconciliation** (PR 18), then task cards **Wallet management** and **Audit log** with links "Go to Wallet management" and "Go to Audit log". No Reviews section |
| 3 | Look at the navigation | *Overview*: Dashboard; *Wallets*: Wallet management; *Oversight*: Audit log; *Account*: Account settings |
| 4 | Open the profile menu | Role label "Administrator", **Account settings**, **Sign out** |

**Final expected result:** ADMIN sees only the administration screens.

| Actual result | Status | Notes / Bug ID |
| --- | --- | --- |
|  | Not Tested |  |

### TC-SES-003 · COMPLIANCE signs in and lands on the Dashboard

| Module | Priority | Test type | Execution | Required role |
| --- | --- | --- | --- | --- |
| Sign in | P0 | Happy path · Role | Browser | COMPLIANCE_OFFICER |

**Preconditions:** staff accounts exist; sign out ADMIN first.
**Test data:** COMPLIANCE.

| # | Step | Expected result |
| --- | --- | --- |
| 1 | Sign in as COMPLIANCE | `/admin`, h1 "Dashboard" |
| 2 | Look at the Dashboard | A **Reviews** section with "Updated {time}", **Refresh**, and the cards **Pending KYC**, **Held transfers**, **Open investigations**. On a new database each shows 0 and "Nothing waiting." where applicable. No Administration section |
| 3 | Look at the navigation | *Overview*: Dashboard; *Reviews*: KYC reviews · Transfer reviews · Investigations; *Oversight*: Audit log; *Account*: Account settings |
| 4 | Open the profile menu | Role label "Compliance officer" |

**Final expected result:** COMPLIANCE sees only the review screens and the audit log.

| Actual result | Status | Notes / Bug ID |
| --- | --- | --- |
|  | Not Tested |  |

### TC-SES-004 · A wrong password and an unknown email get the same message

| Module | Priority | Test type | Execution | Required role |
| --- | --- | --- | --- | --- |
| Sign in | P0 | Negative · Security | Browser | Anonymous |

**Preconditions:** signed out. Use CUST-A for at most 2 wrong attempts so it stays well under the lockout.
**Test data:** CUST-A with the password `Wrong-Pass-0001`; the unknown email `nobody.qa@example.test`.

| # | Step | Expected result |
| --- | --- | --- |
| 1 | Click **Sign in** with both fields empty | "Enter your email address." and "Enter your password." |
| 2 | Sign in as CUST-A with `Wrong-Pass-0001` | "Email or password is incorrect, or the account is temporarily locked. Check your details or try again later." The Password field is cleared |
| 3 | Sign in as `nobody.qa@example.test` with any password | The identical message |
| 4 | Sign in as CUST-A with the right password | Success; the wrong attempt did not lock the account |

**Final expected result:** the message never says which part was wrong.

| Actual result | Status | Notes / Bug ID |
| --- | --- | --- |
|  | Not Tested |  |

### TC-SES-005 · Sign out

| Module | Priority | Test type | Execution | Required role |
| --- | --- | --- | --- | --- |
| Sessions | P0 | Happy path | Browser | CUSTOMER |

**Preconditions:** CUST-A is signed in at `http://localhost:5173`.
**Test data:** none.

| # | Step | Expected result |
| --- | --- | --- |
| 1 | Open the profile menu and click **Sign out** | The button shows "Signing out…" and is disabled while it runs |
| 2 | Wait | The page moves to `/login`; the public header (Sign in, Register) is shown; no "Sign-out could not be confirmed …" alert |
| 3 | Press the browser Back button | A guarded page is not shown with data; the user is sent to `/login` |
| 4 | Reload `/` | The signed-out Home (welcome card) is shown |

**Final expected result:** sign-out ends the session on the server and in the browser.

| Actual result | Status | Notes / Bug ID |
| --- | --- | --- |
|  | Not Tested |  |

### TC-SES-006 · The session survives a page reload at localhost

| Module | Priority | Test type | Execution | Required role |
| --- | --- | --- | --- | --- |
| Sessions | P1 | Happy path | Browser | CUSTOMER |

**Preconditions:** signed out.
**Test data:** CUST-A.

| # | Step | Expected result |
| --- | --- | --- |
| 1 | At `http://localhost:5173/login`, sign in as CUST-A | Overview |
| 2 | Press F5 | "Checking your session…" briefly, then the Overview again, still signed in |
| 3 | Open `http://localhost:5173/profile` in a new tab | The Profile opens signed in |

**Final expected result:** the refresh cookie restores the session after a reload and in a new tab.

| Actual result | Status | Notes / Bug ID |
| --- | --- | --- |
|  | Not Tested |  |

### TC-SES-007 · Using the app at 127.0.0.1 instead of localhost (PI-01)

| Module | Priority | Test type | Execution | Required role |
| --- | --- | --- | --- | --- |
| Sessions | P1 | Error and recovery · Configuration | Browser | CUSTOMER |

**Preconditions:** signed out everywhere.
**Test data:** CUST-A.

| # | Step | Expected result |
| --- | --- | --- |
| 1 | Open `http://127.0.0.1:5173/login` and sign in as CUST-A | Sign-in succeeds (sign-in itself is not an origin-checked endpoint) |
| 2 | Press F5 | **Expected from the code:** the silent refresh is refused (`403`; the CSRF origin check), so the user is signed out and lands on the sign-in page. Record exactly what happens |
| 3 | Sign in again and click **Sign out** | **Expected from the code:** the alert "Sign-out could not be confirmed, so you may still be signed in on this browser." Record exactly what happens |
| 4 | As ADMIN at `http://localhost:5173`, open the Audit log and choose the Action "Request refused by the CSRF check (CSRF_REFUSED)" | Rows with the action `CSRF_REFUSED`, resource `HTTP_REQUEST`, for steps 2–3 (if the behaviour matches the code) |

**Final expected result:** document the behaviour. With the default configuration, steps 2–3 behave as expected: `127.0.0.1:5173` is not usable for a full session, which the README now says (PI-01, resolved in PR 16). Optional check: with `APP_CORS_ALLOWED_ORIGINS=http://localhost:5173,http://127.0.0.1:5173` in `.env` and the backend recreated, the reload keeps the session and **Sign out** is confirmed; record the browser used.

| Actual result | Status | Notes / Bug ID |
| --- | --- | --- |
|  | Not Tested | PI-01 |

### TC-SES-008 · A signed-in user on the sign-in and registration pages

| Module | Priority | Test type | Execution | Required role |
| --- | --- | --- | --- | --- |
| Sessions | P2 | UI/UX | Browser | CUSTOMER, ADMIN |

**Preconditions:** CUST-A signed in (normal window); ADMIN signed in (private window).
**Test data:** none.

| # | Step | Expected result |
| --- | --- | --- |
| 1 | As CUST-A, open `/register`, then `/verify`, `/forgot-password`, `/reset-password` | Each sends the user to `/` (Overview) |
| 2 | As CUST-A, open `/login` | "You are signed in. Go to the home page" instead of the form |
| 3 | As ADMIN, open `/register` | Sent to `/admin` (Dashboard) |

**Final expected result:** signed-in users are not shown the public auth forms.

| Actual result | Status | Notes / Bug ID |
| --- | --- | --- |
|  | Not Tested |  |

### TC-SES-009 · A guarded page while signed out returns to it after sign-in

| Module | Priority | Test type | Execution | Required role |
| --- | --- | --- | --- | --- |
| Sessions | P1 | Happy path · Navigation | Browser | CUSTOMER |

**Preconditions:** signed out.
**Test data:** CUST-A.

| # | Step | Expected result |
| --- | --- | --- |
| 1 | Open `http://localhost:5173/profile` | "Checking your session…", then `/login` |
| 2 | Sign in as CUST-A | The page moves to `/profile`, not `/` |
| 3 | Sign out, open `/admin/kyc`, sign in as CUST-A | The user lands on `/` (a customer never lands on an `/admin` page) |

**Final expected result:** the return path is kept, except for pages the role cannot use.

| Actual result | Status | Notes / Bug ID |
| --- | --- | --- |
|  | Not Tested |  |

### TC-SES-010 · Five failed sign-ins lock the account for 15 minutes (CUST-D)

| Module | Priority | Test type | Execution | Required role |
| --- | --- | --- | --- | --- |
| Sign in | P0 | Business rule · Security | Browser | Anonymous |

**Preconditions:** CUST-D verified; no recent failed attempts. Run TC-PWD-001 straight after this case.
**Test data:** CUST-D; wrong password `Wrong-Pass-0004`.

| # | Step | Expected result |
| --- | --- | --- |
| 1 | Sign in as CUST-D with `Wrong-Pass-0004` five times | The generic message each time |
| 2 | Open Mailpit | CUST-D has an email "Your account has been locked" |
| 3 | Sign in with the **correct** password `DaoQa-Pass-0004` | The **same** generic message: the lock looks like a wrong password |
| 4 | Do not wait 15 minutes; go to TC-PWD-001 | — |

**Final expected result:** the fifth failure locks the account; a correct password is refused while it is locked; the owner is emailed.

| Actual result | Status | Notes / Bug ID |
| --- | --- | --- |
|  | Not Tested |  |

### TC-SES-011 · The idle warning and the idle sign-out

| Module | Priority | Test type | Execution | Required role |
| --- | --- | --- | --- | --- |
| Sessions | P2 | Time-dependent · UI/UX | Browser | CUSTOMER |

**Preconditions:** run in phase 10. CUST-A signed in, in one tab only.
**Test data:** none.

| # | Step | Expected result |
| --- | --- | --- |
| 1 | Leave the tab untouched (no mouse, keyboard or clicks) for about 24 minutes | A dialog "Are you still there?" with **Stay signed in** and **Sign out**, and the time left |
| 2 | Click **Stay signed in** | The dialog closes; the user stays signed in |
| 3 | Leave the tab untouched for about 29 minutes | The dialog appears at about 24 minutes; at about 29 minutes the user is signed out and lands on `/login` with "You were signed out after 30 minutes without activity." |

**Final expected result:** the session ends after inactivity, with a warning 5 minutes before.

| Actual result | Status | Notes / Bug ID |
| --- | --- | --- |
|  | Not Tested |  |

### TC-SES-012 · The profile menu works with the keyboard

| Module | Priority | Test type | Execution | Required role |
| --- | --- | --- | --- | --- |
| Sessions | P2 | UI/UX · Keyboard | Browser | CUSTOMER |

**Preconditions:** CUST-A signed in.
**Test data:** none.

| # | Step | Expected result |
| --- | --- | --- |
| 1 | Tab to the profile menu button and press Enter | The menu opens |
| 2 | Press Escape | The menu closes; the focus returns to the button |
| 3 | Open it again and press Tab until the focus leaves the menu | The menu closes |
| 4 | Open it and click outside it | The menu closes |

**Final expected result:** the menu opens and closes as a disclosure.

| Actual result | Status | Notes / Bug ID |
| --- | --- | --- |
|  | Not Tested |  |

### TC-SES-013 · The sign-in rate limit (10 requests per minute per IP)

| Module | Priority | Test type | Execution | Required role |
| --- | --- | --- | --- | --- |
| Sign in | P2 | Business rule · Error and recovery | Browser | Anonymous |

**Preconditions:** run last in phase 1. This blocks every auth call from this machine for up to a minute.
**Test data:** `nobody.qa@example.test` with any password.

| # | Step | Expected result |
| --- | --- | --- |
| 1 | Submit the sign-in form 11 times within one minute | Attempts 1–10: the generic 401 message. From attempt 11: a message that ends "Please wait N seconds and try again." |
| 2 | Wait the seconds shown, then sign in as CUST-A | Success |

**Final expected result:** auth calls are limited per IP and recover after the wait.

| Actual result | Status | Notes / Bug ID |
| --- | --- | --- |
|  | Not Tested |  |

### TC-SES-014 · API: the refresh cookie's attributes and the CSRF check on refresh and sign-out (PR 16, PR 19)

| Module | Priority | Test type | Execution | Required role |
| --- | --- | --- | --- | --- |
| Sessions | P0 | Negative · Security | API | CUSTOMER |

**Preconditions:** at least 60 seconds after TC-SES-013 (the auth rate limit, 10 calls per minute per IP, counts every step below). The default `APP_CORS_ALLOWED_ORIGINS` (not set in `.env`).
**Test data:** CUST-A. Keep the cookie value in a shell variable only; never paste it into a bug report.

| # | Step | Expected result |
| --- | --- | --- |
| 1 | `curl -s -i -X POST "$API/auth/login" -H 'Content-Type: application/json' -d '{"email":"alice.qa@example.test","password":"AliceQa-Pass-001"}'` | `200` with `accessToken`; one header `Set-Cookie: refresh_token=…; Path=/api/v1/auth; Max-Age=604800; Expires=<7 days ahead>; Secure; HttpOnly; SameSite=Strict`, the same attributes as TC-ENV-003 step 4. Set `RT` to the value between `refresh_token=` and the first `;`, and `TOKEN_A` to the access token |
| 2 | `curl -s -i -X POST "$API/auth/refresh" -H "Cookie: refresh_token=$RT" -H 'Origin: http://localhost:5173'` (no `X-Requested-With`) | `403`, `"errorCode":"FORBIDDEN"`, `"message":"Access denied"`; no `Set-Cookie` |
| 3 | The same with `-H 'X-Requested-With;'` (curl sends the header with an empty value) | The same `403` |
| 4 | The same with `-H 'X-Requested-With: XMLHttpRequest' -H 'Origin: http://127.0.0.1:5173'` | The same `403`: `127.0.0.1:5173` is not on the default allow-list (PI-01) |
| 5 | The same with `-H 'X-Requested-With: XMLHttpRequest'` and no `Origin` header | The same `403` |
| 6 | `curl -s -i -X POST "$API/auth/refresh" -H "Cookie: refresh_token=$RT" -H 'X-Requested-With: XMLHttpRequest' -H 'Origin: http://localhost:5173'` | `200` with a new `accessToken` and a new `Set-Cookie` with the same attributes (Max-Age at most 604800). Set `RT` and `TOKEN_A` to the new values |
| 7 | `curl -s -i -X POST "$API/auth/logout" -H "Authorization: Bearer $TOKEN_A" -H 'X-Requested-With: XMLHttpRequest' -H 'Origin: http://localhost:5173'` | `204`; `Set-Cookie: refresh_token=; Path=/api/v1/auth; Max-Age=0; Expires=Thu, 01 Jan 1970 00:00:00 GMT; Secure; HttpOnly; SameSite=Strict` |
| 8 | Repeat step 6 with the `RT` from step 6 | `401 UNAUTHORIZED`: the session has ended |
| 9 | As ADMIN, open the **Audit log** with Action "Request refused by the CSRF check (CSRF_REFUSED)" | Rows with resource `HTTP_REQUEST` for steps 2–5 (repeats within a minute may be merged into one row) |

**Final expected result:** refresh and sign-out work only with a non-blank `X-Requested-With` header and an allowed `Origin`, and the cookie carries exactly the documented attributes.

| Actual result | Status | Notes / Bug ID |
| --- | --- | --- |
|  | Not Tested | PI-01 |

## Phase 2: Password reset and change

### TC-PWD-001 · Reset the password of a locked account (CUST-D), which also clears the lockout

| Module | Priority | Test type | Execution | Required role |
| --- | --- | --- | --- | --- |
| Password reset | P0 | Happy path · State transition | Browser | Anonymous |

**Preconditions:** TC-SES-010 just locked CUST-D.
**Test data:** CUST-D; new password `DaoQa-Pass-0005`.

| # | Step | Expected result |
| --- | --- | --- |
| 1 | On `/login`, click "Forgot your password?" | `/forgot-password`: "Step 1 of 3", h1 "Reset your password", field Email, button **Send code**, link "Back to sign in" |
| 2 | Enter CUST-D's email and click **Send code** | The button shows "Please wait…"; then "Step 2 of 3", h1 "Enter your code" (focused), the notice "If an account exists for this email, we have sent it a 6-digit code. The code expires after 5 minutes." and the resend control with its 60-second countdown |
| 3 | In Mailpit, open CUST-D's newest "Your verification code" email; enter the code and click **Continue** | "Step 3 of 3", h1 "Choose a new password"; fields New password (hint "12 to 128 characters. It cannot be one of your last 5 passwords.") and Confirm new password; button **Set new password** |
| 4 | Enter `DaoQa-Pass-0005` in both fields and click **Set new password** | The button shows "Saving…"; then `/login` with the notice "Password reset. Sign in with your new password." |
| 5 | Sign in as CUST-D with `DaoQa-Pass-0005` straight away (less than 15 minutes after the lock) | Success: the reset cleared the lockout |
| 6 | Sign out, try the old password `DaoQa-Pass-0004` | The generic 401 message |

**Final expected result:** the reset works for a locked account, unlocks it and replaces the password.

| Actual result | Status | Notes / Bug ID |
| --- | --- | --- |
|  | Not Tested |  |

### TC-PWD-002 · A reset request for an unknown email looks the same and sends nothing

| Module | Priority | Test type | Execution | Required role |
| --- | --- | --- | --- | --- |
| Password reset | P1 | Negative · Security (no existence disclosure) | Browser | Anonymous |

**Preconditions:** signed out.
**Test data:** `nobody.qa@example.test`.

| # | Step | Expected result |
| --- | --- | --- |
| 1 | On `/forgot-password`, enter `nobody.qa@example.test` and click **Send code** | "Step 2 of 3" with the same notice "If an account exists for this email, we have sent it a 6-digit code. …" |
| 2 | Open Mailpit | No email to `nobody.qa@example.test` |
| 3 | Click **Send code** with an empty Email on a new `/forgot-password` | "Enter your email address." |

**Final expected result:** the answer is identical for unknown emails, and no email is sent.

| Actual result | Status | Notes / Bug ID |
| --- | --- | --- |
|  | Not Tested |  |

### TC-PWD-003 · A recent password is refused on reset (password history)

| Module | Priority | Test type | Execution | Required role |
| --- | --- | --- | --- | --- |
| Password history | P1 | Business rule · Negative | Browser | Anonymous |

**Preconditions:** CUST-D's password is `DaoQa-Pass-0005` and its history holds `DaoQa-Pass-0004`.
**Test data:** recent password `DaoQa-Pass-0004`; then `DaoQa-Pass-0005` (the current one); then the new password `DaoQa-Pass-0006`.

| # | Step | Expected result |
| --- | --- | --- |
| 1 | Run steps 1–3 of TC-PWD-001 for CUST-D | "Step 3 of 3" |
| 2 | Enter `DaoQa-Pass-0004` in both fields and click **Set new password** | "New password must not repeat a recent password." on the New password field, which takes the focus; still step 3 |
| 3 | Enter `DaoQa-Pass-0005` (the current password) | The same message |
| 4 | Enter `DaoQa-Pass-0006` in both fields | `/login` with "Password reset. Sign in with your new password." The same reset token was still usable after the refusals |
| 5 | Sign in with `DaoQa-Pass-0006` | Success |

**Final expected result:** the current and recent passwords cannot be reused; a refusal keeps the user on the step.

| Actual result | Status | Notes / Bug ID |
| --- | --- | --- |
|  | Not Tested |  |

### TC-PWD-004 · A wrong reset code is refused

| Module | Priority | Test type | Execution | Required role |
| --- | --- | --- | --- | --- |
| Password reset | P1 | Negative | Browser | Anonymous |

**Preconditions:** signed out.
**Test data:** CUST-A; a wrong 6-digit code.

| # | Step | Expected result |
| --- | --- | --- |
| 1 | Start a reset for CUST-A (Send code) | "Step 2 of 3" |
| 2 | Enter a wrong 6-digit code and click **Continue** | "The code is wrong or has expired. Check the latest email we sent, or request a new code." Still step 2 |
| 3 | Enter `123` | "The code is 6 digits." |
| 4 | Click "Back to sign in" | `/login`; CUST-A's password is unchanged |

**Final expected result:** the reset cannot continue without the right code.

| Actual result | Status | Notes / Bug ID |
| --- | --- | --- |
|  | Not Tested |  |

### TC-PWD-005 · The reset step expires after 15 minutes

| Module | Priority | Test type | Execution | Required role |
| --- | --- | --- | --- | --- |
| Password reset | P2 | Time-dependent · Error and recovery | Browser | Anonymous |

**Preconditions:** run in phase 10. Signed out.
**Test data:** CUST-A; do not change its password (use the current one in step 3).

| # | Step | Expected result |
| --- | --- | --- |
| 1 | Start a reset for CUST-A, enter the code, reach "Step 3 of 3" | "Choose a new password" |
| 2 | Wait 16 minutes without submitting | — |
| 3 | Enter a valid new password, for example `AliceQa-Pass-002`, in both fields and click **Set new password** | "This password reset has expired or was already used. Start again to get a new code." The submit button is hidden and **Start again** appears |
| 4 | Click **Start again** | Back to "Step 1 of 3" |
| 5 | Sign in with `AliceQa-Pass-001` | Success: the password did not change |

**Final expected result:** a reset token is valid for 15 minutes.

| Actual result | Status | Notes / Bug ID |
| --- | --- | --- |
|  | Not Tested |  |

### TC-PWD-006 · Validation on the new-password step

| Module | Priority | Test type | Execution | Required role |
| --- | --- | --- | --- | --- |
| Password reset | P2 | Validation · Boundary | Browser | Anonymous |

**Preconditions:** signed out.
**Test data:** CUST-C; `Short-Pass1`, and a mismatch.

| # | Step | Expected result |
| --- | --- | --- |
| 1 | Start a reset for CUST-C and reach step 3 | "Choose a new password" |
| 2 | Click **Set new password** with both fields empty | "Enter a password." and "Enter the password again." |
| 3 | `Short-Pass1` in both | "Password must be 12 to 128 characters." |
| 4 | `ChaiQa-Pass-004` and `ChaiQa-Pass-005` | "The passwords do not match." |
| 5 | Click "Back to sign in" without saving | CUST-C's password stays `ChaiQa-Pass-003` |

**Final expected result:** the client checks run before any request.

| Actual result | Status | Notes / Bug ID |
| --- | --- | --- |
|  | Not Tested |  |

### TC-PWD-007 · Change password: wrong current password, recent password and validation (CUST-B)

| Module | Priority | Test type | Execution | Required role |
| --- | --- | --- | --- | --- |
| Change password | P1 | Negative · Validation | Browser | CUSTOMER |

**Preconditions:** CUST-B signed in.
**Test data:** wrong current `Wrong-Pass-0002`; the new value `BenQa-Pass-0002` (the current password).

| # | Step | Expected result |
| --- | --- | --- |
| 1 | Open **Security** in the navigation | `/settings/password`, tab title "Change password · Digital Wallet"; the warning "Changing your password signs you out everywhere, including this browser."; fields Current password, New password, Confirm new password; button **Change password** |
| 2 | Submit with every field empty | "Enter your current password.", "Enter a password.", "Enter the password again." |
| 3 | Current `Wrong-Pass-0002`, new and confirm `BenQa-Pass-0003` | "Current password is incorrect."; only the Current password field is cleared |
| 4 | Current `BenQa-Pass-0002`, new and confirm `BenQa-Pass-0002` | "New password must not repeat a recent password." on New password |
| 5 | New `BenQa-Pass-0003`, confirm `BenQa-Pass-0004` | "The passwords do not match." |

**Final expected result:** nothing changes, and the user is still signed in.

| Actual result | Status | Notes / Bug ID |
| --- | --- | --- |
|  | Not Tested |  |

### TC-PWD-008 · Change password ends every session (CUST-B)

| Module | Priority | Test type | Execution | Required role |
| --- | --- | --- | --- | --- |
| Change password | P0 | Happy path · Sessions | Browser | CUSTOMER |

**Preconditions:** CUST-B signed in in the normal window **and** in the private window.
**Test data:** current `BenQa-Pass-0002`; new `BenQa-Pass-0003`.

| # | Step | Expected result |
| --- | --- | --- |
| 1 | In the normal window, change the password to `BenQa-Pass-0003` | The button shows "Changing password…"; then `/login` with "Password changed. Sign in again." |
| 2 | In the private window, reload the page | The session is gone: the user lands on `/login` (with "Your session has ended. Please sign in again." or the sign-in page) |
| 3 | Sign in with `BenQa-Pass-0002` | The generic 401 message |
| 4 | Sign in with `BenQa-Pass-0003` | Success |
| 5 | Open Mailpit | No password or token appears in any email |

**Final expected result:** the new password is active and every earlier session has ended.

| Actual result | Status | Notes / Bug ID |
| --- | --- | --- |
|  | Not Tested |  |

### TC-PWD-009 · Password history depth is 5

| Module | Priority | Test type | Execution | Required role |
| --- | --- | --- | --- | --- |
| Password history | P2 | Boundary · Business rule | Browser | CUSTOMER |

**Preconditions:** CUST-D on `DaoQa-Pass-0006` (history: 0004, 0005, 0006). Takes about 10 minutes.
**Test data:** `DaoQa-Pass-0007` … `DaoQa-Pass-0011`.

| # | Step | Expected result |
| --- | --- | --- |
| 1 | Sign in as CUST-D and change the password to `DaoQa-Pass-0007`, sign in again, change to `DaoQa-Pass-0008` | Each change succeeds |
| 2 | Change to `DaoQa-Pass-0004` | "New password must not repeat a recent password." (0004 is still among the last 5: 0004, 0005, 0006, 0007, 0008) |
| 3 | Change to `DaoQa-Pass-0009`, then try `DaoQa-Pass-0004` again | Accepted now (the last 5 are 0005–0009). If the result differs, record which passwords were refused |
| 4 | Change back to `DaoQa-Pass-0006` | Refused (0006 is among the last 5). Record CUST-D's final password in the execution log |

**Final expected result:** exactly the last 5 passwords are refused. The step results show whether the current password is counted among the 5. Record them so the owner can compare with doc 03.

| Actual result | Status | Notes / Bug ID |
| --- | --- | --- |
|  | Not Tested |  |

## Phase 3: Profile and KYC

### TC-PRF-001 · Profile before KYC: masked contact details, no legal name

| Module | Priority | Test type | Execution | Required role |
| --- | --- | --- | --- | --- |
| Customer profile | P1 | Happy path · Data protection | Browser | CUSTOMER |

**Preconditions:** CUST-A signed in, no KYC application.
**Test data:** none.

| # | Step | Expected result |
| --- | --- | --- |
| 1 | Open **Profile** | h1 "Profile" with **Refresh**; the cards "Your details" and "Date of birth and country" |
| 2 | Read "Your details" | Email and Mobile number are shown **masked** (part of each value hidden, not the full `alice.qa@example.test` or `+66810000001`); Legal name: "Not set yet. It is taken from your approved KYC application." |
| 3 | Read the form | Fields Date of birth and Country code (hint "The 2-letter ISO country code, for example TH for Thailand."), the required legend and **Save** |

**Final expected result:** the profile never shows the full contact details.

| Actual result | Status | Notes / Bug ID |
| --- | --- | --- |
|  | Not Tested |  |

### TC-PRF-002 · Profile form validation

| Module | Priority | Test type | Execution | Required role |
| --- | --- | --- | --- | --- |
| Customer profile | P1 | Negative · Validation | Browser | CUSTOMER |

**Preconditions:** CUST-A signed in, profile empty.
**Test data:** tomorrow's date; `T1`; `XX`.

| # | Step | Expected result |
| --- | --- | --- |
| 1 | Click **Save** with both fields empty | "Enter your date of birth." and "Enter your country code." |
| 2 | Date of birth = tomorrow | "Date of birth cannot be in the future." |
| 3 | Country code `T1` | "Enter 2 letters, for example TH." |
| 4 | Date of birth 1990-04-12, Country code `XX` | Server refusal on the field: "Country must be an ISO 3166-1 alpha-2 code." |
| 5 | Type `th` | It is shown upper-case, and "Thailand (TH)" appears beside the field |

**Final expected result:** client and server rules are shown on their fields; nothing is saved.

| Actual result | Status | Notes / Bug ID |
| --- | --- | --- |
|  | Not Tested |  |

### TC-PRF-003 · Save date of birth and country for CUST-A, CUST-B and CUST-C

| Module | Priority | Test type | Execution | Required role |
| --- | --- | --- | --- | --- |
| Customer profile | P0 | Happy path · Data preparation | Browser | CUSTOMER |

**Preconditions:** each customer signed in in turn. **Do not** set CUST-D's profile yet (TC-KYC-005 needs it empty).
**Test data:** [TEST_DATA.md §2.3](TEST_DATA.md#23-profile-and-kyc-data).

| # | Step | Expected result |
| --- | --- | --- |
| 1 | As CUST-A, enter 1990-04-12 and `TH`, click **Save** | "Saving…", then "Profile saved." The details show Date of birth and Country "Thailand (TH)" |
| 2 | Click **Refresh** | The saved values stay |
| 3 | Repeat for CUST-B (1985-11-03, TH) and CUST-C (1995-01-20, TH) | "Profile saved." each time |

**Final expected result:** the three profiles are ready for KYC.

| Actual result | Status | Notes / Bug ID |
| --- | --- | --- |
|  | Not Tested |  |

### TC-PRF-004 · The profile is locked while KYC is under review and after approval

| Module | Priority | Test type | Execution | Required role |
| --- | --- | --- | --- | --- |
| Customer profile | P1 | State transition · Business rule | Browser | CUSTOMER |

**Preconditions:** run after TC-KYC-006 (CUST-A submitted) and again after TC-KYC-010 (approved).
**Test data:** none.

| # | Step | Expected result |
| --- | --- | --- |
| 1 | As CUST-A with the KYC status "Verification under review", open **Profile** | The form is replaced by the lock text and a link "See your KYC status" |
| 2 | After approval, open **Profile** again | Still locked; Legal name now reads "Alice Tester" |

**Final expected result:** date of birth and country cannot change once KYC is under review or approved.

| Actual result | Status | Notes / Bug ID |
| --- | --- | --- |
|  | Not Tested |  |

### TC-PRF-005 · API: a profile update while KYC is under review is refused with 409

| Module | Priority | Test type | Execution | Required role |
| --- | --- | --- | --- | --- |
| Customer profile | P1 | Negative · Business rule | API | CUSTOMER |

**Preconditions:** CUST-A's KYC is under review or approved; `TOKEN_A` holds a fresh token.
**Test data:** `{"dateOfBirth":"1991-01-01","countryCode":"TH"}`.

| # | Step | Expected result |
| --- | --- | --- |
| 1 | `curl -s -i -X PUT $API/customers/me -H "Authorization: Bearer $TOKEN_A" -H 'Content-Type: application/json' -d '{"dateOfBirth":"1991-01-01","countryCode":"TH"}'` | `409` with `"errorCode":"INVALID_KYC_STATE"` and the standard error body |
| 2 | `curl -s $API/customers/me -H "Authorization: Bearer $TOKEN_A"` | `dateOfBirth` is still `1990-04-12` |

**Final expected result:** the server enforces the lock, not only the UI.

| Actual result | Status | Notes / Bug ID |
| --- | --- | --- |
|  | Not Tested |  |

### TC-KYC-001 · The KYC page before applying

| Module | Priority | Test type | Execution | Required role |
| --- | --- | --- | --- | --- |
| KYC application | P2 | UI/UX | Browser | CUSTOMER |

**Preconditions:** CUST-A signed in, profile saved, no application.
**Test data:** none.

| # | Step | Expected result |
| --- | --- | --- |
| 1 | Open **Verification** | `/kyc`, tab title "KYC verification · Digital Wallet"; the stepper "KYC progress" with 1 Personal details, 2 Application, 3 Submit, 4 Review and decision; step 1 shows Done (the profile is saved) |
| 2 | Read "Current status" | Status "Not started"; Verification level and Wallet created are shown |
| 3 | Look at the Apply panel | The form with Verification level (default Basic; hint "The level sets your wallet limits. Both levels need only a document type and reference: no upload and no selfie. Full gives the "Verified" wallet tier, with higher transfer limits."), Document type (default ID card), Document reference, First name, Last name, and **Save draft** |

**Final expected result:** the page explains the steps and offers the application form.

| Actual result | Status | Notes / Bug ID |
| --- | --- | --- |
|  | Not Tested |  |

### TC-KYC-002 · KYC application form validation

| Module | Priority | Test type | Execution | Required role |
| --- | --- | --- | --- | --- |
| KYC application | P1 | Negative · Validation · Boundary | Browser | CUSTOMER |

**Preconditions:** CUST-A on `/kyc`, Apply panel.
**Test data:** the 51-character reference; the name `12345`.

| # | Step | Expected result |
| --- | --- | --- |
| 1 | Click **Save draft** with the text fields empty | "Enter the document reference.", "Enter the first name.", "Enter the last name." |
| 2 | Document reference: the 51-character value | The field accepts at most 50 characters (`maxLength`), or shows "Use at most 50 characters." |
| 3 | First name `12345`, the other fields valid | Server refusal on First name: "First name must contain a letter." |

**Final expected result:** no application is created while a field is invalid.

| Actual result | Status | Notes / Bug ID |
| --- | --- | --- |
|  | Not Tested |  |

### TC-KYC-003 · Create a KYC draft (CUST-A)

| Module | Priority | Test type | Execution | Required role |
| --- | --- | --- | --- | --- |
| KYC application | P0 | Happy path · State transition | Browser | CUSTOMER |

**Preconditions:** CUST-A on `/kyc`.
**Test data:** Basic, ID card, `QA-ID-A-0001`, Alice, Tester.

| # | Step | Expected result |
| --- | --- | --- |
| 1 | Fill in the form and click **Save draft** | "Draft saved. Check it, then submit it for review." The focus moves to the "Current status" heading |
| 2 | Read the status | "Draft (not submitted)" |
| 3 | Read the draft panel | Level Basic, type ID card, the document reference **masked** (not `QA-ID-A-0001` in full), the names, Created; buttons **Edit draft** and **Submit for review** |
| 4 | Open the Overview | The notice "Your KYC application is not sent yet." with "Continue your application" |

**Final expected result:** the application is a DRAFT and the reference is never shown in full again.

| Actual result | Status | Notes / Bug ID |
| --- | --- | --- |
|  | Not Tested |  |

### TC-KYC-004 · Editing a draft requires the document reference again

| Module | Priority | Test type | Execution | Required role |
| --- | --- | --- | --- | --- |
| KYC application | P2 | Business rule · Data protection | Browser | CUSTOMER |

**Preconditions:** CUST-A has a draft.
**Test data:** First name `Alicia`, then back to `Alice`.

| # | Step | Expected result |
| --- | --- | --- |
| 1 | Click **Edit draft** | The form opens with the saved values, but Document reference is **empty**; hint "Enter the reference again: it is only shown masked after saving. Up to 50 characters." Buttons **Save changes** and **Cancel** |
| 2 | Change First name to `Alicia`, leave the reference empty, click **Save changes** | "Enter the document reference." |
| 3 | Enter `QA-ID-A-0001`, click **Save changes** | Saved; the draft shows `Alicia` |
| 4 | Edit again, set First name back to `Alice` with the reference, save | The draft shows `Alice` |
| 5 | Click **Edit draft**, then **Cancel** | The draft is unchanged |

**Final expected result:** a draft can be edited; the reference is never prefilled.

| Actual result | Status | Notes / Bug ID |
| --- | --- | --- |
|  | Not Tested |  |

### TC-KYC-005 · Submitting without a date of birth is refused (CUST-D)

| Module | Priority | Test type | Execution | Required role |
| --- | --- | --- | --- | --- |
| KYC application | P1 | Negative · Business rule | Browser | CUSTOMER |

**Preconditions:** CUST-D signed in, profile still empty.
**Test data:** CUST-D 1st application: Basic, ID card, `QA-ID-D-0004`, Dao, Demo.

| # | Step | Expected result |
| --- | --- | --- |
| 1 | On `/kyc`, save the draft | "Draft saved. …" |
| 2 | Click **Submit for review**, then **Yes, submit** | Inside the dialog: "Date of birth must be set in the profile before submitting." with an "Update your profile" link |
| 3 | Click "Update your profile", save 2000-07-07 and `TH` | "Profile saved." |
| 4 | Return to `/kyc`, click **Submit for review** → **Yes, submit** | "Application submitted for review."; status "Verification under review" |

**Final expected result:** a KYC application cannot be submitted without the profile data.

| Actual result | Status | Notes / Bug ID |
| --- | --- | --- |
|  | Not Tested |  |

### TC-KYC-006 · The submit dialog, and submitting CUST-A, CUST-B and CUST-C

| Module | Priority | Test type | Execution | Required role |
| --- | --- | --- | --- | --- |
| KYC application | P0 | Happy path · State transition · Keyboard | Browser | CUSTOMER |

**Preconditions:** CUST-A has a draft; CUST-B and CUST-C have saved profiles.
**Test data:** CUST-B: Full, Passport, `QA-PP-B-0002`, Ben, Sample. CUST-C: Basic, ID card, `QA-ID-C-0003`, Chai, Example.

| # | Step | Expected result |
| --- | --- | --- |
| 1 | As CUST-A, click **Submit for review** | A dialog "Submit your application?" with **Yes, submit** and **Not yet** |
| 2 | Press Escape | The dialog closes; the focus returns to **Submit for review** |
| 3 | Open it again and click **Not yet** | The dialog closes; nothing is submitted |
| 4 | Open it again and click **Yes, submit** | "Submitting…", then "Application submitted for review."; status "Verification under review"; the stepper shows step 4 in progress |
| 5 | Open the Overview | "We are reviewing your KYC application." with "See your application" |
| 6 | As CUST-B and CUST-C, create the draft and submit it | "Application submitted for review." for each |

**Final expected result:** CUST-A, CUST-B, CUST-C (and CUST-D from TC-KYC-005) are Pending review.

| Actual result | Status | Notes / Bug ID |
| --- | --- | --- |
|  | Not Tested |  |

### TC-KYC-007 · API: a second application while one is active is refused

| Module | Priority | Test type | Execution | Required role |
| --- | --- | --- | --- | --- |
| KYC application | P1 | Negative · Duplicate prevention | API | CUSTOMER |

**Preconditions:** CUST-A Pending review; fresh `TOKEN_A`.
**Test data:** `{"verificationLevel":"BASIC","documentType":"ID_CARD","documentReference":"QA-ID-A-0009","firstName":"Alice","lastName":"Tester"}`.

| # | Step | Expected result |
| --- | --- | --- |
| 1 | `curl -s -i -X POST $API/kyc/applications -H "Authorization: Bearer $TOKEN_A" -H 'Content-Type: application/json' -d '<test data>'` | `409`, `"errorCode":"KYC_ALREADY_ACTIVE"` |
| 2 | `curl -s $API/kyc/status -H "Authorization: Bearer $TOKEN_A"` | `"status":"PENDING_REVIEW"`, the same `applicationId` as before |

**Final expected result:** a customer has at most one active application.

| Actual result | Status | Notes / Bug ID |
| --- | --- | --- |
|  | Not Tested |  |

### TC-KYC-008 · The KYC reviews queue

| Module | Priority | Test type | Execution | Required role |
| --- | --- | --- | --- | --- |
| KYC review | P1 | Happy path | Browser | COMPLIANCE_OFFICER |

**Preconditions:** four applications Pending review (A, B, C, D).
**Test data:** none.

| # | Step | Expected result |
| --- | --- | --- |
| 1 | As COMPLIANCE, open **KYC reviews** | `/admin/kyc`: Status select (default "Pending review"), the list heading "Pending review, page 1" (or similar "{status}, page N") with **Refresh** |
| 2 | Read the table | Columns Submitted, Name (masked name and Customer ID), Level, Document (type and a masked reference), Status, Decided, and a Review link; oldest first; 4 rows |
| 3 | Open the Dashboard | Pending KYC shows "4 applications" and "Oldest waiting since …" |

**Final expected result:** the queue lists every submitted application with masked data.

| Actual result | Status | Notes / Bug ID |
| --- | --- | --- |
|  | Not Tested |  |

### TC-KYC-009 · The KYC review detail

| Module | Priority | Test type | Execution | Required role |
| --- | --- | --- | --- | --- |
| KYC review | P1 | Happy path · Data protection | Browser | COMPLIANCE_OFFICER |

**Preconditions:** TC-KYC-008.
**Test data:** CUST-A's application.

| # | Step | Expected result |
| --- | --- | --- |
| 1 | Click **Review** on CUST-A's row | `/admin/kyc/{id}`, tab title "KYC review · Digital Wallet"; a header card with the status chip and **Refresh** |
| 2 | Read the cards | **Applicant**: Legal name, Date of birth and Country at submission. **Document**: level, type, the masked reference. **Review**: Submitted, Decided, Rejection reason, Reviewer ID. **Identifiers**: Customer ID and Application ID, each with **Copy**, Created, Last updated |
| 3 | Click **Copy** next to Customer ID | A toast confirms the copy |
| 4 | Look at the decision panel | **Approve** and **Reject** |

**Final expected result:** the reviewer has what they need, and the document reference is masked.

| Actual result | Status | Notes / Bug ID |
| --- | --- | --- |
|  | Not Tested |  |

### TC-KYC-010 · Approve CUST-A: the wallet is created and the customer is told

| Module | Priority | Test type | Execution | Required role |
| --- | --- | --- | --- | --- |
| KYC decision · Wallet creation | P0 | Happy path · Cross-role · State transition | Browser | COMPLIANCE_OFFICER, CUSTOMER |

**Preconditions:** CUST-A signed in on the **Overview** in the normal window; COMPLIANCE on CUST-A's review in the private window. **Note the time**: phases 4–6 must run within 24 hours of it.
**Test data:** none.

| # | Step | Expected result |
| --- | --- | --- |
| 1 | As COMPLIANCE, click **Approve** | "Approve this application?" with the warning that it creates the customer's wallet straight away and cannot be undone; **Yes, approve and create the wallet** and **Cancel** |
| 2 | Press Escape | The panel closes; the focus returns to **Approve** |
| 3 | Click **Approve** → **Yes, approve and create the wallet** | "Application approved. The customer's wallet has been created."; the status chip shows Approved; Decided and Reviewer ID are filled in |
| 4 | In Mailpit | CUST-A has "Your identity verification was approved" |
| 5 | As CUST-A, click the Overview's **Refresh**, or focus the window | The notice "Your KYC application was approved. Your wallet is ready." with Dismiss; the Balance card shows Available balance 0.00 THB |
| 6 | Open **Verification** | Status "Approved", Wallet created yes, and **Go to your wallet** |
| 7 | Copy the wallet number from **My Wallet** into the execution copy of TEST_DATA | An 11-digit number |

**Final expected result:** approval moves the application to APPROVED and creates an ACTIVE Basic wallet with a zero balance.

| Actual result | Status | Notes / Bug ID |
| --- | --- | --- |
|  | Not Tested |  |

### TC-KYC-011 · Approve CUST-B and CUST-C; a stale decision in a second tab is refused

| Module | Priority | Test type | Execution | Required role |
| --- | --- | --- | --- | --- |
| KYC decision | P1 | Happy path · Concurrency · Error and recovery | Browser | COMPLIANCE_OFFICER |

**Preconditions:** B and C Pending review.
**Test data:** none.

| # | Step | Expected result |
| --- | --- | --- |
| 1 | Approve CUST-B | "Application approved. …" |
| 2 | Open CUST-C's review in **two tabs** | Both show **Approve** and **Reject** |
| 3 | In tab 1, approve | "Application approved. …" |
| 4 | In tab 2 (not refreshed), click **Reject**, type `QA stale test`, **Continue**, **Yes, reject the application** | A page notice that starts "This application is no longer pending review: …", then the page reloads and shows Approved |
| 5 | As CUST-B, open **My Wallet** | Tier **Verified**; copy the wallet number. As CUST-C: tier **Basic**; copy the wallet number |

**Final expected result:** a decision can be made once; the stale tab cannot overwrite it.

| Actual result | Status | Notes / Bug ID |
| --- | --- | --- |
|  | Not Tested |  |

### TC-KYC-012 · KYC reject reason validation (CUST-D)

| Module | Priority | Test type | Execution | Required role |
| --- | --- | --- | --- | --- |
| KYC decision | P1 | Negative · Validation · Data protection | Browser | COMPLIANCE_OFFICER |

**Preconditions:** CUST-D Pending review (1st application, reference `QA-ID-D-0004`).
**Test data:** the 501-character reason; `---`; a two-line reason; the reason that contains `QA-ID-D-0004`.

| # | Step | Expected result |
| --- | --- | --- |
| 1 | Open CUST-D's review, click **Reject** | The Reason field (hints "The customer sees this reason, so do not include identity details such as the document reference, name or date of birth." and "Write it on one line, at most 500 characters."), the counter "0 / 500", **Continue** and **Cancel** |
| 2 | Click **Continue** with the field empty | "Enter a reason." |
| 3 | Type `---` | "Reason must contain a letter or a digit." |
| 4 | Paste the 501-character value | The counter shows 501 / 500, and **Continue** gives "Reason must have at most 500 characters." |
| 5 | Paste a two-line text (`Line one` / `Line two`, copied from an editor) | The line break becomes a space (the field is one line; Enter submits instead of adding a line) |
| 6 | Type `Reference QA-ID-D-0004 does not match the name.`, **Continue**, **Yes, reject the application** | The server refuses it; the error is shown on the Reason field. The application stays Pending review |

**Final expected result:** a reason the customer would see cannot carry the document reference.

| Actual result | Status | Notes / Bug ID |
| --- | --- | --- |
|  | Not Tested |  |

### TC-KYC-013 · Reject CUST-D; the customer sees the reason

| Module | Priority | Test type | Execution | Required role |
| --- | --- | --- | --- | --- |
| KYC decision | P0 | Happy path · Cross-role · State transition | Browser | COMPLIANCE_OFFICER, CUSTOMER |

**Preconditions:** TC-KYC-012.
**Test data:** the reason `The document details could not be matched. Please check them and apply again.`

| # | Step | Expected result |
| --- | --- | --- |
| 1 | Type the reason, click **Continue** | "Reject this application?" quoting the reason the customer will see; **Yes, reject the application**, **Change the reason**, **Cancel** |
| 2 | Click **Change the reason** | Back to the field with the text kept |
| 3 | **Continue** → **Yes, reject the application** | "Application rejected. The customer can see the reason and may apply again." |
| 4 | In Mailpit | CUST-D has "Your identity verification was not approved" |
| 5 | As CUST-D, open the Overview | "Your KYC application was not approved." with "See why" |
| 6 | Open **Verification** | Status "Not approved", "Reason:" with the exact text, and **Apply again** |
| 7 | Open **My Wallet** | No wallet (KYC notice) |

**Final expected result:** the rejection is final for that application, visible to the customer and creates no wallet.

| Actual result | Status | Notes / Bug ID |
| --- | --- | --- |
|  | Not Tested |  |

### TC-KYC-014 · Apply again after a rejection (CUST-D stays Pending review)

| Module | Priority | Test type | Execution | Required role |
| --- | --- | --- | --- | --- |
| KYC application | P1 | State transition | Browser | CUSTOMER |

**Preconditions:** TC-KYC-013.
**Test data:** CUST-D 2nd application, reference `QA-ID-D-0005`.

| # | Step | Expected result |
| --- | --- | --- |
| 1 | Click **Apply again** | The application form, empty reference |
| 2 | Save the draft and submit it | "Application submitted for review."; status "Verification under review" |
| 3 | As COMPLIANCE, open **KYC reviews** (Pending review) | CUST-D's new application is listed. **Leave it undecided**: CUST-D must stay without a wallet |

**Final expected result:** a rejected customer can apply again; the new application starts its own life cycle.

| Actual result | Status | Notes / Bug ID |
| --- | --- | --- |
|  | Not Tested |  |

### TC-KYC-015 · KYC queue filters and empty states

| Module | Priority | Test type | Execution | Required role |
| --- | --- | --- | --- | --- |
| KYC review | P2 | UI/UX | Browser | COMPLIANCE_OFFICER |

**Preconditions:** TC-KYC-014.
**Test data:** none.

| # | Step | Expected result |
| --- | --- | --- |
| 1 | Set Status to "Approved" | The URL gets `?status=APPROVED`; 3 rows (A, B, C) with Decided filled in and a Details link |
| 2 | Set Status to "Rejected" | 1 row (D's 1st application) |
| 3 | Open `/admin/kyc?status=NONSENSE` | The list falls back to "Pending review" without an error |
| 4 | Open the decided application from the Approved list | No decision panel is offered |

**Final expected result:** the queue filters by status and handles a bad filter quietly.

| Actual result | Status | Notes / Bug ID |
| --- | --- | --- |
|  | Not Tested |  |

## Phase 4: Wallet, deposit and withdrawal

### TC-WAL-001 · Without an approved KYC there is no wallet and money is refused (CUST-D)

| Module | Priority | Test type | Execution | Required role |
| --- | --- | --- | --- | --- |
| Wallet | P0 | Negative · Business rule | Browser, API | CUSTOMER |

**Preconditions:** CUST-D Pending review (TC-KYC-014), no wallet.
**Test data:** `TOKEN_D` (sign in CUST-D via the API helper with its current password).

| # | Step | Expected result |
| --- | --- | --- |
| 1 | As CUST-D, open **My Wallet** | No wallet details; the KYC notice ("Complete KYC to continue." or "We are reviewing your KYC application.") with a link to the KYC page |
| 2 | Open **Deposit**, **Withdrawal** and **Transfer** from the navigation | Each page explains that KYC is needed; no form is usable |
| 3 | `curl -s -i $API/wallet -H "Authorization: Bearer $TOKEN_D"` | `404`, `"errorCode":"WALLET_NOT_FOUND"` |
| 4 | `curl -s -i -X POST $API/wallet/deposits -H "Authorization: Bearer $TOKEN_D" -H "Idempotency-Key: $(cat /proc/sys/kernel/random/uuid)" -H 'Content-Type: application/json' -d '{"amount":100.00,"currency":"THB"}'` | `403`, `"errorCode":"KYC_REQUIRED"` |
| 5 | The same for `POST $API/wallet/withdrawals` and `GET $API/wallets/lookup?walletNumber=<CUST-A's number>` | `403 KYC_REQUIRED` for both |

**Final expected result:** a wallet exists only after approval; before it, money endpoints answer `KYC_REQUIRED`.

| Actual result | Status | Notes / Bug ID |
| --- | --- | --- |
|  | Not Tested |  |

### TC-WAL-002 · My Wallet after approval: details and limits (CUST-A)

| Module | Priority | Test type | Execution | Required role |
| --- | --- | --- | --- | --- |
| Wallet | P0 | Happy path · Configuration | Browser | CUSTOMER |

**Preconditions:** CUST-A approved, no movements yet.
**Test data:** [TEST_DATA.md §1.1](TEST_DATA.md#11-money-limits-thb-mvp-adr-18).

| # | Step | Expected result |
| --- | --- | --- |
| 1 | Open **My Wallet** | h1 "My Wallet"; the card **Wallet details** with **Refresh**: Available balance 0.00 THB, Reserved 0.00 THB, Wallet number (11 digits) with **Copy**, Status "Active", Tier "Basic", Created (Bangkok time) |
| 2 | Read the **Limits** card | Rows for Deposit, Withdrawal and Transfer with Minimum / Per transaction / Per day / Used today / Left today: deposit 100.00 / 100,000.00 / 200,000.00; withdrawal 100.00 / 30,000.00 / 50,000.00; transfer 1.00 / 50,000.00 / 100,000.00. Used today 0.00 and Left today equal to the daily limit |
| 3 | Read the note under the table | "Daily limits count per Bangkok calendar day and reset at midnight Bangkok time. The server checks every request against them." |
| 4 | Look for actions | **Deposit**, **Withdraw**, **Transfer** and **Freeze wallet** |

**Final expected result:** the wallet and its configured limits are shown correctly.

| Actual result | Status | Notes / Bug ID |
| --- | --- | --- |
|  | Not Tested |  |

### TC-WAL-003 · Copy the wallet number

| Module | Priority | Test type | Execution | Required role |
| --- | --- | --- | --- | --- |
| Wallet | P2 | UI/UX | Browser | CUSTOMER |

**Preconditions:** CUST-A on My Wallet, at `http://localhost:5173` (the clipboard needs a secure context; `localhost` counts as one).
**Test data:** none.

| # | Step | Expected result |
| --- | --- | --- |
| 1 | Click **Copy** next to the wallet number (accessible name "Copy wallet number") | The toast "Wallet number copied." |
| 2 | Paste into a text editor | The 11 digits, without spaces |

**Final expected result:** the number can be copied exactly.

| Actual result | Status | Notes / Bug ID |
| --- | --- | --- |
|  | Not Tested |  |

### TC-WAL-004 · A Verified wallet shows the higher transfer limit (CUST-B)

| Module | Priority | Test type | Execution | Required role |
| --- | --- | --- | --- | --- |
| Wallet | P1 | Business rule · Configuration | Browser | CUSTOMER |

**Preconditions:** CUST-B approved with level Full.
**Test data:** none.

| # | Step | Expected result |
| --- | --- | --- |
| 1 | As CUST-B, open **My Wallet** | Tier "Verified" |
| 2 | Read the Limits card | Transfer Per day 500,000.00; the deposit and withdrawal rows are the same as for Basic |

**Final expected result:** the tier follows the KYC level and changes only the daily transfer limit.

| Actual result | Status | Notes / Bug ID |
| --- | --- | --- |
|  | Not Tested |  |

### TC-WAL-005 · A new wallet shows the empty states

| Module | Priority | Test type | Execution | Required role |
| --- | --- | --- | --- | --- |
| Wallet · Transaction history | P2 | UI/UX | Browser | CUSTOMER |

**Preconditions:** CUST-C approved, no movement.
**Test data:** none.

| # | Step | Expected result |
| --- | --- | --- |
| 1 | As CUST-C, open the Overview | Balance card with 0.00 THB; Latest transactions: "No transactions yet." |
| 2 | Open **Transactions** (Activity tab) | "No transactions yet." |
| 3 | Open the **Transfers** tab | "No transfers yet." |

**Final expected result:** empty lists show an explicit empty state, not a blank area or an error.

| Actual result | Status | Notes / Bug ID |
| --- | --- | --- |
|  | Not Tested |  |

### TC-DEP-001 · Deposit the maximum per transaction, with a note (CUST-A)

| Module | Priority | Test type | Execution | Required role |
| --- | --- | --- | --- | --- |
| Deposit | P0 | Happy path · Boundary | Browser | CUSTOMER |

**Preconditions:** CUST-A, balance 0.00, no deposit today.
**Test data:** Amount `100000`, Note (optional) `Salary test March`.

| # | Step | Expected result |
| --- | --- | --- |
| 1 | Open **Deposit** | h1 "Deposit"; a wallet card (balance and the deposit limits); the stepper Details, Review, Done; fields Amount (THB) (hint "Thai baht, digits only, with up to 2 decimal places, for example 150.50.") and Note (optional); **Review** and **Cancel** |
| 2 | Enter the test data and click **Review** | "Confirm your deposit" takes the focus: the amount 100,000.00 THB in large figures, "From: Simulated bank (demo)", the note, a simulated-money note; **Confirm deposit** and **Edit** |
| 3 | Click **Confirm deposit** | The button shows "Depositing…" |
| 4 | Wait for the answer | Green "Deposit completed" with Amount 100,000.00 THB, a Reference, Status "Completed" and the Ledger chip "Posted"; **Back to your wallet** and **Make another deposit** |
| 5 | Click **Back to your wallet** | Available balance 100,000.00 THB; Deposit Used today 100,000.00, Left today 100,000.00 |
| 6 | In Mailpit | CUST-A has "Your deposit was completed" |

**Final expected result:** a deposit of exactly the maximum per transaction is accepted, posted and confirmed.

| Actual result | Status | Notes / Bug ID |
| --- | --- | --- |
|  | Not Tested |  |

### TC-DEP-002 · Amount format checks in the browser

| Module | Priority | Test type | Execution | Required role |
| --- | --- | --- | --- | --- |
| Deposit | P1 | Negative · Validation | Browser | CUSTOMER |

**Preconditions:** CUST-A on **Deposit**.
**Test data:** empty, `abc`, `0`, `-5`, `150.005`, `1,000`, `150.500`.

| # | Step | Expected result |
| --- | --- | --- |
| 1 | Click **Review** with Amount empty | "Enter an amount." |
| 2 | `abc` | A message that starts "Amount must use digits only, …" |
| 3 | `0` | "Amount must be more than 0." |
| 4 | `-5` | A format message (digits only) |
| 5 | `150.005` | "Amount can have at most 2 decimal places." |
| 6 | `1,000` | A format message (digits only) |
| 7 | `150.500`, **Review** | Accepted; the review shows 150.50 THB. Click **Edit** and clear the field: nothing is sent |

**Final expected result:** malformed amounts never reach the server; trailing zeros are accepted.

| Actual result | Status | Notes / Bug ID |
| --- | --- | --- |
|  | Not Tested |  |

### TC-DEP-003 · Minimum deposit boundary: 99.99 refused, 100.00 accepted

| Module | Priority | Test type | Execution | Required role |
| --- | --- | --- | --- | --- |
| Deposit | P0 | Boundary · Business rule | Browser | CUSTOMER |

**Preconditions:** CUST-A after TC-DEP-001.
**Test data:** `99.99`, then `100.00`.

| # | Step | Expected result |
| --- | --- | --- |
| 1 | Amount `99.99`, **Review**, **Confirm deposit** | In the confirm panel: "This amount cannot be used. Check the minimum amount and use at most 2 decimal places." No money moves |
| 2 | **Edit**, Amount `100.00`, **Review**, **Confirm deposit** | "Deposit completed", Amount 100.00 THB |
| 3 | Check the balance | 100,100.00 THB |

**Final expected result:** the minimum is inclusive; one satang below it is refused by the server.

| Actual result | Status | Notes / Bug ID |
| --- | --- | --- |
|  | Not Tested |  |

### TC-DEP-004 · Above the maximum per transaction is refused

| Module | Priority | Test type | Execution | Required role |
| --- | --- | --- | --- | --- |
| Deposit | P0 | Boundary · Business rule | Browser | CUSTOMER |

**Preconditions:** CUST-A after TC-DEP-003.
**Test data:** `100000.01`.

| # | Step | Expected result |
| --- | --- | --- |
| 1 | Deposit `100000.01` | "The amount is above the limit for a single transaction. Use a smaller amount." |
| 2 | Check the balance | Still 100,100.00 THB |

**Final expected result:** the per-transaction maximum is enforced by the server.

| Actual result | Status | Notes / Bug ID |
| --- | --- | --- |
|  | Not Tested |  |

### TC-DEP-005 · Daily deposit limit boundary

| Module | Priority | Test type | Execution | Required role |
| --- | --- | --- | --- | --- |
| Deposit | P0 | Boundary · Business rule | Browser | CUSTOMER |

**Preconditions:** CUST-A has deposited 100,100.00 today (Bangkok day).
**Test data:** `99900.00`, then `100.00`.

| # | Step | Expected result |
| --- | --- | --- |
| 1 | Deposit `99900.00` | "Deposit completed"; balance 200,000.00 THB; Deposit Used today 200,000.00, Left today 0.00 |
| 2 | Deposit `100.00` | "Daily limit exceeded. Wait until tomorrow or upgrade your level." |
| 3 | Check the balance | 200,000.00 THB |

**Final expected result:** deposits up to exactly the daily limit are accepted; any amount above it is refused.

| Actual result | Status | Notes / Bug ID |
| --- | --- | --- |
|  | Not Tested |  |

### TC-DEP-006 · Deposit note validation

| Module | Priority | Test type | Execution | Required role |
| --- | --- | --- | --- | --- |
| Deposit | P2 | Negative · Validation | Browser | CUSTOMER |

**Preconditions:** CUST-A on **Deposit** (no request is sent in this case).
**Test data:** `!!!`; the 101-character note.

| # | Step | Expected result |
| --- | --- | --- |
| 1 | Amount `100`, Note `!!!`, **Review** | "Note must contain at least one letter or digit." |
| 2 | Note: the 101-character value | The field stops at 100 characters (`maxLength`), or "Note can have at most 100 characters." |
| 3 | Click **Cancel** | Back to `/` (after the unsaved-changes question, if asked) |

**Final expected result:** the note rules are applied before sending.

| Actual result | Status | Notes / Bug ID |
| --- | --- | --- |
|  | Not Tested |  |

### TC-DEP-007 · Review step navigation: Edit, Escape and Cancel

| Module | Priority | Test type | Execution | Required role |
| --- | --- | --- | --- | --- |
| Deposit | P2 | UI/UX · Keyboard | Browser | CUSTOMER |

**Preconditions:** CUST-A on **Deposit**.
**Test data:** Amount `250.00`, note `Edit test`.

| # | Step | Expected result |
| --- | --- | --- |
| 1 | Enter the data, **Review** | "Confirm your deposit" |
| 2 | Click **Edit** | Back to the form with both values kept |
| 3 | **Review**, then press Escape | Back to the form, values kept |
| 4 | Click **Cancel** | A "Leave this page?" dialog (**Stay on this page** focused, **Leave**). Click **Leave** → `/` |
| 5 | Check the balance | Unchanged (200,000.00 THB): nothing was sent |

**Final expected result:** nothing is sent until Confirm, and the draft survives Edit and Escape.

| Actual result | Status | Notes / Bug ID |
| --- | --- | --- |
|  | Not Tested |  |

### TC-DEP-008 · A double-click on Confirm creates one deposit

| Module | Priority | Test type | Execution | Required role |
| --- | --- | --- | --- | --- |
| Deposit · Idempotency | P0 | Duplicate submission | Browser, DB | CUSTOMER |

**Preconditions:** CUST-C (has room under its limits), balance 0.00. This deposit is CUST-C's 500.00 from TEST_DATA §3.3 (it also covers TC-DEP-010).
**Test data:** Amount `500.00`.

| # | Step | Expected result |
| --- | --- | --- |
| 1 | As CUST-C, deposit `500.00`; on the confirm step **double-click** **Confirm deposit** quickly | One "Deposit completed" |
| 2 | Check My Wallet | Available balance 500.00 THB (not 1,000.00) |
| 3 | Open **Transactions** | One Deposit of +500.00 THB |
| 4 | DB: `SELECT count(*) FROM wallet.deposits d JOIN wallet.wallets w ON w.id = d.wallet_id WHERE w.wallet_number = '<CUST-C number>';` | `1` |

**Final expected result:** the guard and the Idempotency-Key let a double click post one deposit only.

| Actual result | Status | Notes / Bug ID |
| --- | --- | --- |
|  | Not Tested |  |

### TC-DEP-009 · The unsaved-changes guard on Deposit

| Module | Priority | Test type | Execution | Required role |
| --- | --- | --- | --- | --- |
| Deposit | P2 | UI/UX | Browser | CUSTOMER |

**Preconditions:** CUST-A on **Deposit**.
**Test data:** Amount `300`.

| # | Step | Expected result |
| --- | --- | --- |
| 1 | Type the amount, click **Overview** in the navigation | "Leave this page?" with **Stay on this page** (focused) and **Leave** |
| 2 | Click **Stay on this page** | Still on Deposit, amount kept |
| 3 | Press F5 | The browser's own "leave site?" prompt appears |
| 4 | Cancel the prompt, clear the amount, click **Overview** | No question; the Overview opens |

**Final expected result:** typed money input is not lost by accident.

| Actual result | Status | Notes / Bug ID |
| --- | --- | --- |
|  | Not Tested |  |

### TC-DEP-010 · CUST-C's deposit is in place (data check)

| Module | Priority | Test type | Execution | Required role |
| --- | --- | --- | --- | --- |
| Deposit | P1 | Data preparation | Browser | CUSTOMER |

**Preconditions:** TC-DEP-008.
**Test data:** none.

| # | Step | Expected result |
| --- | --- | --- |
| 1 | As CUST-C, open **My Wallet** | Available balance 500.00 THB, Deposit Used today 500.00 |
| 2 | In Mailpit | CUST-C has one "Your deposit was completed" |

**Final expected result:** CUST-C holds 500.00 THB for the insufficient-balance cases.

| Actual result | Status | Notes / Bug ID |
| --- | --- | --- |
|  | Not Tested |  |

### TC-WDR-001 · Withdraw the maximum per transaction (CUST-A)

| Module | Priority | Test type | Execution | Required role |
| --- | --- | --- | --- | --- |
| Withdrawal | P0 | Happy path · Boundary | Browser | CUSTOMER |

**Preconditions:** CUST-A balance 200,000.00, no withdrawal today.
**Test data:** `30000.00`.

| # | Step | Expected result |
| --- | --- | --- |
| 1 | Open **Withdrawal** | h1 "Withdrawal"; field Amount (THB); **no** Note field |
| 2 | Amount `30000.00`, **Review** | "Confirm your withdrawal" with 30,000.00 THB and "To: Simulated bank (demo)"; **Confirm withdrawal**, **Edit** |
| 3 | **Confirm withdrawal** | "Withdrawing…", then "Withdrawal completed" with Amount, Reference, Status "Completed", Ledger "Posted"; **Make another withdrawal** |
| 4 | Check the balance and limits | 170,000.00 THB; Withdrawal Used today 30,000.00, Left today 20,000.00 |
| 5 | In Mailpit | "Your withdrawal was completed" |

**Final expected result:** a withdrawal of exactly the per-transaction maximum is accepted.

| Actual result | Status | Notes / Bug ID |
| --- | --- | --- |
|  | Not Tested |  |

### TC-WDR-002 · Withdrawal above the maximum per transaction

| Module | Priority | Test type | Execution | Required role |
| --- | --- | --- | --- | --- |
| Withdrawal | P0 | Boundary · Business rule | Browser | CUSTOMER |

**Preconditions:** TC-WDR-001.
**Test data:** `30000.01`.

| # | Step | Expected result |
| --- | --- | --- |
| 1 | Withdraw `30000.01` | "The amount is above the limit for a single transaction. Use a smaller amount." |
| 2 | Check the balance | 170,000.00 THB |

**Final expected result:** the withdrawal maximum is enforced.

| Actual result | Status | Notes / Bug ID |
| --- | --- | --- |
|  | Not Tested |  |

### TC-WDR-003 · Withdrawal below the minimum

| Module | Priority | Test type | Execution | Required role |
| --- | --- | --- | --- | --- |
| Withdrawal | P1 | Boundary | Browser | CUSTOMER |

**Preconditions:** TC-WDR-002.
**Test data:** `99.99`.

| # | Step | Expected result |
| --- | --- | --- |
| 1 | Withdraw `99.99` | "This amount cannot be used. Check the minimum amount and use at most 2 decimal places." |

**Final expected result:** the withdrawal minimum is 100.00.

| Actual result | Status | Notes / Bug ID |
| --- | --- | --- |
|  | Not Tested |  |

### TC-WDR-004 · Daily withdrawal limit boundary

| Module | Priority | Test type | Execution | Required role |
| --- | --- | --- | --- | --- |
| Withdrawal | P0 | Boundary · Business rule | Browser | CUSTOMER |

**Preconditions:** CUST-A has withdrawn 30,000.00 today.
**Test data:** `20000.00`, then `100.00`.

| # | Step | Expected result |
| --- | --- | --- |
| 1 | Withdraw `20000.00` | "Withdrawal completed"; balance 150,000.00 THB; Used today 50,000.00, Left today 0.00 |
| 2 | Withdraw `100.00` | "Daily limit exceeded. Wait until tomorrow or upgrade your level." |

**Final expected result:** withdrawals up to exactly 50,000.00 a day are accepted.

| Actual result | Status | Notes / Bug ID |
| --- | --- | --- |
|  | Not Tested |  |

### TC-WDR-005 · Withdrawal larger than the balance (CUST-C)

| Module | Priority | Test type | Execution | Required role |
| --- | --- | --- | --- | --- |
| Withdrawal | P0 | Negative · Business rule | Browser | CUSTOMER |

**Preconditions:** CUST-C balance 500.00 (or 502.00 after T1/T2).
**Test data:** `1000.00`.

| # | Step | Expected result |
| --- | --- | --- |
| 1 | As CUST-C, withdraw `1000.00` | "Insufficient balance. Deposit or reduce the amount." |
| 2 | Check the balance | Unchanged |

**Final expected result:** a withdrawal can never make the balance negative.

| Actual result | Status | Notes / Bug ID |
| --- | --- | --- |
|  | Not Tested |  |

### TC-WDR-006 · The withdrawal page differs from the deposit page where it should

| Module | Priority | Test type | Execution | Required role |
| --- | --- | --- | --- | --- |
| Withdrawal | P2 | UI/UX | Browser | CUSTOMER |

**Preconditions:** CUST-A.
**Test data:** none.

| # | Step | Expected result |
| --- | --- | --- |
| 1 | Open `/withdraw` | Tab title "Withdrawal · Digital Wallet", h1 "Withdrawal" |
| 2 | Compare with `/deposit` | No Note field; the review row says "To:" instead of "From:"; the wallet card shows the withdrawal limits |

**Final expected result:** the withdrawal page shows only what applies to withdrawals.

| Actual result | Status | Notes / Bug ID |
| --- | --- | --- |
|  | Not Tested |  |

## Phase 5: Transfers and risk scoring

Do TC-TRF-001 … 009 and TC-TRF-012 first. They create no risk assessment. Then send T1–T5 (TC-RSK-001 … 005) **within 10 minutes**, without pauses.

### TC-TRF-001 · Recipient wallet number format checks

| Module | Priority | Test type | Execution | Required role |
| --- | --- | --- | --- | --- |
| Transfer | P1 | Negative · Validation | Browser | CUSTOMER |

**Preconditions:** CUST-A signed in.
**Test data:** empty, `1234567890`, `12345abc901`, `123 456 789 01`.

| # | Step | Expected result |
| --- | --- | --- |
| 1 | Open **Transfer** | h1 "Transfer"; the stepper Recipient, Details, Review, Done; field Recipient's wallet number (hint "The 11-digit number shown on the recipient's wallet. We show their masked name so you can check it before you send."); **Find recipient**, **Cancel** |
| 2 | **Find recipient** with the field empty | "Enter the wallet number." |
| 3 | `1234567890` | "A wallet number has exactly 11 digits, with no spaces or other characters." |
| 4 | `12345abc901` and `123 456 789 01` | The same message |
| 5 | CUST-C's number with a space before and after | Accepted (surrounding spaces are dropped) and looked up |

**Final expected result:** only 11 digits are looked up.

| Actual result | Status | Notes / Bug ID |
| --- | --- | --- |
|  | Not Tested |  |

### TC-TRF-002 · An unknown number and a wrong check digit get the same answer

| Module | Priority | Test type | Execution | Required role |
| --- | --- | --- | --- | --- |
| Transfer | P0 | Negative · Security (no existence disclosure) | Browser | CUSTOMER |

**Preconditions:** CUST-A; fewer than 8 lookups in the last minute.
**Test data:** CUST-C's number with its last digit changed.

| # | Step | Expected result |
| --- | --- | --- |
| 1 | Look up the changed number | "No wallet can receive money at this number. Check the number and try again." |
| 2 | Look up `00000000000` | The identical message |

**Final expected result:** the answer never says why a number cannot receive money.

| Actual result | Status | Notes / Bug ID |
| --- | --- | --- |
|  | Not Tested |  |

### TC-TRF-003 · Looking up your own wallet number gets the same answer (PI-04)

| Module | Priority | Test type | Execution | Required role |
| --- | --- | --- | --- | --- |
| Transfer | P1 | Business rule | Browser | CUSTOMER |

**Preconditions:** CUST-A.
**Test data:** CUST-A's own number.

| # | Step | Expected result |
| --- | --- | --- |
| 1 | Look up CUST-A's own number | "No wallet can receive money at this number. Check the number and try again." |

**Final expected result:** a customer cannot pick their own wallet; the UI never reaches `SELF_TRANSFER` (see TC-VAL-009 for the API).

| Actual result | Status | Notes / Bug ID |
| --- | --- | --- |
|  | Not Tested |  |

### TC-TRF-004 · A successful lookup shows the masked recipient

| Module | Priority | Test type | Execution | Required role |
| --- | --- | --- | --- | --- |
| Transfer | P1 | Happy path · Data protection | Browser | CUSTOMER |

**Preconditions:** CUST-A; CUST-C's wallet active.
**Test data:** CUST-C's number.

| # | Step | Expected result |
| --- | --- | --- |
| 1 | Look up CUST-C's number | "Checking…", then the Details step: a recipient box with the masked name (for example "Chai E.") and a masked wallet number (most digits hidden); fields Amount (THB) and Description (optional) (hint "For your own records, up to 140 characters, on one line. The recipient does not see it."); **Change recipient**, **Review**, **Cancel** |

**Final expected result:** the sender can recognise the recipient without seeing their full name or number.

| Actual result | Status | Notes / Bug ID |
| --- | --- | --- |
|  | Not Tested |  |

### TC-TRF-005 · A transfer below the minimum is refused

| Module | Priority | Test type | Execution | Required role |
| --- | --- | --- | --- | --- |
| Transfer | P1 | Boundary | Browser | CUSTOMER |

**Preconditions:** TC-TRF-004 (recipient CUST-C chosen).
**Test data:** `0.99`.

| # | Step | Expected result |
| --- | --- | --- |
| 1 | Amount `0.99`, **Review**, **Confirm transfer** | "This amount cannot be used. Check the minimum amount and use at most 2 decimal places." |
| 2 | Check the balance | 150,000.00 THB |

**Final expected result:** the transfer minimum is 1.00.

| Actual result | Status | Notes / Bug ID |
| --- | --- | --- |
|  | Not Tested |  |

### TC-TRF-006 · A transfer above the maximum per transaction is refused

| Module | Priority | Test type | Execution | Required role |
| --- | --- | --- | --- | --- |
| Transfer | P0 | Boundary · Business rule | Browser | CUSTOMER |

**Preconditions:** recipient CUST-C chosen.
**Test data:** `50000.01`.

| # | Step | Expected result |
| --- | --- | --- |
| 1 | **Edit**, Amount `50000.01`, **Review**, **Confirm transfer** | "The amount is above the limit for a single transaction. Use a smaller amount." |

**Final expected result:** the transfer maximum of 50,000.00 is enforced before any risk check.

| Actual result | Status | Notes / Bug ID |
| --- | --- | --- |
|  | Not Tested |  |

### TC-TRF-007 · Transfer description validation

| Module | Priority | Test type | Execution | Required role |
| --- | --- | --- | --- | --- |
| Transfer | P2 | Validation · Boundary | Browser | CUSTOMER |

**Preconditions:** recipient chosen. No request is sent in this case.
**Test data:** 141 × `d`; 140 × `d`; `Lunch 🍜`; a tab character.

| # | Step | Expected result |
| --- | --- | --- |
| 1 | Amount `10`, Description 141 × `d`, **Review** | "Description can have at most 140 characters." |
| 2 | 140 × `d` | Accepted; the review shows the description |
| 3 | **Edit**, Description `Lunch 🍜` | Accepted (the emoji is one character) |
| 4 | **Edit**, paste a text with a tab character | "Description cannot contain control or formatting characters, such as line breaks, tabs or invisible characters." |
| 5 | Click **Cancel**, then **Leave** | Back to `/`; nothing sent |

**Final expected result:** the description is limited to one line of 140 characters.

| Actual result | Status | Notes / Bug ID |
| --- | --- | --- |
|  | Not Tested |  |

### TC-TRF-008 · The wallet-number lookup limit (10 per minute)

| Module | Priority | Test type | Execution | Required role |
| --- | --- | --- | --- | --- |
| Transfer | P2 | Business rule · Error and recovery | Browser | CUSTOMER |

**Preconditions:** CUST-B (so that CUST-A's flow is not delayed). Lookups create no risk assessment.
**Test data:** `00000000000`.

| # | Step | Expected result |
| --- | --- | --- |
| 1 | As CUST-B, look up `00000000000` 11 times within one minute | Lookups 1–10: the not-found message. Lookup 11: "Too many wallet number checks. Please wait N seconds and try again."; **Find recipient** shows "Wait N s" and is disabled |
| 2 | Wait until the countdown ends, then look up CUST-C's number | The recipient is found |

**Final expected result:** lookups are limited per user so wallet numbers cannot be guessed.

| Actual result | Status | Notes / Bug ID |
| --- | --- | --- |
|  | Not Tested |  |

### TC-TRF-009 · Review step: Edit, Change recipient and Cancel

| Module | Priority | Test type | Execution | Required role |
| --- | --- | --- | --- | --- |
| Transfer | P2 | UI/UX | Browser | CUSTOMER |

**Preconditions:** CUST-A, recipient CUST-C.
**Test data:** Amount `5`, Description `Nav test`.

| # | Step | Expected result |
| --- | --- | --- |
| 1 | Enter the data, **Review** | "Confirm your transfer": the amount, the masked recipient, the description; **Confirm transfer**, **Edit**, **Change recipient** |
| 2 | **Edit** | Details step with the values kept |
| 3 | **Review** → **Change recipient** | Recipient step with the wallet number kept |
| 4 | **Cancel** → **Leave** | `/`; nothing was sent (balance unchanged) |

**Final expected result:** the steps can be revisited without sending anything.

| Actual result | Status | Notes / Bug ID |
| --- | --- | --- |
|  | Not Tested |  |

### TC-TRF-012 · A transfer larger than the balance is refused (CUST-C)

| Module | Priority | Test type | Execution | Required role |
| --- | --- | --- | --- | --- |
| Transfer | P0 | Negative · Business rule | Browser | CUSTOMER |

**Preconditions:** CUST-C active with 500.00 THB (TC-DEP-010); run **before T1**. A refused transfer creates no risk assessment, so it does not affect the window.
**Test data:** recipient CUST-A; Amount `600.00`.

| # | Step | Expected result |
| --- | --- | --- |
| 1 | As CUST-C, look up CUST-A and send `600.00` | "Insufficient balance. Deposit or reduce the amount." |
| 2 | Check both balances | CUST-C 500.00 THB, CUST-A 150,000.00 THB: unchanged |

**Final expected result:** a transfer can never overdraw the sender.

| Actual result | Status | Notes / Bug ID |
| --- | --- | --- |
|  | Not Tested |  |

### TC-RSK-001 · T1: a small transfer to a new recipient completes (score 35)

| Module | Priority | Test type | Execution | Required role |
| --- | --- | --- | --- | --- |
| Transfer · Risk scoring | P0 | Happy path · Boundary (minimum) · Cross-role | Browser | CUSTOMER |

**Preconditions:** CUST-A balance 150,000.00, wallet younger than 24 hours; no transfer yet. **Note the time: the 10-minute window starts now.**
**Test data:** recipient CUST-C; Amount `1.00`; Description `T1 warm-up`.

| # | Step | Expected result |
| --- | --- | --- |
| 1 | Send `1.00` to CUST-C | "Sending…", then "Transfer completed" with a summary: Status "Completed", Direction "Sent", To (masked), Amount, Reference, Created, Ledger "Posted"; **Back to your wallet**, **View receipt**, **Make another transfer** |
| 2 | Write T1's Reference in the execution log | — |
| 3 | In Mailpit | CUST-A: "Your transfer was completed"; CUST-C: "You received a transfer" |

**Final expected result:** T1 completes at the minimum amount.

| Actual result | Status | Notes / Bug ID |
| --- | --- | --- |
|  | Not Tested |  |

### TC-RSK-002 · T2: a second small transfer completes (score 20)

| Module | Priority | Test type | Execution | Required role |
| --- | --- | --- | --- | --- |
| Transfer · Risk scoring | P1 | Happy path | Browser | CUSTOMER |

**Preconditions:** right after T1.
**Test data:** recipient CUST-C; `1.00`; `T2 warm-up`.

| # | Step | Expected result |
| --- | --- | --- |
| 1 | **Make another transfer**, send `1.00` to CUST-C | "Transfer completed"; note T2's Reference |
| 2 | Check the balance | 149,998.00 THB |

**Final expected result:** T2 completes; the sender now has 2 assessments in the window.

| Actual result | Status | Notes / Bug ID |
| --- | --- | --- |
|  | Not Tested |  |

### TC-RSK-003 · T3: a large transfer to a new recipient is held for review (score 80)

| Module | Priority | Test type | Execution | Required role |
| --- | --- | --- | --- | --- |
| Transfer · Risk scoring | P0 | Business rule · State transition | Browser | CUSTOMER |

**Preconditions:** right after T2; CUST-A has never completed a transfer to CUST-B.
**Test data:** recipient CUST-B; `40000.01`; `T3 hold`.

| # | Step | Expected result |
| --- | --- | --- |
| 1 | Send `40000.01` to CUST-B | Amber "Transfer held for review" with the deadline text and the note "The amount is held from your available balance while we review the transfer, for at most 24 hours. The recipient receives nothing until it is approved. If it is not decided in time, it expires and the held amount returns to your available balance."; Status "Held for review"; Review deadline about 24 hours from now; a **Cancel** control |
| 2 | Note T3's Reference. **Keep this tab open** (TC-REV-008 uses it) | — |
| 3 | Open **My Wallet** in a second tab | Available balance 109,997.99 THB; Reserved 40,000.01 THB; Transfer Used today 40,002.01 (used plus reserved) or the equivalent Left today 59,997.99 |
| 4 | In Mailpit | CUST-A: "Your transfer is waiting for review"; CUST-B: nothing |
| 5 | As CUST-B, open **Transactions** and the **Transfers** tab | T3 is **not** shown (the recipient sees only completed transfers) |

**Final expected result:** T3 is `PENDING_REVIEW`; the amount is reserved, not moved.

| Actual result | Status | Notes / Bug ID |
| --- | --- | --- |
|  | Not Tested |  |

### TC-RSK-004 · T4: a second held transfer is cancelled by the sender

| Module | Priority | Test type | Execution | Required role |
| --- | --- | --- | --- | --- |
| Transfer | P0 | State transition · Happy path | Browser | CUSTOMER |

**Preconditions:** right after T3, still within the window.
**Test data:** recipient CUST-B; `40000.01`; `T4 cancel`.

| # | Step | Expected result |
| --- | --- | --- |
| 1 | Send `40000.01` to CUST-B | "Transfer held for review"; note T4's Reference; Reserved now 80,000.02 THB |
| 2 | Click **Cancel** on the result | "Cancel this transfer?" with the warning "The transfer will not be sent, and the held amount returns to your available balance. This cannot be undone."; **Yes, cancel the transfer** and **Keep the transfer** |
| 3 | Press Escape | The dialog closes; T4 is still held |
| 4 | **Cancel** → **Yes, cancel the transfer** | "Cancelling…", then "The transfer was cancelled. The held amount is back in your available balance."; Status "Cancelled" |
| 5 | Check My Wallet | Available 109,997.99 THB, Reserved 40,000.01 THB |
| 6 | In Mailpit | CUST-A: "Your transfer was cancelled" |

**Final expected result:** a held transfer can be cancelled by its sender; the reservation is released.

| Actual result | Status | Notes / Bug ID |
| --- | --- | --- |
|  | Not Tested |  |

### TC-RSK-005 · T5: the fifth transfer in 10 minutes is refused by the risk rules (score 90)

| Module | Priority | Test type | Execution | Required role |
| --- | --- | --- | --- | --- |
| Risk scoring · Blocked transfer | P0 | Business rule · Negative | Browser | CUSTOMER |

**Preconditions:** T4 cancelled; less than 10 minutes since T1.
**Test data:** recipient CUST-B; `40000.01`; `T5 block`.

| # | Step | Expected result |
| --- | --- | --- |
| 1 | Send `40000.01` to CUST-B | In the confirm panel: "The transfer was refused.", "No money left your wallet." and "If you think this is a mistake, contact support and give the reference above." with the reference. No reason is given |
| 2 | Note T5's Reference | — |
| 3 | Check My Wallet | Available 109,997.99 THB, Reserved 40,000.01 THB: unchanged |
| 4 | Open the **Transfers** tab | T5 is listed with the status "Refused" |
| 5 | In Mailpit | No email for T5 |

**Final expected result:** T5 is `BLOCKED`, moves no money, sends no email, and opens an investigation (checked in TC-INV-001).

| Actual result | Status | Notes / Bug ID |
| --- | --- | --- |
|  | Not Tested |  |

### TC-RSK-006 · API: a cancelled transfer cannot be cancelled again; the recipient cannot see it

| Module | Priority | Test type | Execution | Required role |
| --- | --- | --- | --- | --- |
| Transfer | P1 | Negative · State transition · Access | API | CUSTOMER |

**Preconditions:** T4 cancelled, T5 refused; T4's and T5's transfer ids (from the Details link URL `/transfers/{id}`).
**Test data:** `TOKEN_A`, `TOKEN_B`.

| # | Step | Expected result |
| --- | --- | --- |
| 1 | `curl -s -i -X POST $API/transfers/<T4 id>/cancel -H "Authorization: Bearer $TOKEN_A"` | `409`, `"errorCode":"INVALID_TRANSFER_STATE"` |
| 2 | `curl -s -i $API/transfers/<T4 id> -H "Authorization: Bearer $TOKEN_B"` | `404` with the standard not-found body |
| 3 | The same for T5 and T3 as CUST-B | `404` for both |
| 4 | `curl -s -i -X POST $API/transfers/<T3 id>/cancel -H "Authorization: Bearer $TOKEN_B"` | `404` (only the sender may cancel) |

**Final expected result:** cancel works once and only for the sender; the recipient sees only completed transfers.

| Actual result | Status | Notes / Bug ID |
| --- | --- | --- |
|  | Not Tested |  |

## Phase 6: Transfer reviews, follow-up transfers, investigations and the staff dashboard

### TC-REV-001 · The Transfer reviews queue

| Module | Priority | Test type | Execution | Required role |
| --- | --- | --- | --- | --- |
| Transfer review | P1 | Happy path | Browser | COMPLIANCE_OFFICER |

**Preconditions:** T3 is held; T4 is cancelled; T5 is refused.
**Test data:** none.

| # | Step | Expected result |
| --- | --- | --- |
| 1 | As COMPLIANCE, open **Transfer reviews** | `/admin/transfer-reviews`; two notes, including "An overdue transfer stays listed until it is expired. Approving or rejecting it after its deadline expires it instead, and the held amount returns to the sender."; the heading "Held for review, page 1" with **Refresh** |
| 2 | Read the table | One row: T3's Reference, Amount 40,000.01 THB (right-aligned), Held, Review deadline (no "Overdue" chip), Score 80. T4 (cancelled) and T5 (refused) are **not** listed |

**Final expected result:** only `PENDING_REVIEW` transfers wait for a decision.

| Actual result | Status | Notes / Bug ID |
| --- | --- | --- |
|  | Not Tested |  |

### TC-REV-002 · The Transfer review detail shows the score and the rules

| Module | Priority | Test type | Execution | Required role |
| --- | --- | --- | --- | --- |
| Transfer review · Risk scoring | P1 | Business rule | Browser | COMPLIANCE_OFFICER |

**Preconditions:** TC-REV-001.
**Test data:** T3.

| # | Step | Expected result |
| --- | --- | --- |
| 1 | Open T3 | `/admin/transfer-reviews/{id}`, tab title "Transfer review · Digital Wallet"; the header card with the status chip and the amount 40,000.01 THB |
| 2 | Read **Transfer** | Reference and Transfer ID, each with **Copy**; held and deadline times |
| 3 | Read **Risk assessment** | Score 80 / 100, Decision "Manual review"; rules with weights: New sender wallet 20, Transfer frequency 15, Transfer amount 30, New recipient 15 |
| 4 | Read **Sender** and **Recipient** | Sender: Alice Tester, a masked wallet number, Customer ID with **Copy**. Recipient: Ben Sample, likewise |
| 5 | Read **Review history** | No decision entries yet |
| 6 | Look for the description `T3 hold` | Not shown anywhere |

**Final expected result:** the reviewer sees why the transfer was held. The rule weights add up to the score.

| Actual result | Status | Notes / Bug ID |
| --- | --- | --- |
|  | Not Tested |  |

### TC-REV-003 · Approve T3: the money moves, and both customers are told

| Module | Priority | Test type | Execution | Required role |
| --- | --- | --- | --- | --- |
| Transfer review | P0 | Happy path · Cross-role · State transition | Browser | COMPLIANCE_OFFICER, CUSTOMER |

**Preconditions:** TC-REV-002. CUST-A's tab from TC-RSK-003 is still open (the same tab, not reloaded).
**Test data:** none.

| # | Step | Expected result |
| --- | --- | --- |
| 1 | As COMPLIANCE, click **Approve** | "Approve this transfer?" with the warning "Approving moves the money to the recipient now. This cannot be undone. If a wallet is frozen or closed, the transfer is rejected instead and the held amount returns to the sender." It repeats the amount, the reference and both names; **Yes, approve and send the money**, **Cancel** |
| 2 | **Yes, approve and send the money** | "Transfer approved. The latest details are shown below."; status Completed; Review history shows an "Approved" entry by Staff |
| 3 | In CUST-A's tab, click **Overview** in the navigation (do not reload) and click **Refresh** | The notice "Your transfer {T3 reference} was approved and sent." with **Open the transfer** and **Dismiss** |
| 4 | Open **My Wallet** | Available 109,997.99 THB, Reserved 0.00 THB |
| 5 | As CUST-B, open **My Wallet** and the **Transfers** tab | Available 40,000.01 THB; T3 listed as Received, Completed, +40,000.01 THB |
| 6 | In Mailpit | CUST-A: "Your transfer was completed"; CUST-B: "You received a transfer" |
| 7 | COMPLIANCE: Transfer reviews list | Empty: "No transfers are waiting for review." |

**Final expected result:** an approval completes the held transfer in one step and notifies both parties.

| Actual result | Status | Notes / Bug ID |
| --- | --- | --- |
|  | Not Tested |  |

### TC-REV-004 · A second decision on the same transfer is refused

| Module | Priority | Test type | Execution | Required role |
| --- | --- | --- | --- | --- |
| Transfer review | P1 | Duplicate submission · Error and recovery | Browser, API | COMPLIANCE_OFFICER |

**Preconditions:** T3 approved. A second tab that opened T3's review **before** the approval, or the API.
**Test data:** a COMPLIANCE token: `TOKEN_CO` from the login helper.

| # | Step | Expected result |
| --- | --- | --- |
| 1 | In the stale tab, click **Approve** → **Yes, approve and send the money** | A page notice (409) and a reload that shows the transfer Completed |
| 2 | `curl -s -i -X POST $API/admin/transfer-reviews/<T3 id>/reject -H "Authorization: Bearer $TOKEN_CO" -H 'Content-Type: application/json' -d '{"reason":"QA repeat"}'` | `409` (`INVALID_TRANSFER_STATE`) |
| 3 | CUST-B's balance | Still 40,000.01 THB: nothing moved twice |

**Final expected result:** a decision can be made once.

| Actual result | Status | Notes / Bug ID |
| --- | --- | --- |
|  | Not Tested |  |

### TC-TRF-010 · A 50,000.00 transfer to a known recipient completes (Monitor)

| Module | Priority | Test type | Execution | Required role |
| --- | --- | --- | --- | --- |
| Transfer · Risk scoring | P1 | Boundary (maximum) · Business rule | Browser | CUSTOMER |

**Preconditions:** **at least 10 minutes after T5**; CUST-A available 109,997.99, transfer used today 40,002.01.
**Test data:** recipient CUST-C; `50000.00`.

| # | Step | Expected result |
| --- | --- | --- |
| 1 | Send `50000.00` to CUST-C | "Transfer completed" (score 50 = wallet age 20 + amount 30: Monitor, which completes) |
| 2 | Check My Wallet | Available 59,997.99 THB; Transfer Used today 90,002.01, Left today 9,997.99 |

**Final expected result:** the maximum per transaction is accepted, and a Monitor score does not stop the transfer.

| Actual result | Status | Notes / Bug ID |
| --- | --- | --- |
|  | Not Tested |  |

### TC-TRF-011 · Daily transfer limit boundary (tier Basic)

| Module | Priority | Test type | Execution | Required role |
| --- | --- | --- | --- | --- |
| Transfer | P0 | Boundary · Business rule | Browser | CUSTOMER |

**Preconditions:** TC-TRF-010 on the same Bangkok day.
**Test data:** `10000.00`, then `9997.99`.

| # | Step | Expected result |
| --- | --- | --- |
| 1 | Send `10000.00` to CUST-C | "Daily limit exceeded. Wait until tomorrow or upgrade your level." |
| 2 | Send `9997.99` to CUST-C | "Transfer completed" |
| 3 | Check My Wallet | Available 50,000.00 THB; Transfer Left today 0.00 |

**Final expected result:** transfers up to exactly 100,000.00 a day are accepted for a Basic wallet.

| Actual result | Status | Notes / Bug ID |
| --- | --- | --- |
|  | Not Tested |  |

### TC-REV-005 · Prepare CUST-B's two held transfers (H-B3 and H-B4)

| Module | Priority | Test type | Execution | Required role |
| --- | --- | --- | --- | --- |
| Transfer · Risk scoring | P1 | Data preparation · Business rule | Browser | CUSTOMER |

**Preconditions:** CUST-B has 40,000.01 THB, a wallet younger than 24 hours and no sent transfer. CUST-C is active. **Send H-B1 to H-B4 within 10 minutes.**
**Test data:** [TEST_DATA.md §3.2](TEST_DATA.md#32-cust-b-tier-verified).

| # | Step | Expected result |
| --- | --- | --- |
| 1 | As CUST-B, deposit `50000.00` | Balance 90,000.01 THB |
| 2 | H-B1: send `1.00` to CUST-A | "Transfer completed" |
| 3 | H-B2: send `1.00` to CUST-A | "Transfer completed" |
| 4 | H-B3: send `40000.01` to CUST-C | "Transfer held for review"; note the Reference |
| 5 | H-B4: send `40000.01` to CUST-C | "Transfer held for review"; note the Reference |
| 6 | Check My Wallet | Available 9,998.98 THB, Reserved 80,000.02 THB |

**Final expected result:** two transfers from CUST-B wait for review.

| Actual result | Status | Notes / Bug ID |
| --- | --- | --- |
|  | Not Tested |  |

### TC-REV-006 · Reject H-B4 with a staff-only reason

| Module | Priority | Test type | Execution | Required role |
| --- | --- | --- | --- | --- |
| Transfer review | P0 | Happy path · Validation · Cross-role | Browser | COMPLIANCE_OFFICER, CUSTOMER |

**Preconditions:** TC-REV-005.
**Test data:** empty, `---`, 501 × `r`; then `QA test: recipient details need confirmation.`

| # | Step | Expected result |
| --- | --- | --- |
| 1 | As COMPLIANCE, open H-B4 and click **Reject** | "Reject this transfer": the Reason field with the hint "Staff only: the customer never sees this text, only a generic category ("Declined after review")." and the counter "0 / 500"; **Continue**, **Cancel** |
| 2 | **Continue** with the field empty, then `---`, then 501 × `r` | "Enter a reason."; "Reason must contain a letter or a digit."; "Reason must have at most 500 characters." |
| 3 | Type the valid reason, **Continue** | "Reject this transfer?" with the warning "Rejecting ends this transfer. The held amount returns to the sender, and the recipient receives nothing." and "Your reason (staff only)" quoted; **Yes, reject and return the money**, **Change the reason**, **Cancel** |
| 4 | **Yes, reject and return the money** | "Rejecting…", then "Transfer rejected. The held amount has returned to the sender."; the Transfer card shows "Rejection category (customer sees)": Declined after review |
| 5 | As CUST-B, open H-B4 from the **Transfers** tab | Status "Rejected", Reason "Declined after review."; the staff reason is **not** shown |
| 6 | CUST-B's My Wallet | Available 49,998.99 THB, Reserved 40,000.01 THB |
| 7 | In Mailpit | CUST-B: "Your transfer was not completed", without the staff reason. CUST-C: nothing |

**Final expected result:** the reject releases the hold. The customer sees only the category; the reason stays with staff.

| Actual result | Status | Notes / Bug ID |
| --- | --- | --- |
|  | Not Tested |  |

### TC-REV-007 · Approving H-B3 while the recipient is frozen rejects it instead

| Module | Priority | Test type | Execution | Required role |
| --- | --- | --- | --- | --- |
| Transfer review · Freeze | P0 | Business rule · Cross-role · State transition | Browser | ADMIN, COMPLIANCE_OFFICER, CUSTOMER |

**Preconditions:** H-B3 held; CUST-C active.
**Test data:** freeze and unfreeze reasons from TEST_DATA §4.

| # | Step | Expected result |
| --- | --- | --- |
| 1 | As ADMIN, run **TC-FRZ-001** (freeze CUST-C) | CUST-C's wallet is Frozen |
| 2 | As COMPLIANCE, open H-B3, **Approve** → **Yes, approve and send the money** | "Not approved: a wallet is frozen or closed, so the transfer was rejected instead and the held amount has returned to the sender. The recipient received nothing." |
| 3 | Read the Transfer card and the Review history | Status Rejected; "Rejection category (customer sees)": Wallet unavailable; the history names the decision source (for example "Recipient's wallet frozen") |
| 4 | As CUST-B, open H-B3 | Status "Rejected", Reason "Not completed because a wallet could not take part in the transfer." |
| 5 | CUST-B's My Wallet | Available 89,999.00 THB, Reserved 0.00 THB |
| 6 | CUST-C's balance | Unchanged |
| 7 | In Mailpit | CUST-B: "Your transfer was not completed" |
| 8 | As ADMIN, run **TC-FRZ-005** (unfreeze CUST-C) | CUST-C active again |

**Final expected result:** money never reaches a frozen wallet. The approval turns into a rejection with the category `WALLET_UNAVAILABLE`.

| Actual result | Status | Notes / Bug ID |
| --- | --- | --- |
|  | Not Tested |  |

### TC-REV-008 · The sender's in-session decision notices

| Module | Priority | Test type | Execution | Required role |
| --- | --- | --- | --- | --- |
| Transfer review | P2 | UI/UX · Cross-role | Browser | CUSTOMER |

**Preconditions:** CUST-B's tab that sent H-B3 and H-B4 stayed open, without a reload, during TC-REV-006 and -007.
**Test data:** none.

| # | Step | Expected result |
| --- | --- | --- |
| 1 | In that tab, open **Overview** from the navigation and click **Refresh** | Notices "Your transfer {H-B4 reference} was rejected after review. The held amount is back in your available balance." and the same for H-B3, each with **Open the transfer** and **Dismiss** |
| 2 | Click **Dismiss** on one | It disappears |
| 3 | Reload the page | The notices are gone (they are kept for this session only) |

**Final expected result:** a customer who waits in the app is told about decisions without polling.

| Actual result | Status | Notes / Bug ID |
| --- | --- | --- |
|  | Not Tested |  |

### TC-INV-001 · The Investigations list opens on the open ones

| Module | Priority | Test type | Execution | Required role |
| --- | --- | --- | --- | --- |
| Investigations | P1 | Happy path | Browser | COMPLIANCE_OFFICER |

**Preconditions:** T5 was refused (TC-RSK-005).
**Test data:** none.

| # | Step | Expected result |
| --- | --- | --- |
| 1 | Open **Investigations** | h1 "Investigations"; the intro "The system opens an investigation when a transfer is blocked by the risk rules. The list opens on the open ones."; Status select "Open"; the heading "Open, page 1" |
| 2 | Read the table | One row: Opened, the status chip "Open", Amount 40,000.01 THB, Score "90 / 100", Closed "Not closed", a **Review** link |
| 3 | Set Status to "Closed" | "There are no closed investigations." |
| 4 | Set Status to "All" | The same single row |

**Final expected result:** each blocked transfer opens exactly one investigation.

| Actual result | Status | Notes / Bug ID |
| --- | --- | --- |
|  | Not Tested |  |

### TC-INV-002 · The investigation detail

| Module | Priority | Test type | Execution | Required role |
| --- | --- | --- | --- | --- |
| Investigations | P1 | Happy path · Data protection | Browser | COMPLIANCE_OFFICER |

**Preconditions:** TC-INV-001.
**Test data:** none.

| # | Step | Expected result |
| --- | --- | --- |
| 1 | Click **Review** | h1 "Investigation"; the status chip and **Refresh** |
| 2 | Read **Investigation details** | Opened; Closed "Not closed"; Closed by; Outcome; Investigation ID with **Copy** |
| 3 | Read the panel **Close this investigation** | Shown above the other sections, with the Outcome field and **Close investigation** |
| 4 | Read **Risk assessment** | Score 90 / 100, Decision "Block" (with the code BLOCK), Amount 40,000.01; Triggered rules: New sender wallet 20, Transfer frequency 25, Transfer amount 30, New recipient 15 |
| 5 | Read **Transfer** and **Sender** | T5's Reference (with **Copy**), status "Refused", the Transfer ID; Sender "Alice Tester" with the Customer ID |
| 6 | Look for the recipient | No recipient and no wallet numbers are shown |

**Final expected result:** the investigation shows the blocked transfer and its sender only.

| Actual result | Status | Notes / Bug ID |
| --- | --- | --- |
|  | Not Tested |  |

### TC-INV-003 · Investigation outcome validation

| Module | Priority | Test type | Execution | Required role |
| --- | --- | --- | --- | --- |
| Investigations | P2 | Negative · Validation | Browser | COMPLIANCE_OFFICER |

**Preconditions:** TC-INV-002.
**Test data:** empty, `---`, 501 × `r`.

| # | Step | Expected result |
| --- | --- | --- |
| 1 | **Close investigation** with Outcome empty | "Enter an outcome." |
| 2 | `---` | "Outcome must contain a letter or a digit." |
| 3 | 501 × `r` | "Outcome must have at most 500 characters." |

**Final expected result:** an investigation cannot be closed without a meaningful outcome.

| Actual result | Status | Notes / Bug ID |
| --- | --- | --- |
|  | Not Tested |  |

### TC-INV-004 · Close the investigation

| Module | Priority | Test type | Execution | Required role |
| --- | --- | --- | --- | --- |
| Investigations | P0 | Happy path · State transition | Browser | COMPLIANCE_OFFICER |

**Preconditions:** TC-INV-003.
**Test data:** Outcome `Reviewed with the sender; activity was a test sequence. No further action.`

| # | Step | Expected result |
| --- | --- | --- |
| 1 | Type the outcome, click **Close investigation** | "Close this investigation?" with "Closing is final: the outcome is recorded for staff and the investigation cannot be reopened or changed. Customers never see it." and "Your outcome (staff only)" quoted; **Cancel**, **Yes, close it** |
| 2 | Press Escape | The dialog closes; still Open |
| 3 | Open it again and click **Yes, close it** | "Closing…", then "The investigation is closed. The outcome is recorded as shown below." (focused); status Closed; Closed and Closed by filled in; Outcome shows the text; the close panel is gone |
| 4 | Investigations list with Status "Closed" | The row with a **Details** link |
| 5 | As CUST-A, open T5 | Still "Refused"; nothing about the investigation is shown |

**Final expected result:** the investigation is closed once and for all; the customer never sees it.

| Actual result | Status | Notes / Bug ID |
| --- | --- | --- |
|  | Not Tested |  |

### TC-INV-005 · Closing again is refused

| Module | Priority | Test type | Execution | Required role |
| --- | --- | --- | --- | --- |
| Investigations | P1 | Duplicate submission | API | COMPLIANCE_OFFICER |

**Preconditions:** TC-INV-004; the investigation id from the URL.
**Test data:** `TOKEN_CO`.

| # | Step | Expected result |
| --- | --- | --- |
| 1 | `curl -s -i -X POST $API/admin/investigations/<id>/close -H "Authorization: Bearer $TOKEN_CO" -H 'Content-Type: application/json' -d '{"outcome":"Second close"}'` | `409`, `"errorCode":"INVALID_INVESTIGATION_STATE"` |
| 2 | Reload the detail page | The outcome is still the first one |

**Final expected result:** a closed investigation cannot be changed.

| Actual result | Status | Notes / Bug ID |
| --- | --- | --- |
|  | Not Tested |  |

### TC-STF-001 · The compliance Dashboard counts and links

| Module | Priority | Test type | Execution | Required role |
| --- | --- | --- | --- | --- |
| Staff dashboard | P2 | Happy path · Data consistency | Browser | COMPLIANCE_OFFICER |

**Preconditions:** best run right after TC-REV-005 (2 held), then again after TC-REV-007.
**Test data:** none.

| # | Step | Expected result |
| --- | --- | --- |
| 1 | After TC-REV-005, open **Dashboard** | Pending KYC "1 application" (CUST-D); Held transfers 2 with "Earliest deadline …"; Open investigations 1; **Next to review** lists H-B3 and H-B4 with reference, amount, deadline and a **Review** link |
| 2 | Click "Go to Transfer reviews" | The Transfer reviews list |
| 3 | After TC-REV-007 and TC-INV-004, back on the Dashboard, click **Refresh** | Held transfers 0 ("Nothing waiting."); Open investigations 0; "Updated" shows the new time |

**Final expected result:** the counts match the queues.

| Actual result | Status | Notes / Bug ID |
| --- | --- | --- |
|  | Not Tested |  |

### TC-STF-002 · The ADMIN Dashboard figures, without audit rows

| Module | Priority | Test type | Execution | Required role |
| --- | --- | --- | --- | --- |
| Staff dashboard | P2 | Business rule · Data consistency | Browser | ADMIN |

**Preconditions:** ADMIN signed in; CUST-B signed in in another window. (Use CUST-B: CUST-A has used its daily deposit limit, and CUST-C's wallet is frozen at this point by TC-REV-007.)
**Test data:** CUST-B deposits 100.00 ([TEST_DATA.md §3.2](TEST_DATA.md#32-cust-b-tier-verified) step 9).

| # | Step | Expected result |
| --- | --- | --- |
| 1 | Open **Dashboard** | The five figure cards and the two task cards; Today's completed movements is headed with today's Bangkok date; Transfers not completed today lists rejected, expired, cancelled and risk blocks separately (no "failed" total); Reconciliation shows the last run or "No reconciliation run has finished since the service started" |
| 2 | As CUST-B, deposit `100.00`; as ADMIN, click **Refresh** | Deposits count up by 1 and amount up by 100.00; "Updated" shows the new time |
| 3 | Open the Dashboard twice more, then the **Audit log** with Action "Audit log read (AUDIT_LOG_READ)" | No row was created by the Dashboard visits (only by the Audit log reads themselves); no customer name, email or wallet number appears on the Dashboard |

**Final expected result:** the Dashboard shows the server's counts and totals and creates no audit rows (MVP-ADR-30).

| Actual result | Status | Notes / Bug ID |
| --- | --- | --- |
|  | Not Tested |  |

### TC-STF-003 · The ADMIN Dashboard figures match the run so far (PR 18; PI-10)

| Module | Priority | Test type | Execution | Required role |
| --- | --- | --- | --- | --- |
| Staff dashboard | P1 | Data consistency · Business rule | Browser, DB | ADMIN |

**Preconditions:** right after TC-STF-002, on the same Bangkok day as phases 4–6 and before phase 7 (CUST-C is still frozen by TC-REV-007). A fresh database volume ([MANUAL_TEST_PLAN.md §4.5](MANUAL_TEST_PLAN.md#45-data-preparation)); with older data every figure is larger.
**Test data:** the money plan in [TEST_DATA.md §3](TEST_DATA.md#3-money-plan-for-the-reusable-scenario), including CUST-B's 100.00 deposit from TC-STF-002.

| # | Step | Expected result |
| --- | --- | --- |
| 1 | Open **Dashboard** and read **Today's completed movements** | Deposits 6, 250,600.00 THB (CUST-A 100,000.00 + 100.00 + 99,900.00; CUST-C 500.00; CUST-B 50,000.00 + 100.00). Withdrawals 2, 50,000.00 THB. Transfers 7, 100,002.00 THB (T1, T2, T3, the 50,000.00 and 9,997.99 transfers, H-B1, H-B2). Refused movements are not counted |
| 2 | Read **Transfers not completed today** | Rejected by staff 2 (H-B4, declined; H-B3, approved while CUST-C was frozen and so rejected: see PI-10); Expired without a decision 0; Cancelled by the sender 1 (T4); Refused by a risk block 1 (T5) |
| 3 | Read **Waiting now** | KYC applications to review 1 (CUST-D); Held transfers to review 0; Open investigations 0; Emails that could not be sent 0 |
| 4 | Read **Customers** | Active wallets 2 (A and B); Frozen wallets 1 (C); Frozen accounts 0; Suspended accounts 0 |
| 5 | DB: `SELECT status, count(*) FROM auth.users WHERE role = 'CUSTOMER' GROUP BY status;` | `ACTIVE` equals the big "active customer accounts" figure and `PENDING_VERIFICATION` equals "Waiting for email verification". From the run: 4 active (A–D) and 3 waiting (CUST-E, `boundary.qa@example.test` from TC-AUTH-006, `api.new.qa@example.test` from TC-AUTH-012), unless 24 hours have passed since they registered |
| 6 | DB: `SELECT status, count(*) FROM wallet.wallets GROUP BY status;` | `ACTIVE` 2 and `FROZEN` 1, the same as step 4 |
| 7 | DB: `SELECT t.transaction_type, count(DISTINCT t.id), sum(e.amount) FROM ledger.financial_transactions t JOIN ledger.ledger_entries e ON e.transaction_id = t.id AND e.entry_type = 'DEBIT' WHERE t.created_at >= (date_trunc('day', now() AT TIME ZONE 'Asia/Bangkok') AT TIME ZONE 'Asia/Bangkok') GROUP BY 1;` | The same counts and amounts as step 1 |

**Final expected result:** every figure equals the run's movements and the database; nothing is estimated.

| Actual result | Status | Notes / Bug ID |
| --- | --- | --- |
|  | Not Tested | PI-10 |

### TC-STF-004 · API: only ADMIN reads the dashboard figures (PR 18)

| Module | Priority | Test type | Execution | Required role |
| --- | --- | --- | --- | --- |
| Staff dashboard · Access | P0 | Negative · Security | API | ADMIN, COMPLIANCE_OFFICER, CUSTOMER |

**Preconditions:** fresh `TOKEN_ADMIN`, `TOKEN_CO` and `TOKEN_A` ([TEST_DATA.md §5](TEST_DATA.md#5-api-test-helpers)).
**Test data:** none.

| # | Step | Expected result |
| --- | --- | --- |
| 1 | `curl -s -i $API/admin/dashboard -H "Authorization: Bearer $TOKEN_ADMIN"` | `200`; the top-level fields `asOf`, `businessDay` (today in Bangkok, `YYYY-MM-DD`), `currency` `"THB"`, `customers`, `wallets`, `today`, `attention` and `reconciliation` (`null` until the first run has finished). No email, name or wallet number anywhere in the body |
| 2 | `curl -s -i $API/admin/dashboard -H "Authorization: Bearer $TOKEN_CO"` | `403`, `"errorCode":"FORBIDDEN"` |
| 3 | `curl -s -i $API/admin/dashboard -H "Authorization: Bearer $TOKEN_A"` | `403 FORBIDDEN` |
| 4 | `curl -s -i $API/admin/dashboard` | `401` with the same body as every other path (TC-RBAC-005) |
| 5 | Wait 1 minute; as ADMIN, open the **Audit log** with Action "Access denied (ACCESS_DENIED)" | Rows for steps 2 and 3 (at most one per user per minute). No row for step 1: reading the figures is not audited (MVP-ADR-30) |

**Final expected result:** the figures are served to ADMIN only; a compliance officer and a customer get the standard `403`.

| Actual result | Status | Notes / Bug ID |
| --- | --- | --- |
|  | Not Tested |  |

### TC-REV-009 · A held transfer expires after 24 hours; staff are reminded after 12 hours

| Module | Priority | Test type | Execution | Required role |
| --- | --- | --- | --- | --- |
| Transfer review | P2 | Time-dependent · State transition | Browser | CUSTOMER, COMPLIANCE_OFFICER |

**Preconditions:** run in phase 10 and leave the stack running for 24 hours. CUST-B's wallet is younger than 7 days, and CUST-C is still a "new recipient" for CUST-B (no completed transfer from B to C).
**Test data:** prepare **H-X1** and **H-X2** as in TC-REV-005: within 10 minutes, CUST-B sends `1.00` to A, `1.00` to A, then `40000.01` to C twice.

| # | Step | Expected result |
| --- | --- | --- |
| 1 | Check that H-X1 and H-X2 are "Held for review"; note the deadlines | Both held (with a 7-day wallet age the score is 10 + 15 + 30 + 15 = 70, still a hold) |
| 2 | After 12 hours, open Mailpit | COMPLIANCE: "A transfer waiting for review will expire" for each |
| 3 | Leave H-X1 undecided. After its deadline plus 2 minutes, as CUST-B, open H-X1 | Status "Expired"; the held amount is back in the available balance |
| 4 | In Mailpit | CUST-B: "Your transfer has expired" |
| 5 | COMPLIANCE: Transfer reviews | H-X1 is no longer listed |

**Final expected result:** an undecided transfer expires automatically and releases the hold.

| Actual result | Status | Notes / Bug ID |
| --- | --- | --- |
|  | Not Tested |  |

### TC-REV-010 · A decision or a cancel after the deadline expires the transfer instead

| Module | Priority | Test type | Execution | Required role |
| --- | --- | --- | --- | --- |
| Transfer review | P2 | Time-dependent · Error and recovery | Browser | COMPLIANCE_OFFICER |

**Preconditions:** H-X2 from TC-REV-009; open its review page a few minutes **before** its deadline and do not reload.
**Test data:** none.

| # | Step | Expected result |
| --- | --- | --- |
| 1 | Wait until just after the deadline; the row in the list now shows "Overdue" | "Overdue" chip |
| 2 | Click **Approve** → **Yes, approve and send the money** | A `409` notice and a reload; the status is Expired |
| 3 | CUST-C's balance | Unchanged; CUST-B's hold released |

**Final expected result:** money never moves after the review deadline.

| Actual result | Status | Notes / Bug ID |
| --- | --- | --- |
|  | Not Tested |  |

## Phase 7: Admin customer search, freeze and unfreeze

TC-FRZ-001 and TC-FRZ-005 run **inside TC-REV-007**. The other cases in this phase run afterwards.

### TC-ADM-001 · Find a customer by email

| Module | Priority | Test type | Execution | Required role |
| --- | --- | --- | --- | --- |
| Admin customer search | P0 | Happy path · Data protection | Browser | ADMIN |

**Preconditions:** ADMIN signed in; CUST-C approved.
**Test data:** `  chai.qa@example.test  ` (with spaces), then `CHAI.QA@EXAMPLE.TEST`.

| # | Step | Expected result |
| --- | --- | --- |
| 1 | Open **Wallet management** | h1 "Wallet management"; the intro "Find a customer by exact email or wallet number, check the wallet, then freeze or unfreeze it. Every search and every change is audited with your staff ID. A search never records what you typed; a change records your reason."; the form "Find a customer" with "Search by" (Email selected, Wallet number), the field "Customer email" (hint "The customer's full email. Surrounding spaces are ignored.") and **Search** |
| 2 | Search the email with the spaces | "Searching…", then the **Customer** card; the focus is on its heading, the masked legal name (for example "Chai E.") |
| 3 | Read the card | Email masked; Account status "Active"; KYC status "Approved"; **Wallet**: masked wallet number, status "Active", Tier "Basic", Created; the form "Change wallet status" with Reason and **Freeze wallet** |
| 4 | Look for data that must not appear | No balance, phone, date of birth, full name, full wallet number or customer id |
| 5 | Search `CHAI.QA@EXAMPLE.TEST` | The same customer (the match ignores case) |
| 6 | Compare with README step 7 ("open Wallet freeze, and freeze a wallet by customer id") | The README describes an older screen (PI-02) |

**Final expected result:** an ADMIN finds a customer by exact email and sees only a masked summary.

| Actual result | Status | Notes / Bug ID |
| --- | --- | --- |
|  | Not Tested | PI-02 |

### TC-ADM-002 · Find a customer by wallet number

| Module | Priority | Test type | Execution | Required role |
| --- | --- | --- | --- | --- |
| Admin customer search | P1 | Happy path | Browser | ADMIN |

**Preconditions:** TC-ADM-001.
**Test data:** CUST-A's wallet number.

| # | Step | Expected result |
| --- | --- | --- |
| 1 | Select "Wallet number" | The email field and the shown customer are cleared; the field is now "Customer wallet number" (hint "Exactly 11 digits, without spaces or dashes.") |
| 2 | Search CUST-A's number | CUST-A's card: KYC status "Approved", Tier "Basic" |

**Final expected result:** an exact wallet number finds its owner.

| Actual result | Status | Notes / Bug ID |
| --- | --- | --- |
|  | Not Tested |  |

### TC-ADM-003 · Unknown, unverified, staff and wrong-check-digit searches look the same

| Module | Priority | Test type | Execution | Required role |
| --- | --- | --- | --- | --- |
| Admin customer search | P0 | Negative · Security (no existence disclosure) | Browser | ADMIN |

**Preconditions:** CUST-E unverified (or already removed after 24 hours: both are fine).
**Test data:** `nobody.qa@example.test`, `eve.qa@example.test`, `qa.compliance@example.test`, CUST-C's number with the last digit changed. Mind the limit of 10 searches a minute.

| # | Step | Expected result |
| --- | --- | --- |
| 1 | Search each email | "No customer found." each time |
| 2 | Search the changed wallet number | "No customer found." |

**Final expected result:** the search never reveals unverified accounts, staff accounts or why a number is not found.

| Actual result | Status | Notes / Bug ID |
| --- | --- | --- |
|  | Not Tested |  |

### TC-ADM-004 · A customer without a wallet (CUST-D)

| Module | Priority | Test type | Execution | Required role |
| --- | --- | --- | --- | --- |
| Admin customer search | P1 | Business rule | Browser | ADMIN |

**Preconditions:** CUST-D Pending review, no wallet.
**Test data:** `dao.qa@example.test`.

| # | Step | Expected result |
| --- | --- | --- |
| 1 | Search CUST-D | The card heading "Name not on file"; KYC status "Pending review"; under Wallet: "No wallet" |
| 2 | Look for an action | No Freeze or Unfreeze button and no Reason field |

**Final expected result:** no wallet action is offered without a wallet.

| Actual result | Status | Notes / Bug ID |
| --- | --- | --- |
|  | Not Tested |  |

### TC-ADM-005 · Search validation (PI-03)

| Module | Priority | Test type | Execution | Required role |
| --- | --- | --- | --- | --- |
| Admin customer search | P2 | Negative · Validation | Browser | ADMIN |

**Preconditions:** ADMIN on Wallet management; fewer than 5 searches in the last minute.
**Test data:** empty; `alice.qa.example.test`; 255 characters; `1234567890`; `a@b..c`.

| # | Step | Expected result |
| --- | --- | --- |
| 1 | Email mode, **Search** with the field empty | "Enter the customer email." |
| 2 | `alice.qa.example.test` | "Enter a valid email, such as name@example.com." |
| 3 | A 255-character value | "Email must have at most 254 characters." |
| 4 | `a@b..c` | Record whether the client refuses it or the server returns a `400` on the field (PI-03: the client and server rules differ) |
| 5 | Wallet number mode, `1234567890` | "Wallet number must be exactly 11 digits." |
| 6 | Wallet number mode, empty | "Enter the wallet number." |

**Final expected result:** invalid input is refused on the field; note any value where the client and server disagree.

| Actual result | Status | Notes / Bug ID |
| --- | --- | --- |
|  | Not Tested | PI-03 |

### TC-ADM-006 · The search limit (10 per minute) with its countdown

| Module | Priority | Test type | Execution | Required role |
| --- | --- | --- | --- | --- |
| Admin customer search | P2 | Business rule · Error and recovery | Browser | ADMIN |

**Preconditions:** ADMIN; no search in the last minute.
**Test data:** `nobody.qa@example.test`.

| # | Step | Expected result |
| --- | --- | --- |
| 1 | Search 11 times within one minute | Searches 1–10: "No customer found." Search 11: the warning "Too many searches. Try again in N seconds.", counting down; **Search** is disabled |
| 2 | Wait for the countdown | "You can search again now."; **Search** is enabled |

**Final expected result:** customer searches are rate-limited per ADMIN.

| Actual result | Status | Notes / Bug ID |
| --- | --- | --- |
|  | Not Tested |  |

### TC-ADM-007 · Refresh the customer card; a new search clears the old one

| Module | Priority | Test type | Execution | Required role |
| --- | --- | --- | --- | --- |
| Admin customer search | P2 | UI/UX | Browser | ADMIN |

**Preconditions:** CUST-C's card shown, with a reason typed (do not submit).
**Test data:** reason `Draft reason`.

| # | Step | Expected result |
| --- | --- | --- |
| 1 | Click **Refresh** on the Customer card | The summary is read again |
| 2 | Search CUST-A | CUST-C's card, the typed reason and any result notice are cleared; CUST-A's card is shown |
| 3 | Reload the page | Nothing of the search is kept (the term is not in the URL) |

**Final expected result:** one customer at a time, with nothing kept in the URL.

| Actual result | Status | Notes / Bug ID |
| --- | --- | --- |
|  | Not Tested |  |

### TC-FRZ-001 · ADMIN freezes CUST-C's wallet

| Module | Priority | Test type | Execution | Required role |
| --- | --- | --- | --- | --- |
| Freeze | P0 | Happy path · State transition · Cross-role | Browser | ADMIN |

**Preconditions:** CUST-C active (run as step 1 of TC-REV-007).
**Test data:** reason `QA test: freeze requested during the manual test run.`

| # | Step | Expected result |
| --- | --- | --- |
| 1 | Find CUST-C, type the reason (counter "N / 500"), click **Freeze wallet** | The dialog "Freeze this wallet?" with the warning (starts "Freezing stops all money movement: …", and says the email does not include the reason), the note "If the wallet is already frozen, nothing changes and no email is sent.", the masked wallet number and "Your reason (staff only)" quoted; **Cancel** and **Yes, freeze the wallet** |
| 2 | **Yes, freeze the wallet** | "Freezing…"; the dialog closes; the card is read again; the focused notice "Freeze completed. The wallet is frozen (status FROZEN). If it was already frozen, nothing changed and no email was sent."; wallet status "Frozen"; the button is now **Unfreeze wallet**; the reason field is empty |
| 3 | In Mailpit | CUST-C: "Your wallet has been frozen"; the body does **not** contain the reason |

**Final expected result:** the wallet is FROZEN, the customer is emailed, and the reason stays with staff.

| Actual result | Status | Notes / Bug ID |
| --- | --- | --- |
|  | Not Tested |  |

### TC-FRZ-002 · A frozen customer sees why and cannot move money (CUST-C)

| Module | Priority | Test type | Execution | Required role |
| --- | --- | --- | --- | --- |
| Freeze | P0 | Business rule · Negative | Browser, API | CUSTOMER |

**Preconditions:** CUST-C frozen (during TC-REV-007, before the unfreeze, or freeze again for this case).
**Test data:** `TOKEN_C`.

| # | Step | Expected result |
| --- | --- | --- |
| 1 | As CUST-C, open **My Wallet** | Status "Frozen"; "Your wallet is frozen: it cannot move money, so deposits, withdrawals and transfers are not possible. Only our staff can unfreeze it; contact support."; no **Freeze wallet** button |
| 2 | Open **Deposit**, **Withdrawal** and **Transfer** | Each shows the amber explanation instead of the form |
| 3 | `curl -s -i -X POST $API/wallet/deposits -H "Authorization: Bearer $TOKEN_C" -H "Idempotency-Key: $(cat /proc/sys/kernel/random/uuid)" -H 'Content-Type: application/json' -d '{"amount":100.00,"currency":"THB"}'` | `409`, `"errorCode":"WALLET_FROZEN"` |
| 4 | The same for `POST $API/wallet/withdrawals` | `409 WALLET_FROZEN` |
| 5 | Balance via `GET $API/wallet` | Unchanged; `"status":"FROZEN"` |

**Final expected result:** a frozen wallet cannot move money through the UI or the API.

| Actual result | Status | Notes / Bug ID |
| --- | --- | --- |
|  | Not Tested |  |

### TC-FRZ-003 · A frozen wallet cannot receive money

| Module | Priority | Test type | Execution | Required role |
| --- | --- | --- | --- | --- |
| Freeze · Transfer | P0 | Business rule · Security (no existence disclosure) | Browser | CUSTOMER |

**Preconditions:** CUST-C frozen.
**Test data:** CUST-C's wallet number.

| # | Step | Expected result |
| --- | --- | --- |
| 1 | As CUST-A, look up CUST-C's number on **Transfer** | "No wallet can receive money at this number. Check the number and try again." (the same text as an unknown number) |

**Final expected result:** frozen recipients are refused without saying why.

| Actual result | Status | Notes / Bug ID |
| --- | --- | --- |
|  | Not Tested |  |

### TC-FRZ-004 · API: a repeat freeze answers 200 and changes nothing

| Module | Priority | Test type | Execution | Required role |
| --- | --- | --- | --- | --- |
| Freeze | P1 | Duplicate submission · Idempotent action | API | ADMIN |

**Preconditions:** CUST-C frozen. CUST-C's customer id: read it as COMPLIANCE on CUST-C's KYC review (Identifiers → Customer ID).
**Test data:** `TOKEN_ADMIN`.

| # | Step | Expected result |
| --- | --- | --- |
| 1 | `curl -s -i -X POST $API/admin/customers/<C id>/freeze -H "Authorization: Bearer $TOKEN_ADMIN" -H 'Content-Type: application/json' -d '{"reason":"QA repeat freeze"}'` | `200`, body `{"status":"FROZEN"}` |
| 2 | In Mailpit | No second "Your wallet has been frozen" email |

**Final expected result:** repeating a freeze is harmless.

| Actual result | Status | Notes / Bug ID |
| --- | --- | --- |
|  | Not Tested |  |

### TC-FRZ-005 · ADMIN unfreezes CUST-C's wallet

| Module | Priority | Test type | Execution | Required role |
| --- | --- | --- | --- | --- |
| Unfreeze | P0 | Happy path · State transition | Browser | ADMIN, CUSTOMER |

**Preconditions:** CUST-C frozen (run as the last step of TC-REV-007).
**Test data:** reason `QA test: checks completed, wallet released.`

| # | Step | Expected result |
| --- | --- | --- |
| 1 | Find CUST-C, type the reason, click **Unfreeze wallet** | "Unfreeze this wallet?" with the repeat note for an already active wallet; **Cancel** and **Yes, unfreeze the wallet** |
| 2 | **Yes, unfreeze the wallet** | "Unfreezing…", then the focused success notice (unfreeze, status ACTIVE); wallet status "Active"; the button is **Freeze wallet** again |
| 3 | In Mailpit | CUST-C: "Your wallet has been unfrozen", without the reason |
| 4 | As CUST-C, deposit `100.00` | "Deposit completed" |

**Final expected result:** the wallet is ACTIVE again and can move money.

| Actual result | Status | Notes / Bug ID |
| --- | --- | --- |
|  | Not Tested |  |

### TC-FRZ-006 · Wallet status reason validation; Enter only opens the confirmation

| Module | Priority | Test type | Execution | Required role |
| --- | --- | --- | --- | --- |
| Freeze | P2 | Negative · Validation · Keyboard | Browser | ADMIN |

**Preconditions:** CUST-A's card shown (Active).
**Test data:** empty, `---`, 501 × `r`, a value with a tab character.

| # | Step | Expected result |
| --- | --- | --- |
| 1 | **Freeze wallet** with the reason empty | "Enter a reason." |
| 2 | `---` | "Reason must contain a letter or a digit." |
| 3 | 501 × `r` | "Reason must have at most 500 characters." |
| 4 | A reason with a tab character | "Reason must not contain control characters or invisible formatting characters." |
| 5 | Type a valid reason and press Enter in the field | Enter adds no line break; it acts as the **Freeze wallet** button and opens "Freeze this wallet?". Nothing is sent. Click **Cancel** |
| 6 | Clear the field | CUST-A stays Active |

**Final expected result:** a freeze needs a valid reason and the explicit "Yes, freeze the wallet" click.

| Actual result | Status | Notes / Bug ID |
| --- | --- | --- |
|  | Not Tested |  |

### TC-FRZ-007 · The customer freezes their own wallet; only staff can unfreeze it (PI-07)

| Module | Priority | Test type | Execution | Required role |
| --- | --- | --- | --- | --- |
| Freeze | P1 | Happy path · Cross-role · State transition | Browser | CUSTOMER, ADMIN |

**Preconditions:** CUST-C active; all of CUST-C's earlier cases done.
**Test data:** unfreeze reason `QA test: customer asked to release the wallet.`

| # | Step | Expected result |
| --- | --- | --- |
| 1 | As CUST-C, on **My Wallet**, click **Freeze wallet** | "Freeze your wallet?" with "A frozen wallet cannot move money: no deposits, withdrawals or transfers. You cannot unfreeze it yourself; only our staff can, so you will need to contact support."; **Yes, freeze my wallet** and **Cancel** |
| 2 | Press Escape | The panel closes; still Active |
| 3 | **Freeze wallet** → **Yes, freeze my wallet** | "Freezing…", then "Your wallet is now frozen." (focused); Status "Frozen"; no unfreeze button |
| 4 | In Mailpit | **No** "Your wallet has been frozen" email for this freeze (the email is sent only when staff act) |
| 5 | As ADMIN, find CUST-C and unfreeze with the reason | Active again; CUST-C gets "Your wallet has been unfrozen" |

**Final expected result:** a customer can freeze, but not unfreeze, their own wallet.

| Actual result | Status | Notes / Bug ID |
| --- | --- | --- |
|  | Not Tested | PI-07 |

### TC-FRZ-008 · Cancel and Escape on the staff confirmation dialog

| Module | Priority | Test type | Execution | Required role |
| --- | --- | --- | --- | --- |
| Freeze | P2 | UI/UX · Keyboard | Browser | ADMIN |

**Preconditions:** CUST-A's card shown (Active).
**Test data:** reason `QA dialog test`.

| # | Step | Expected result |
| --- | --- | --- |
| 1 | Type the reason, **Freeze wallet** | "Freeze this wallet?" |
| 2 | Press Escape | The dialog closes; the focus returns to **Freeze wallet**; the reason is kept |
| 3 | Open again, click **Cancel** | The same |
| 4 | Navigate to **Audit log** | "Leave this page?" (a reason is typed). Choose **Leave** |
| 5 | Check CUST-A | Still Active; no email |

**Final expected result:** nothing changes without the explicit "Yes" button.

| Actual result | Status | Notes / Bug ID |
| --- | --- | --- |
|  | Not Tested |  |

## Phase 8: Transaction history and audit logs

### TC-TXN-001 · The Activity list (CUST-A)

| Module | Priority | Test type | Execution | Required role |
| --- | --- | --- | --- | --- |
| Transaction history | P1 | Happy path · Data consistency | Browser | CUSTOMER |

**Preconditions:** phases 4–6 done.
**Test data:** none.

| # | Step | Expected result |
| --- | --- | --- |
| 1 | Open **Transactions** | h1 "Transactions" with the tabs Activity and Transfers (Activity current) and **Make a transfer**; the heading "Transactions, page 1" with **Refresh** |
| 2 | Read the columns | Posted, Type, In or out, Amount (signed, right-aligned), Reference, Ledger, Details |
| 3 | Check the items, newest first | Deposits +100,000.00, +100.00, +99,900.00; Withdrawals −30,000.00, −20,000.00; Transfer sent −1.00 (T1), −1.00 (T2), −40,000.01 (T3), −50,000.00, −9,997.99; Transfer received +1.00 twice (H-B1, H-B2) |
| 4 | Look for T4, T5 and the refused attempts | Not listed: no money moved for them |
| 5 | Filters (PR 17): Type **Money out**, **Apply** | Only withdrawals and transfers sent; the URL has `?type=out`; F5 keeps the filter |
| 6 | Type **Deposits**, From and To today, **Apply** | Only today's deposits (Bangkok days) |
| 7 | From tomorrow, To today, **Apply** | "From must be on or before To." at From; the list does not change |
| 8 | **Clear filters** | The full list again; the URL has no filter |

**Final expected result:** the history lists exactly the posted movements, each with the right sign, and the filters keep exactly the chosen types and days.

| Actual result | Status | Notes / Bug ID |
| --- | --- | --- |
|  | Not Tested |  |

### TC-TXN-002 · The movement detail of a deposit and a withdrawal (PR 15; PI-06)

| Module | Priority | Test type | Execution | Required role |
| --- | --- | --- | --- | --- |
| Transaction history | P1 | Happy path · Data protection | Browser | CUSTOMER |

**Preconditions:** TC-TXN-001.
**Test data:** the 100,000.00 deposit (note `Salary test March`), the 100.00 deposit (no note), the 30,000.00 withdrawal.

| # | Step | Expected result |
| --- | --- | --- |
| 1 | Click **Details** on the 100,000.00 deposit (accessible name "Details of {reference}") | A dialog titled "Deposit", focus on **Close**: +100,000.00 THB, In, From "Simulated bank (demo)", Posted, Reference with **Copy**, Ledger |
| 2 | Wait for "Record details" | A loading placeholder, then Wallet (mono), Status "Completed", Note "Salary test March" |
| 3 | Press Escape | The dialog closes; the focus returns to the Details button |
| 4 | Open the 100.00 deposit | Note "No note" |
| 5 | Open the 30,000.00 withdrawal | Record details: Wallet and Status; no Note row; To "Simulated bank (demo)" |
| 6 | Click **Copy** next to a reference | An inline confirmation inside the dialog |

**Final expected result:** each deposit and withdrawal opens its own record. The deposit note is shown to its owner (PI-06: the owner's confirmation of this behaviour is pending).

| Actual result | Status | Notes / Bug ID |
| --- | --- | --- |
|  | Not Tested | PI-06 |

### TC-TXN-003 · A transfer item links to the transfer

| Module | Priority | Test type | Execution | Required role |
| --- | --- | --- | --- | --- |
| Transaction history | P2 | Navigation | Browser | CUSTOMER |

**Preconditions:** TC-TXN-001.
**Test data:** T1.

| # | Step | Expected result |
| --- | --- | --- |
| 1 | **Details** on T1 | The dialog says that the other party, the description and the status are on the transfer's own page, with **View transfer** |
| 2 | Click **View transfer** | `/transfers/{id}`: "Transfer receipt" for T1 |

**Final expected result:** a transfer in the history opens its receipt.

| Actual result | Status | Notes / Bug ID |
| --- | --- | --- |
|  | Not Tested |  |

### TC-TXN-004 · The Transfers tab shows every status

| Module | Priority | Test type | Execution | Required role |
| --- | --- | --- | --- | --- |
| Transfer | P1 | Happy path · State transition | Browser | CUSTOMER |

**Preconditions:** phases 5–6 done.
**Test data:** none.

| # | Step | Expected result |
| --- | --- | --- |
| 1 | As CUST-A, open the **Transfers** tab | The heading "Your transfers, page 1"; columns Created, Direction, Other party (masked), Amount, Status, Ledger, Details |
| 2 | Read the statuses | T1, T2, T3, the 50,000.00 and the 9,997.99 transfers: "Completed"; T4 "Cancelled"; T5 "Refused"; H-B1 and H-B2: Received, Completed |
| 3 | Check the amounts | Completed sent transfers are negative, received ones positive |
| 4 | As CUST-B, open the Transfers tab | H-B3 "Rejected" with the category "Not completed because a wallet could not take part in the transfer." (or its short form); H-B4 "Rejected", "Declined after review."; T3 Received |

**Final expected result:** the sender sees every outcome; each status has its own label.

| Actual result | Status | Notes / Bug ID |
| --- | --- | --- |
|  | Not Tested |  |

### TC-TXN-005 · The receipt and its print view

| Module | Priority | Test type | Execution | Required role |
| --- | --- | --- | --- | --- |
| Transfer | P2 | UI/UX | Browser | CUSTOMER |

**Preconditions:** TC-TXN-004.
**Test data:** T1 and T4.

| # | Step | Expected result |
| --- | --- | --- |
| 1 | Open T1 | h1 "Transfer receipt"; the status chip with a check mark; the amount −1.00 THB; Direction, From "You", To (masked), Reference with **Copy**, Created, Ledger; **Print receipt** and **Refresh** |
| 2 | Click **Print receipt** | The print preview shows the receipt only, without the navigation, the buttons and the back link |
| 3 | Open T4 | h1 "Transfer details"; status "Cancelled"; the amount is **not** signed (no money moved); no **Print receipt**; no description |
| 4 | Open `/transfers/00000000-0000-0000-0000-000000000000` | "We could not find this transfer." |

**Final expected result:** only completed transfers have a printable receipt.

| Actual result | Status | Notes / Bug ID |
| --- | --- | --- |
|  | Not Tested |  |

### TC-TXN-006 · The recipient sees only completed transfers (CUST-C)

| Module | Priority | Test type | Execution | Required role |
| --- | --- | --- | --- | --- |
| Transfer · Access | P0 | Business rule · Cross-role | Browser | CUSTOMER |

**Preconditions:** phases 5–6 done.
**Test data:** none.

| # | Step | Expected result |
| --- | --- | --- |
| 1 | As CUST-C, open the **Transfers** tab | Received: T1, T2, 50,000.00 and 9,997.99 from CUST-A, all Completed |
| 2 | Look for H-B3 and H-B4 (from CUST-B, rejected) | Not listed |
| 3 | Open a received transfer | No description is shown (it is the sender's own note) |

**Final expected result:** a recipient never sees held, rejected, cancelled or refused transfers, nor the sender's description.

| Actual result | Status | Notes / Bug ID |
| --- | --- | --- |
|  | Not Tested |  |

### TC-TXN-007 · Paging through a long list

| Module | Priority | Test type | Execution | Required role |
| --- | --- | --- | --- | --- |
| Transaction history | P2 | UI/UX | Browser | CUSTOMER |

**Preconditions:** a list with more items than one page holds. If no account has enough items, mark the case Blocked, or create small deposits of 100.00 on a later day.
**Test data:** none.

| # | Step | Expected result |
| --- | --- | --- |
| 1 | Go to the next page with the pager | The heading changes to "…, page 2" and takes the focus; the items continue without a repeat or a gap |
| 2 | Go back to page 1 | The first page again |

**Final expected result:** paging is stable and announced.

| Actual result | Status | Notes / Bug ID |
| --- | --- | --- |
|  | Not Tested |  |

### TC-TXN-008 · Activity filters: no match, a hand-edited address, and the first page (PR 17)

| Module | Priority | Test type | Execution | Required role |
| --- | --- | --- | --- | --- |
| Transaction history | P2 | Negative · UI/UX | Browser | CUSTOMER |

**Preconditions:** TC-TXN-001.
**Test data:** CUST-A; a day before CUST-A registered, for example `2026-01-01`.

| # | Step | Expected result |
| --- | --- | --- |
| 1 | On Activity, read the filter area | The hint "All filters are optional. Days are Bangkok calendar days, From and To included."; Type offers All types, Money in, Money out, Deposits, Withdrawals, Transfers received, Transfers sent; **Clear filters** is not shown while no filter is set |
| 2 | Type **Money in**, **Apply** | Only deposits and transfers received; the URL has `?type=in` |
| 3 | From and To both `2026-01-01`, **Apply** | "No transactions match these filters." with a **Clear filters** button |
| 4 | Click that **Clear filters** | The full list again; the URL has no filter |
| 5 | Open `/transactions?type=bogus&from=2026-13-01` | The full, unfiltered list without an error: an unknown or malformed value in the address is ignored |
| 6 | Open `/transactions?from=2026-12-31&to=2026-01-01` | The full list: a From after To in the address is ignored |
| 7 | If the list has a page 2 (TC-TXN-007), go to page 2, then apply Type **Deposits** | The heading reads "Transactions, page 1": a new filter starts on the first page |

**Final expected result:** a filter with no match says so and offers a way back; an address the server would refuse never leaves the page on an error.

| Actual result | Status | Notes / Bug ID |
| --- | --- | --- |
|  | Not Tested |  |

### TC-TXN-009 · API: history filters and monthly totals (PR 17)

| Module | Priority | Test type | Execution | Required role |
| --- | --- | --- | --- | --- |
| Transaction history | P1 | Business rule · Negative · Data consistency | API | CUSTOMER |

**Preconditions:** phases 4–7 done; all on the same Bangkok month as the movements. Fresh `TOKEN_A`, `TOKEN_D` (CUST-D, no wallet; current password from [TEST_DATA.md §2.2](TEST_DATA.md#22-customer-accounts-created-during-the-tests)) and `TOKEN_ADMIN`.
**Test data:** `H=$API/transactions`.

| # | Step | Expected result |
| --- | --- | --- |
| 1 | `curl -s "$H?type=DEPOSIT&type=WITHDRAWAL" -H "Authorization: Bearer $TOKEN_A"` | `200`; `page.totalElements` 5 (3 deposits, 2 withdrawals) |
| 2 | `curl -s "$H?type=TRANSFER_IN" -H "Authorization: Bearer $TOKEN_A"` | `page.totalElements` 2 (H-B1, H-B2) |
| 3 | `curl -s "$H?from=<day>&to=<day>" -H "Authorization: Bearer $TOKEN_A"`, with `<day>` the Bangkok day of phases 4–6 | Every item of TC-TXN-001 step 3 |
| 4 | `curl -s "$H?type=&from=&to=" -H "Authorization: Bearer $TOKEN_A"` | The same as no filter: empty values are no filter |
| 5 | `curl -s -i "$H?type=deposit"`, `"$H?type=REFUND"`, `"$H?from=2026-13-01"`, `"$H?to=27-12-2026"`, each with `TOKEN_A` | `400 VALIDATION_ERROR`; the `message` starts with `type:`, `from:` or `to:` and never repeats the value sent |
| 6 | `curl -s -i "$H?from=2026-12-28&to=2026-12-27" -H "Authorization: Bearer $TOKEN_A"` | `400`, `"message":"from: must not be after to"` |
| 7 | `curl -s "$H/monthly-totals" -H "Authorization: Bearer $TOKEN_A"` | `200`, `currency` `"THB"` and 6 `months`, oldest first, ending with the current Bangkok month (`YYYY-MM`), none missing. The current month: `moneyIn` `200002.00` (deposits 200,000.00 + H-B1 and H-B2), `moneyOut` `150000.00` (withdrawals 50,000.00 + transfers sent 100,000.00), the same as the Overview (TC-UX-010); every earlier month `0.00` |
| 8 | `curl -s "$H/monthly-totals?months=12"`, then `?months=1`, with `TOKEN_A` | 12 months, then only the current one |
| 9 | `?months=0`, `?months=13` and `?months=x` | `400`, `"message":"months: must be between 1 and 12"` (for `x`, a `months:` message) |
| 10 | `curl -s "$H/monthly-totals" -H "Authorization: Bearer $TOKEN_D"` | `200` with 6 months, all `0.00`: no wallet, no error |
| 11 | `curl -s -i "$H/monthly-totals" -H "Authorization: Bearer $TOKEN_ADMIN"` | `403 FORBIDDEN`: staff have no history |

**Final expected result:** the filters keep exactly the chosen types and Bangkok days; the monthly totals are exact sums, with every month present.

| Actual result | Status | Notes / Bug ID |
| --- | --- | --- |
|  | Not Tested |  |

### TC-AUD-001 · The ADMIN audit log opens on today

| Module | Priority | Test type | Execution | Required role |
| --- | --- | --- | --- | --- |
| Audit log | P1 | Happy path | Browser | ADMIN |

**Preconditions:** phases 1–7 done.
**Test data:** none.

| # | Step | Expected result |
| --- | --- | --- |
| 1 | Open **Audit log** | h1 "Audit log"; the intro "A read-only record of the actions in your area, newest first. Days are Bangkok calendar days. Reading the log is itself recorded."; the form "Audit log filters" with From and To (today), Action "All actions", Resource, Resource ID, Actor ID, Outcome "All outcomes" and **Apply** |
| 2 | Read the results | The heading "Entries, page 1" with **Refresh**; columns Time, Action, Outcome, Actor, Resource, Correlation ID; newest first |
| 3 | Look for today's ADMIN-category actions | Rows such as `LOGIN`, `WALLET_FREEZE` and `WALLET_UNFREEZE` (CUST-C), `CUSTOMER_SEARCH`, `CUSTOMER_WALLET_READ`, `REGISTER`, `OTP_ISSUE`, `OTP_VERIFY`, `PASSWORD_RESET`, `PASSWORD_CHANGE`, `LOGIN_LOCKOUT` |
| 4 | Look for compliance actions | None (no `KYC_APPLICATION_APPROVE`, `TRANSFER_REVIEW` or `DEPOSIT`) |

**Final expected result:** ADMIN sees its own category of actions only.

| Actual result | Status | Notes / Bug ID |
| --- | --- | --- |
|  | Not Tested |  |

### TC-AUD-002 · ADMIN: the action list and the filters

| Module | Priority | Test type | Execution | Required role |
| --- | --- | --- | --- | --- |
| Audit log | P1 | Happy path | Browser | ADMIN |

**Preconditions:** TC-AUD-001.
**Test data:** CUST-C's wallet freeze rows.

| # | Step | Expected result |
| --- | --- | --- |
| 1 | Open the Action select | "All actions" and 20 actions in groups (Wallet; Sign-in and sessions; Security; Account; …), each shown as "Label (CODE)", for example "Wallet frozen (WALLET_FREEZE)" |
| 2 | Choose "Wallet frozen (WALLET_FREEZE)", **Apply** | "Applying…", then only `WALLET_FREEZE` rows: the ADMIN freezes (actor Staff) and CUST-C's own freeze (actor Customer) |
| 3 | Copy the Resource ID of one row, set Action back to All, paste it into Resource ID, **Apply** | Only the rows for that wallet |
| 4 | Clear it, Resource `WALLET`, **Apply** | Only wallet rows |
| 5 | Click **Copy** on a Correlation ID | A toast confirms the copy |

**Final expected result:** the filters narrow the log as expected.

| Actual result | Status | Notes / Bug ID |
| --- | --- | --- |
|  | Not Tested |  |

### TC-AUD-003 · Refused access appears with the outcome Denied

| Module | Priority | Test type | Execution | Required role |
| --- | --- | --- | --- | --- |
| Audit log · Access control | P1 | Cross-role · Data consistency | Browser | ADMIN |

**Preconditions:** TC-RBAC-004 done (customer and staff API calls refused with `403`). At most one `ACCESS_DENIED` row is written per user per minute.
**Test data:** none.

| # | Step | Expected result |
| --- | --- | --- |
| 1 | Outcome "Denied", **Apply** | `ACCESS_DENIED` rows with the Outcome chip "Denied", resource `HTTP_REQUEST`, the actor id of the refused user |
| 2 | Copy the actor id of CUST-A's refusal into Actor ID, **Apply** | Only CUST-A's rows |

**Final expected result:** refused requests by signed-in users are audited.

| Actual result | Status | Notes / Bug ID |
| --- | --- | --- |
|  | Not Tested |  |

### TC-AUD-004 · COMPLIANCE sees only its own category, with links to its screens

| Module | Priority | Test type | Execution | Required role |
| --- | --- | --- | --- | --- |
| Audit log | P0 | Role-based visibility | Browser | COMPLIANCE_OFFICER |

**Preconditions:** phases 3–6 done.
**Test data:** none.

| # | Step | Expected result |
| --- | --- | --- |
| 1 | As COMPLIANCE, open **Audit log** | Today's rows: `KYC_APPLICATION_CREATE`/`UPDATE`/`SUBMIT`/`APPROVE`/`REJECT`, `CUSTOMER_PROFILE_UPDATE`, `WALLET_CREATE`, `DEPOSIT`, `WITHDRAWAL`, `WALLET_LOOKUP`, `TRANSFER`, `RISK_DECISION`, `TRANSFER_REVIEW`, `INVESTIGATION_CLOSE` |
| 2 | Look for ADMIN actions | None (no `LOGIN`, `WALLET_FREEZE`, `CUSTOMER_SEARCH`) |
| 3 | Open the Action select | 14 actions |
| 4 | On a `KYC_APPLICATION_APPROVE` row, click "Open the KYC application" | The KYC review page of that application |
| 5 | On an `INVESTIGATION_CLOSE` row, "Open the investigation"; on a `TRANSFER_REVIEW` row, "Open the transfer review" | The matching screens |

**Final expected result:** each staff role reads only its category; COMPLIANCE can jump to the records.

| Actual result | Status | Notes / Bug ID |
| --- | --- | --- |
|  | Not Tested |  |

### TC-AUD-005 · API: an action outside the caller's category is refused

| Module | Priority | Test type | Execution | Required role |
| --- | --- | --- | --- | --- |
| Audit log | P1 | Negative · Role-based visibility | API | COMPLIANCE_OFFICER |

**Preconditions:** `TOKEN_CO`.
**Test data:** today's Bangkok date `D`, e.g. `2026-12-27`.

| # | Step | Expected result |
| --- | --- | --- |
| 1 | `curl -s -i "$API/admin/audit-logs?from=${D}T00:00:00%2B07:00&action=LOGIN" -H "Authorization: Bearer $TOKEN_CO"` | `400 VALIDATION_ERROR` naming `action` |
| 2 | The same with `action=TRANSFER_REVIEW` | `200` with a page of entries |

**Final expected result:** the server, not only the select, enforces the category.

| Actual result | Status | Notes / Bug ID |
| --- | --- | --- |
|  | Not Tested |  |

### TC-AUD-006 · Audit-log filter validation

| Module | Priority | Test type | Execution | Required role |
| --- | --- | --- | --- | --- |
| Audit log | P2 | Negative · Validation · Boundary | Browser | ADMIN |

**Preconditions:** ADMIN on the Audit log.
**Test data:** dates; `wallet`; `not-a-uuid`.

| # | Step | Expected result |
| --- | --- | --- |
| 1 | Clear From, **Apply** | "Enter the From date." |
| 2 | From = today, To = yesterday | "The To date must be on or after the From date." |
| 3 | From = 31 days before To (32 days with both ends) | "The range can be at most 31 days." |
| 4 | From = 30 days before To (31 days) | Accepted |
| 5 | Resource `wallet` | "Use 1 to 60 capital letters A to Z and underscores, for example WALLET." |
| 6 | Resource ID `not-a-uuid`; Actor ID `not-a-uuid` | "Enter a resource ID as a UUID."; "Enter an actor ID as a UUID." |

**Final expected result:** the filter rules are checked before the read.

| Actual result | Status | Notes / Bug ID |
| --- | --- | --- |
|  | Not Tested |  |

### TC-AUD-007 · Reading the log is audited, once per click

| Module | Priority | Test type | Execution | Required role |
| --- | --- | --- | --- | --- |
| Audit log | P2 | Duplicate submission · Business rule | Browser | ADMIN |

**Preconditions:** ADMIN on the Audit log.
**Test data:** none.

| # | Step | Expected result |
| --- | --- | --- |
| 1 | Action "Audit log read (AUDIT_LOG_READ)", **Apply**; count the rows | N rows |
| 2 | Double-click **Refresh** quickly | While the read runs, Apply, Refresh and the pager are disabled |
| 3 | Click **Refresh** once more and count | N + 2 (one for step 2's read, one for this one), not N + 3 |
| 4 | Switch to another browser tab and back | No new read (the page does not refetch on focus) |

**Final expected result:** each read is audited, and a double click causes only one read.

| Actual result | Status | Notes / Bug ID |
| --- | --- | --- |
|  | Not Tested |  |

### TC-AUD-008 · A customer cannot open the audit log

| Module | Priority | Test type | Execution | Required role |
| --- | --- | --- | --- | --- |
| Audit log · Access control | P0 | Negative · Security | Browser, API | CUSTOMER |

**Preconditions:** CUST-A signed in.
**Test data:** `TOKEN_A`.

| # | Step | Expected result |
| --- | --- | --- |
| 1 | Open `/admin/audit-log` | "Not available" / "This page is not available for your account." |
| 2 | `curl -s -i "$API/admin/audit-logs?from=${D}T00:00:00%2B07:00" -H "Authorization: Bearer $TOKEN_A"` | `403`, `"errorCode":"FORBIDDEN"` |

**Final expected result:** the audit log is staff-only.

| Actual result | Status | Notes / Bug ID |
| --- | --- | --- |
|  | Not Tested |  |

## Phase 9: Access control, validation, idempotency and data consistency

### TC-RBAC-001 · A customer on the staff pages

| Module | Priority | Test type | Execution | Required role |
| --- | --- | --- | --- | --- |
| Role-based access | P0 | Negative · Security | Browser | CUSTOMER |

**Preconditions:** CUST-A signed in.
**Test data:** `/admin`, `/admin/kyc`, `/admin/transfer-reviews`, `/admin/investigations`, `/admin/customers`, `/admin/audit-log`, `/admin/nothing-here`.

| # | Step | Expected result |
| --- | --- | --- |
| 1 | Open each address | "Not available" / "This page is not available for your account." each time; no staff data appears, not even for a moment |
| 2 | Look at the navigation | The customer navigation only; no staff item |

**Final expected result:** customers never see staff screens.

| Actual result | Status | Notes / Bug ID |
| --- | --- | --- |
|  | Not Tested |  |

### TC-RBAC-002 · ADMIN on the compliance pages and COMPLIANCE on the admin page

| Module | Priority | Test type | Execution | Required role |
| --- | --- | --- | --- | --- |
| Role-based access | P0 | Negative · Security | Browser | ADMIN, COMPLIANCE_OFFICER |

**Preconditions:** both staff users available.
**Test data:** none.

| # | Step | Expected result |
| --- | --- | --- |
| 1 | As ADMIN, open `/admin/kyc`, `/admin/transfer-reviews`, `/admin/investigations` and a KYC review address copied earlier | "Not available" for each |
| 2 | As COMPLIANCE, open `/admin/customers` | "Not available" |
| 3 | As either, open `/admin/audit-log` | The Audit log (both roles may use it) |
| 4 | As either, open `/admin/nothing-here` | "Page not found" |

**Final expected result:** each staff role reaches only its own screens.

| Actual result | Status | Notes / Bug ID |
| --- | --- | --- |
|  | Not Tested |  |

### TC-RBAC-003 · Staff on the customer pages

| Module | Priority | Test type | Execution | Required role |
| --- | --- | --- | --- | --- |
| Role-based access | P1 | Negative | Browser | ADMIN |

**Preconditions:** ADMIN signed in.
**Test data:** `/wallet`, `/deposit`, `/transfer`, `/transactions`, `/profile`, `/kyc`, `/`.

| # | Step | Expected result |
| --- | --- | --- |
| 1 | Open each customer address | "Not available" for each |
| 2 | Open `/` | Sent to the Dashboard at `/admin` |
| 3 | Open `/settings/password` | The Change password page (any signed-in role) |

**Final expected result:** staff have no customer functions.

| Actual result | Status | Notes / Bug ID |
| --- | --- | --- |
|  | Not Tested |  |

### TC-RBAC-004 · API: each role is refused outside its permissions, and the refusal is audited

| Module | Priority | Test type | Execution | Required role |
| --- | --- | --- | --- | --- |
| Role-based access | P0 | Negative · Security | API | CUSTOMER, ADMIN, COMPLIANCE_OFFICER |

**Preconditions:** fresh `TOKEN_A`, `TOKEN_ADMIN`, `TOKEN_CO`; an application id `<kyc id>` (CUST-D's pending one) and CUST-C's customer id `<C id>`.
**Test data:** below.

| # | Step | Expected result |
| --- | --- | --- |
| 1 | As CUST-A: `curl -s -i "$API/admin/kyc/applications?status=PENDING_REVIEW" -H "Authorization: Bearer $TOKEN_A"` | `403`, `"errorCode":"FORBIDDEN"` |
| 2 | As CUST-A: `curl -s -i -X POST $API/admin/customers/<C id>/freeze -H "Authorization: Bearer $TOKEN_A" -H 'Content-Type: application/json' -d '{"reason":"x1"}'` | `403 FORBIDDEN`; CUST-C is not frozen |
| 3 | As ADMIN: `curl -s -i -X POST $API/admin/kyc/applications/<kyc id>/approve -H "Authorization: Bearer $TOKEN_ADMIN"` | `403 FORBIDDEN`; CUST-D is still Pending review |
| 4 | As COMPLIANCE: `curl -s -i -X POST $API/admin/customers/search -H "Authorization: Bearer $TOKEN_CO" -H 'Content-Type: application/json' -d '{"email":"chai.qa@example.test"}'` | `403 FORBIDDEN` |
| 5 | As COMPLIANCE: `curl -s -i -X POST $API/wallet/deposits -H "Authorization: Bearer $TOKEN_CO" -H "Idempotency-Key: $(cat /proc/sys/kernel/random/uuid)" -H 'Content-Type: application/json' -d '{"amount":100.00,"currency":"THB"}'` | `403 FORBIDDEN` |
| 6 | Wait 1 minute, then check TC-AUD-003 | `ACCESS_DENIED` rows (at most one per user per minute) |

**Final expected result:** the server refuses every call outside the caller's role, whatever the UI shows.

| Actual result | Status | Notes / Bug ID |
| --- | --- | --- |
|  | Not Tested |  |

### TC-RBAC-005 · API: without a token every path gets the identical 401

| Module | Priority | Test type | Execution | Required role |
| --- | --- | --- | --- | --- |
| Role-based access | P0 | Negative · Security (no existence disclosure) | API | Anonymous |

**Preconditions:** none.
**Test data:** `/wallet`, `/admin/kyc/applications`, `/transfers/00000000-0000-0000-0000-000000000000`, `/does-not-exist`.

| # | Step | Expected result |
| --- | --- | --- |
| 1 | `curl -s -i $API/wallet` | `401`, body `{"success":false,"errorCode":"UNAUTHORIZED","message":…,"correlationId":…,"timestamp":…}` |
| 2 | The other three paths | `401` with the same `errorCode` and `message` |
| 3 | `curl -s -i $API/wallet -H "Authorization: Bearer not-a-token"` | The same `401` |

**Final expected result:** a caller without a valid token learns nothing about which paths exist.

| Actual result | Status | Notes / Bug ID |
| --- | --- | --- |
|  | Not Tested |  |

### TC-RBAC-006 · API: another customer's transfer gets the same 404 as a missing one

| Module | Priority | Test type | Execution | Required role |
| --- | --- | --- | --- | --- |
| Role-based access · Ownership | P0 | Negative · Security | API | CUSTOMER |

**Preconditions:** H-B4's transfer id (B → C, rejected); `TOKEN_A`.
**Test data:** a random UUID.

| # | Step | Expected result |
| --- | --- | --- |
| 1 | `curl -s -i $API/transfers/<H-B4 id> -H "Authorization: Bearer $TOKEN_A"` | `404`, `"errorCode":"NOT_FOUND"` |
| 2 | `curl -s -i $API/transfers/<random uuid> -H "Authorization: Bearer $TOKEN_A"` | The same `404` and message |
| 3 | `curl -s -i $API/transfers/not-a-uuid -H "Authorization: Bearer $TOKEN_A"` | `400` |

**Final expected result:** ownership is checked, and a refusal does not reveal that the transfer exists.

| Actual result | Status | Notes / Bug ID |
| --- | --- | --- |
|  | Not Tested |  |

### TC-RBAC-007 · API: another customer's deposit or withdrawal gets the same 404

| Module | Priority | Test type | Execution | Required role |
| --- | --- | --- | --- | --- |
| Role-based access · Ownership (PR 15) | P0 | Negative · Security | API | CUSTOMER |

**Preconditions:** CUST-A's 100,000.00 deposit id and 30,000.00 withdrawal id (`movementId` in `GET $API/transactions` as CUST-A); `TOKEN_B`.
**Test data:** none.

| # | Step | Expected result |
| --- | --- | --- |
| 1 | `curl -s $API/transactions?page=0\&size=20 -H "Authorization: Bearer $TOKEN_A"` | Each item has a `movementId`; note the deposit's and the withdrawal's |
| 2 | `curl -s -i $API/wallet/deposits/<deposit id> -H "Authorization: Bearer $TOKEN_B"` | `404 NOT_FOUND` |
| 3 | `curl -s -i $API/wallet/withdrawals/<withdrawal id> -H "Authorization: Bearer $TOKEN_B"` | `404 NOT_FOUND` |
| 4 | `curl -s -i $API/wallet/withdrawals/<deposit id> -H "Authorization: Bearer $TOKEN_A"` | `404` (a deposit id is not a withdrawal) |
| 5 | `curl -s $API/wallet/deposits/<deposit id> -H "Authorization: Bearer $TOKEN_A"` | `200` with the note `Salary test March` |

**Final expected result:** each customer reads only their own movement records.

| Actual result | Status | Notes / Bug ID |
| --- | --- | --- |
|  | Not Tested |  |

### TC-RBAC-008 · Signed out, a staff address leads to sign-in

| Module | Priority | Test type | Execution | Required role |
| --- | --- | --- | --- | --- |
| Role-based access | P1 | Navigation | Browser | Anonymous |

**Preconditions:** signed out.
**Test data:** `/admin/audit-log`.

| # | Step | Expected result |
| --- | --- | --- |
| 1 | Open `/admin/audit-log` | `/login` |
| 2 | Sign in as ADMIN | The Audit log opens (the return path is kept for staff pages) |

**Final expected result:** guarded pages require sign-in first.

| Actual result | Status | Notes / Bug ID |
| --- | --- | --- |
|  | Not Tested |  |

### TC-RBAC-009 · API: a staff user has no wallet

| Module | Priority | Test type | Execution | Required role |
| --- | --- | --- | --- | --- |
| Role-based access | P1 | Negative | API | ADMIN |

**Preconditions:** `TOKEN_ADMIN`.
**Test data:** none.

| # | Step | Expected result |
| --- | --- | --- |
| 1 | `curl -s -i $API/wallet -H "Authorization: Bearer $TOKEN_ADMIN"` | `403 FORBIDDEN` |
| 2 | `curl -s -i $API/transactions -H "Authorization: Bearer $TOKEN_ADMIN"` | `403 FORBIDDEN` |

**Final expected result:** customer endpoints are for customers only.

| Actual result | Status | Notes / Bug ID |
| --- | --- | --- |
|  | Not Tested |  |

### TC-VAL-001 · Every error has the standard body

| Module | Priority | Test type | Execution | Required role |
| --- | --- | --- | --- | --- |
| Error handling | P1 | Contract | API | CUSTOMER |

**Preconditions:** `TOKEN_C`.
**Test data:** a deposit of `99.99`.

| # | Step | Expected result |
| --- | --- | --- |
| 1 | `curl -s -i -X POST $API/wallet/deposits -H "Authorization: Bearer $TOKEN_C" -H "Idempotency-Key: $(cat /proc/sys/kernel/random/uuid)" -H 'Content-Type: application/json' -d '{"amount":99.99,"currency":"THB"}'` | `400`; JSON body with exactly `success` (`false`), `errorCode` (`INVALID_AMOUNT`), `message`, `correlationId`, `timestamp` |
| 2 | Send the same with the header `X-Correlation-Id: qa-corr-0001` | The body's `correlationId` is `qa-corr-0001`, and the response header echoes it |
| 3 | Check that no stack trace, SQL or class name appears | None |

**Final expected result:** the error model is uniform and traceable.

| Actual result | Status | Notes / Bug ID |
| --- | --- | --- |
|  | Not Tested |  |

### TC-VAL-002 · Three decimals are refused; trailing zeros are accepted

| Module | Priority | Test type | Execution | Required role |
| --- | --- | --- | --- | --- |
| Validation · Money | P0 | Boundary · Business rule | API | CUSTOMER |

**Preconditions:** `TOKEN_C`; CUST-C active with room under its deposit limits today.
**Test data:** `100.001`, `100.010`.

| # | Step | Expected result |
| --- | --- | --- |
| 1 | Deposit `{"amount":100.001,"currency":"THB"}` | `400 INVALID_AMOUNT`; no deposit |
| 2 | Deposit `{"amount":100.010,"currency":"THB"}` with a new key | `201`; the response amount is `100.01` |
| 3 | Check the balance | Up by exactly 100.01, never rounded from 100.001 |

**Final expected result:** money is never rounded silently.

| Actual result | Status | Notes / Bug ID |
| --- | --- | --- |
|  | Not Tested |  |

### TC-VAL-003 · A currency other than THB is refused

| Module | Priority | Test type | Execution | Required role |
| --- | --- | --- | --- | --- |
| Validation · Money | P1 | Negative | API | CUSTOMER |

**Preconditions:** `TOKEN_C`.
**Test data:** `USD`, `thb`.

| # | Step | Expected result |
| --- | --- | --- |
| 1 | Deposit `{"amount":100.00,"currency":"USD"}` | `400 CURRENCY_MISMATCH` |
| 2 | Deposit `{"amount":100.00,"currency":"thb"}` | Refused (record the code) |

**Final expected result:** only THB is accepted.

| Actual result | Status | Notes / Bug ID |
| --- | --- | --- |
|  | Not Tested |  |

### TC-VAL-004 · A funding source on a deposit is refused

| Module | Priority | Test type | Execution | Required role |
| --- | --- | --- | --- | --- |
| Validation | P2 | Negative · Scope | API | CUSTOMER |

**Preconditions:** `TOKEN_C`.
**Test data:** `"fundingSource":"CARD"`.

| # | Step | Expected result |
| --- | --- | --- |
| 1 | Deposit `{"amount":100.00,"currency":"THB","fundingSource":"CARD"}` | `400 VALIDATION_ERROR` naming `fundingSource` ("is not supported"); no deposit |
| 2 | The same with `"fundingSource":null` | `201` (null counts as absent) |

**Final expected result:** the API never pretends to use a card or bank.

| Actual result | Status | Notes / Bug ID |
| --- | --- | --- |
|  | Not Tested |  |

### TC-VAL-005 · A request that does not accept JSON is refused before any work

| Module | Priority | Test type | Execution | Required role |
| --- | --- | --- | --- | --- |
| Error handling (PR 14) | P1 | Negative · Data consistency | API | CUSTOMER |

**Preconditions:** `TOKEN_C`; note CUST-C's balance.
**Test data:** `Accept: text/html`.

| # | Step | Expected result |
| --- | --- | --- |
| 1 | Deposit `100.00` with `-H 'Accept: text/html'` and a new key | `406` |
| 2 | Check the balance and the history | Unchanged: no deposit was made |
| 3 | Repeat the same request with the same key and `Accept: application/json` | `201`: the key was not stored by the refused call |

**Final expected result:** a `406` leaves no record.

| Actual result | Status | Notes / Bug ID |
| --- | --- | --- |
|  | Not Tested |  |

### TC-VAL-006 · A body over 1 MB is refused

| Module | Priority | Test type | Execution | Required role |
| --- | --- | --- | --- | --- |
| Error handling | P2 | Boundary | API | CUSTOMER |

**Preconditions:** `TOKEN_C`.
**Test data:** a 1.1 MB JSON file: `head -c 1100000 /dev/zero \| tr '\0' 'a' \| sed 's/^/{"amount":100.00,"currency":"THB","reference":"/;s/$/"}/' > big.json`.

| # | Step | Expected result |
| --- | --- | --- |
| 1 | `curl -s -i -X POST $API/wallet/deposits -H "Authorization: Bearer $TOKEN_C" -H "Idempotency-Key: $(cat /proc/sys/kernel/random/uuid)" -H 'Content-Type: application/json' --data-binary @big.json` | `413` with `"errorCode":"PAYLOAD_TOO_LARGE"` |
| 2 | Delete `big.json` | — |

**Final expected result:** oversized requests are refused with the standard error.

| Actual result | Status | Notes / Bug ID |
| --- | --- | --- |
|  | Not Tested |  |

### TC-VAL-007 · Malformed JSON and a missing field

| Module | Priority | Test type | Execution | Required role |
| --- | --- | --- | --- | --- |
| Validation | P1 | Negative | API | CUSTOMER |

**Preconditions:** `TOKEN_C`.
**Test data:** `{"amount":`; `{"currency":"THB"}`; a `text/plain` body.

| # | Step | Expected result |
| --- | --- | --- |
| 1 | Deposit with the body `{"amount":` | `400 VALIDATION_ERROR` |
| 2 | Deposit `{"currency":"THB"}` | `400 VALIDATION_ERROR`; the message names `amount` |
| 3 | Deposit with `Content-Type: text/plain` | `415 UNSUPPORTED_MEDIA_TYPE` |

**Final expected result:** bad requests are refused clearly and change nothing.

| Actual result | Status | Notes / Bug ID |
| --- | --- | --- |
|  | Not Tested |  |

### TC-VAL-008 · Unknown pages and endpoints

| Module | Priority | Test type | Execution | Required role |
| --- | --- | --- | --- | --- |
| Error handling | P2 | Negative | Browser, API | CUSTOMER |

**Preconditions:** CUST-A signed in; `TOKEN_A`.
**Test data:** `/no-such-page`; `$API/no-such-endpoint`; `DELETE $API/wallet`.

| # | Step | Expected result |
| --- | --- | --- |
| 1 | Open `http://localhost:5173/no-such-page` | "Page not found" (tab title "Page not found · Digital Wallet") |
| 2 | `curl -s -i $API/no-such-endpoint -H "Authorization: Bearer $TOKEN_A"` | `404 NOT_FOUND` with the standard body |
| 3 | `curl -s -i -X DELETE $API/wallet -H "Authorization: Bearer $TOKEN_A"` | `405 METHOD_NOT_ALLOWED` |

**Final expected result:** unknown routes fail cleanly.

| Actual result | Status | Notes / Bug ID |
| --- | --- | --- |
|  | Not Tested |  |

### TC-VAL-009 · API: a transfer to your own wallet gets SELF_TRANSFER (PI-04)

| Module | Priority | Test type | Execution | Required role |
| --- | --- | --- | --- | --- |
| Transfer | P2 | Negative · Business rule | API | CUSTOMER |

**Preconditions:** `TOKEN_A`; CUST-A's own wallet number.
**Test data:** `{"receiverWalletNumber":"<A number>","amount":1.00,"currency":"THB"}`.

| # | Step | Expected result |
| --- | --- | --- |
| 1 | `curl -s -i -X POST $API/transfers -H "Authorization: Bearer $TOKEN_A" -H "Idempotency-Key: $(cat /proc/sys/kernel/random/uuid)" -H 'Content-Type: application/json' -d '<test data>'` | `409 SELF_TRANSFER` |
| 2 | `curl -s -i "$API/wallets/lookup?walletNumber=<A number>" -H "Authorization: Bearer $TOKEN_A"` | `404` (the lookup hides your own wallet) |

**Final expected result:** a self-transfer is refused. The UI cannot reach the `409`, because the lookup step answers `404`.

| Actual result | Status | Notes / Bug ID |
| --- | --- | --- |
|  | Not Tested | PI-04 |

### TC-VAL-010 · Validation messages name the field, never the value

| Module | Priority | Test type | Execution | Required role |
| --- | --- | --- | --- | --- |
| Error handling · Data protection | P1 | Security | API | Anonymous |

**Preconditions:** none.
**Test data:** phone number `+66ABCSECRET`.

| # | Step | Expected result |
| --- | --- | --- |
| 1 | `curl -s -X POST $API/auth/register -H 'Content-Type: application/json' -d '{"email":"val.qa@example.test","phoneNumber":"+66ABCSECRET","password":"ValQa-Pass-0001"}'` | `400 VALIDATION_ERROR`; the message names `phoneNumber` and does **not** contain `ABCSECRET` |
| 2 | `docker compose logs backend --since 2m \| grep -c ABCSECRET` | `0` |

**Final expected result:** submitted values are not echoed back or logged.

| Actual result | Status | Notes / Bug ID |
| --- | --- | --- |
|  | Not Tested |  |

### TC-VAL-011 · A body over 1 MB is refused before sign-in is checked, on any path (PR 19)

| Module | Priority | Test type | Execution | Required role |
| --- | --- | --- | --- | --- |
| Error handling | P2 | Boundary · Negative | API | Anonymous |

**Preconditions:** none. No more than 8 auth calls in the last minute (the auth rate limit).
**Test data:** `big.json` as in TC-VAL-006.

| # | Step | Expected result |
| --- | --- | --- |
| 1 | `curl -s -i -X POST $API/auth/login -H 'Content-Type: application/json' --data-binary @big.json` (through the web app) | `413`, `"errorCode":"PAYLOAD_TOO_LARGE"`, `"message":"Request body too large"`: nginx answers with the same error body |
| 2 | `curl -s -i -X POST http://127.0.0.1:8080/api/v1/auth/login -H 'Content-Type: application/json' --data-binary @big.json` (direct) | `413 PAYLOAD_TOO_LARGE` with an `X-Correlation-Id` header equal to the body's `correlationId` |
| 3 | `curl -s -i -X POST http://127.0.0.1:8080/api/v1/wallet/deposits -H 'Content-Type: application/json' --data-binary @big.json` (direct, **no token**) | `413`, not `401`: the size is checked first |
| 4 | Delete `big.json` | — |

**Final expected result:** every path answers an oversized body with `413 PAYLOAD_TOO_LARGE`, as the OpenAPI document says (TC-ENV-003 step 5).

| Actual result | Status | Notes / Bug ID |
| --- | --- | --- |
|  | Not Tested |  |

### TC-IDM-001 · A deposit replay with the same key and body returns the first answer

| Module | Priority | Test type | Execution | Required role |
| --- | --- | --- | --- | --- |
| Idempotency | P0 | Duplicate submission | API | CUSTOMER |

**Preconditions:** `TOKEN_C`; note CUST-C's balance.
**Test data:** one key `K1=$(cat /proc/sys/kernel/random/uuid)`; body `{"amount":120.00,"currency":"THB"}`.

| # | Step | Expected result |
| --- | --- | --- |
| 1 | POST the deposit with `Idempotency-Key: $K1` | `201`; note `id` and `reference` |
| 2 | POST the identical request with `$K1` again | The same status and the same `id` and `reference` |
| 3 | Check the balance and the history | Up by 120.00 once; one Deposit item |

**Final expected result:** a retried deposit is applied once.

| Actual result | Status | Notes / Bug ID |
| --- | --- | --- |
|  | Not Tested |  |

### TC-IDM-002 · The same key with a different body is refused

| Module | Priority | Test type | Execution | Required role |
| --- | --- | --- | --- | --- |
| Idempotency | P0 | Negative · Duplicate submission | API | CUSTOMER |

**Preconditions:** TC-IDM-001.
**Test data:** `$K1`; body `{"amount":130.00,"currency":"THB"}`.

| # | Step | Expected result |
| --- | --- | --- |
| 1 | POST the deposit with `$K1` and the changed amount | `409`, `"errorCode":"IDEMPOTENCY_KEY_REUSED"` |
| 2 | Check the balance | Unchanged |

**Final expected result:** a key cannot be reused for another request.

| Actual result | Status | Notes / Bug ID |
| --- | --- | --- |
|  | Not Tested |  |

### TC-IDM-003 · A missing or malformed key is refused

| Module | Priority | Test type | Execution | Required role |
| --- | --- | --- | --- | --- |
| Idempotency | P1 | Negative · Validation | API | CUSTOMER |

**Preconditions:** `TOKEN_C`.
**Test data:** no header; `Idempotency-Key: abc`.

| # | Step | Expected result |
| --- | --- | --- |
| 1 | POST a deposit without the header | `400 VALIDATION_ERROR`, message "Idempotency-Key: header is required" |
| 2 | POST with `Idempotency-Key: abc` | `400 VALIDATION_ERROR` |
| 3 | The same two checks on `POST $API/wallet/withdrawals` and `POST $API/transfers` | `400` each |

**Final expected result:** money POSTs cannot run without a valid key.

| Actual result | Status | Notes / Bug ID |
| --- | --- | --- |
|  | Not Tested |  |

### TC-IDM-004 · A transfer replay creates one transfer

| Module | Priority | Test type | Execution | Required role |
| --- | --- | --- | --- | --- |
| Idempotency · Transfer | P0 | Duplicate submission | API | CUSTOMER |

**Preconditions:** `TOKEN_C`; CUST-C active with a balance; CUST-A's wallet number.
**Test data:** `K2`; body `{"receiverWalletNumber":"<A number>","amount":2.00,"currency":"THB"}`.

| # | Step | Expected result |
| --- | --- | --- |
| 1 | POST the transfer with `$K2` | `201`, `"status":"COMPLETED"`; note `id` |
| 2 | POST it again with `$K2` | The same `id` and status |
| 3 | Check both balances and CUST-A's Transfers tab | Moved once: C −2.00, A +2.00; one transfer |

**Final expected result:** a retried transfer moves money once.

| Actual result | Status | Notes / Bug ID |
| --- | --- | --- |
|  | Not Tested |  |

### TC-IDM-005 · A withdrawal replay creates one withdrawal

| Module | Priority | Test type | Execution | Required role |
| --- | --- | --- | --- | --- |
| Idempotency · Withdrawal | P1 | Duplicate submission | API | CUSTOMER |

**Preconditions:** `TOKEN_C`; balance ≥ 100.00.
**Test data:** `K3`; body `{"amount":100.00,"currency":"THB"}`.

| # | Step | Expected result |
| --- | --- | --- |
| 1 | POST the withdrawal twice with `$K3` | The same `id` both times |
| 2 | Check the balance | Down by 100.00 once |

**Final expected result:** a retried withdrawal is applied once.

| Actual result | Status | Notes / Bug ID |
| --- | --- | --- |
|  | Not Tested |  |

### TC-IDM-006 · Unknown outcome in the browser, then a safe retry

| Module | Priority | Test type | Execution | Required role |
| --- | --- | --- | --- | --- |
| Idempotency · Deposit | P1 | Error and recovery | Browser, Log | CUSTOMER |

**Preconditions:** CUST-C signed in on **Deposit**. Stopping the backend resets the in-memory rate limits; do not run a rate-limit case at the same time.
**Test data:** Amount `150.00`.

| # | Step | Expected result |
| --- | --- | --- |
| 1 | Enter the amount, **Review** | "Confirm your deposit" |
| 2 | In a terminal: `docker compose stop backend` | — |
| 3 | Click **Confirm deposit** | A notice that starts "We could not confirm whether this went through. Check your transaction history before trying again. …"; the page stays on the confirm step |
| 4 | `docker compose start backend` and wait until it is healthy (`docker compose ps`) | — |
| 5 | Click **Confirm deposit** again | "Deposit completed" |
| 6 | Check the history | One Deposit of 150.00 |

**Final expected result:** after an unknown outcome the user can retry with the same key without a double posting.

| Actual result | Status | Notes / Bug ID |
| --- | --- | --- |
|  | Not Tested |  |

### TC-IDM-007 · The same key used by two customers is independent

| Module | Priority | Test type | Execution | Required role |
| --- | --- | --- | --- | --- |
| Idempotency | P2 | Business rule | API | CUSTOMER |

**Preconditions:** `TOKEN_B`, `TOKEN_C`.
**Test data:** one key `K4`; body `{"amount":100.00,"currency":"THB"}`.

| # | Step | Expected result |
| --- | --- | --- |
| 1 | CUST-B deposits with `$K4` | `201` |
| 2 | CUST-C deposits with `$K4` | `201`, a different `id` (not B's replay, not a 409) |

**Final expected result:** keys are scoped to the customer.

| Actual result | Status | Notes / Bug ID |
| --- | --- | --- |
|  | Not Tested |  |

### TC-DATA-001 · Every ledger transaction balances

| Module | Priority | Test type | Execution | Required role |
| --- | --- | --- | --- | --- |
| Ledger | P0 | Data consistency | DB | — |

**Preconditions:** phases 4–9 done.
**Test data:** none.

| # | Step | Expected result |
| --- | --- | --- |
| 1 | `SELECT transaction_id FROM ledger.ledger_entries GROUP BY transaction_id HAVING sum(amount) FILTER (WHERE entry_type = 'DEBIT') IS DISTINCT FROM sum(amount) FILTER (WHERE entry_type = 'CREDIT');` | 0 rows |
| 2 | `SELECT count(*) FROM ledger.ledger_entries WHERE amount <= 0;` | `0` |
| 3 | `SELECT transaction_reference, count(*) FROM ledger.financial_transactions GROUP BY 1 HAVING count(*) > 1;` | 0 rows |

**Final expected result:** Σ DEBIT = Σ CREDIT for every transaction; all amounts are positive; references are unique.

| Actual result | Status | Notes / Bug ID |
| --- | --- | --- |
|  | Not Tested |  |

### TC-DATA-002 · Wallet balances match the ledger

| Module | Priority | Test type | Execution | Required role |
| --- | --- | --- | --- | --- |
| Ledger · Wallet | P0 | Data consistency | DB | — |

**Preconditions:** no transfer is held (or note those that are).
**Test data:** none.

| # | Step | Expected result |
| --- | --- | --- |
| 1 | Run: `SELECT w.wallet_number, w.available_balance + w.reserved_balance AS wallet_total, coalesce(sum(CASE e.entry_type WHEN 'CREDIT' THEN e.amount ELSE -e.amount END), 0) AS ledger_balance FROM wallet.wallets w JOIN ledger.ledger_accounts a ON a.owner_reference = w.id AND a.account_type = 'CUSTOMER' LEFT JOIN ledger.ledger_entries e ON e.account_id = a.id GROUP BY w.id, w.wallet_number, w.available_balance, w.reserved_balance;` | One row per wallet; `wallet_total` equals `ledger_balance` on every row |
| 2 | `SELECT wallet_number FROM wallet.wallets WHERE available_balance < 0 OR reserved_balance < 0;` | 0 rows |
| 3 | Compare CUST-A's row with My Wallet | The same figures as the UI |

**Final expected result:** the balance snapshot and the ledger agree.

| Actual result | Status | Notes / Bug ID |
| --- | --- | --- |
|  | Not Tested |  |

### TC-DATA-003 · Reserved balances equal the held transfers

| Module | Priority | Test type | Execution | Required role |
| --- | --- | --- | --- | --- |
| Wallet · Transfer | P0 | Data consistency | DB | — |

**Preconditions:** any time; best while H-B3 and H-B4 are held (after TC-REV-005) and again at the end.
**Test data:** none.

| # | Step | Expected result |
| --- | --- | --- |
| 1 | `SELECT w.wallet_number, w.reserved_balance, coalesce(sum(t.amount), 0) AS held FROM wallet.wallets w LEFT JOIN transfer.transfers t ON t.sender_wallet_id = w.id AND t.status = 'PENDING_REVIEW' GROUP BY w.id, w.wallet_number, w.reserved_balance;` | `reserved_balance` equals `held` on every row (CUST-B 80,000.02 after TC-REV-005; 0.00 at the end) |
| 2 | `SELECT status, count(*) FROM transfer.transfers GROUP BY status;` | The statuses COMPLETED, CANCELLED, BLOCKED and REJECTED, plus PENDING_REVIEW or EXPIRED if phase 10 ran |

**Final expected result:** no money is reserved without a held transfer, and vice versa.

| Actual result | Status | Notes / Bug ID |
| --- | --- | --- |
|  | Not Tested |  |

### TC-DATA-004 · The ledger is append-only

| Module | Priority | Test type | Execution | Required role |
| --- | --- | --- | --- | --- |
| Ledger | P1 | Data integrity | DB | — |

**Preconditions:** a `psql` session. Step 2 tries a write that must fail, inside a transaction that is rolled back.
**Test data:** none.

| # | Step | Expected result |
| --- | --- | --- |
| 1 | `SELECT has_table_privilege('wallet_app', 'ledger.ledger_entries', 'UPDATE'), has_table_privilege('wallet_app', 'ledger.ledger_entries', 'DELETE'), has_table_privilege('wallet_app', 'audit.audit_logs', 'UPDATE');` | `f`, `f`, `f` |
| 2 | `BEGIN; UPDATE ledger.ledger_entries SET amount = amount WHERE id = (SELECT id FROM ledger.ledger_entries LIMIT 1); ROLLBACK;` | The `UPDATE` fails with an error from the append-only trigger, even for the superuser |

**Final expected result:** ledger rows cannot be changed by the app or by mistake.

| Actual result | Status | Notes / Bug ID |
| --- | --- | --- |
|  | Not Tested |  |

### TC-DATA-005 · Daily limit usage matches the movements

| Module | Priority | Test type | Execution | Required role |
| --- | --- | --- | --- | --- |
| Wallet · Limits | P1 | Data consistency | DB | — |

**Preconditions:** phases 4–6 on one Bangkok day.
**Test data:** CUST-A's wallet number.

| # | Step | Expected result |
| --- | --- | --- |
| 1 | `SELECT u.operation, u.limit_date, u.used, u.reserved FROM wallet.daily_limit_usage u JOIN wallet.wallets w ON w.id = u.wallet_id WHERE w.wallet_number = '<A number>' ORDER BY 2, 1;` | For that day: DEPOSIT used 200,000.00; WITHDRAWAL used 50,000.00; TRANSFER used 100,000.00, reserved 0.00 |

**Final expected result:** the daily counters match the UI's "Used today".

| Actual result | Status | Notes / Bug ID |
| --- | --- | --- |
|  | Not Tested |  |

### TC-DATA-006 · Every business email was delivered through the outbox

| Module | Priority | Test type | Execution | Required role |
| --- | --- | --- | --- | --- |
| Notification | P1 | Data consistency | DB, Browser | — |

**Preconditions:** phases 3–7 done.
**Test data:** none.

| # | Step | Expected result |
| --- | --- | --- |
| 1 | `SELECT kind, status, count(*), max(attempts) FROM notification.notifications GROUP BY kind, status ORDER BY kind;` | Every row `SENT`; none `PENDING` for longer than a minute, none `FAILED` |
| 2 | Compare the kinds with Mailpit | Each kind has its email (KYC approved and rejected, wallet frozen and unfrozen, deposit, withdrawal, transfer completed and received, waiting for review, not completed, cancelled) |
| 3 | `SELECT payload FROM notification.notifications LIMIT 20;` | No password, token, OTP, staff reason or document reference in any payload |

**Final expected result:** emails are sent after commit from the outbox, and the outbox holds no secrets.

| Actual result | Status | Notes / Bug ID |
| --- | --- | --- |
|  | Not Tested |  |

### TC-DATA-007 · The reconciliation job finds no mismatch

| Module | Priority | Test type | Execution | Required role |
| --- | --- | --- | --- | --- |
| Ledger · Reconciliation | P1 | Data consistency | Log | — |

**Preconditions:** the backend has run for more than 5 minutes after the last movement (first run after 5 minutes, then hourly).
**Test data:** none.

| # | Step | Expected result |
| --- | --- | --- |
| 1 | `docker compose logs backend \| grep "Reconciliation run"` | At least one line with `mismatches=0` |
| 2 | `docker compose logs backend \| grep -E "RECONCILIATION_(MISMATCH\|FAILED)"` | No output |
| 3 | As ADMIN, open **Dashboard** and read **Reconciliation** (PR 18) | "Last run finished {time}" matching the newest log line of step 1, "Completed: no mismatches", and "This is the last run since the service started. The details of each mismatch are in the service log." |

**Final expected result:** the automated balance checks agree with the manual ones, and the Dashboard reports the same run.

| Actual result | Status | Notes / Bug ID |
| --- | --- | --- |
|  | Not Tested |  |

### TC-DATA-008 · Audit rows never hold a search term or a secret

| Module | Priority | Test type | Execution | Required role |
| --- | --- | --- | --- | --- |
| Audit | P0 | Data protection | DB | — |

**Preconditions:** phases 1–7 done.
**Test data:** `chai.qa`, CUST-C's wallet number, `Pass`, the deposit note.

| # | Step | Expected result |
| --- | --- | --- |
| 1 | `SELECT count(*) FROM audit.audit_logs WHERE action = 'CUSTOMER_SEARCH' AND (coalesce(old_value::text, '') \|\| coalesce(new_value::text, '') \|\| coalesce(resource_id, '')) ILIKE '%chai.qa%';` | `0` |
| 2 | The same with CUST-C's wallet number | `0` |
| 3 | `SELECT count(*) FROM audit.audit_logs WHERE (coalesce(old_value::text,'') \|\| coalesce(new_value::text,'')) ~* '(Pass-0\|Salary test March\|QA-ID-\|QA-PP-)';` | `0` |
| 4 | `SELECT new_value FROM audit.audit_logs WHERE action = 'WALLET_FREEZE' ORDER BY id DESC LIMIT 1;` | Holds the staff reason (by design: "a change records your reason") |

**Final expected result:** the audit log records who did what without personal search terms, passwords, notes or document references.

| Actual result | Status | Notes / Bug ID |
| --- | --- | --- |
|  | Not Tested |  |

### TC-DATA-009 · The backend log holds no secrets

| Module | Priority | Test type | Execution | Required role |
| --- | --- | --- | --- | --- |
| Security · Logging | P0 | Data protection | Log | — |

**Preconditions:** phases 1–9 done.
**Test data:** the test passwords, one OTP from Mailpit, `eyJ`, `Salary test March`, `QA-ID-A-0001`.

| # | Step | Expected result |
| --- | --- | --- |
| 1 | `docker compose logs backend \| grep -cE "AliceQa-Pass\|BenQa-Pass\|DaoQa-Pass\|QaAdmin-Pass\|eyJ"` | `0` |
| 2 | `docker compose logs backend \| grep -c "<an OTP from Mailpit>"` | `0` |
| 3 | `docker compose logs backend \| grep -cE "Salary test March\|QA-ID-A-0001"` | `0` |

**Final expected result:** passwords, tokens, OTPs, notes and KYC content never reach the log.

| Actual result | Status | Notes / Bug ID |
| --- | --- | --- |
|  | Not Tested |  |

## Phase 10: UI/UX, responsive layout and keyboard

Run the time-dependent cases of this phase, too: TC-AUTH-013, TC-SES-011, TC-PWD-005, TC-REV-009 and TC-REV-010.

### TC-UX-001 · Page titles, and the focus moves to the page heading

| Module | Priority | Test type | Execution | Required role |
| --- | --- | --- | --- | --- |
| UI/UX · Accessibility | P2 | Keyboard | Browser | CUSTOMER |

**Preconditions:** CUST-A signed in.
**Test data:** none.

| # | Step | Expected result |
| --- | --- | --- |
| 1 | Click through Overview, My Wallet, Deposit, Withdrawal, Transfer, Transactions, Profile, Verification, Security | The tab titles read "Home", "My Wallet", "Deposit", "Withdrawal", "Transfer", "Transactions", "Profile", "KYC verification", "Change password", each followed by " · Digital Wallet" |
| 2 | After each click, press Tab once | The focus was on the page's h1 (the first Tab moves to the first control after it) |
| 3 | Change only the query string (for example the KYC queue Status as COMPLIANCE) | The focus does not jump back to the h1 |

**Final expected result:** every page has its own title, and keyboard users start at its heading.

| Actual result | Status | Notes / Bug ID |
| --- | --- | --- |
|  | Not Tested |  |

### TC-UX-002 · The skip link and keyboard-only navigation

| Module | Priority | Test type | Execution | Required role |
| --- | --- | --- | --- | --- |
| UI/UX · Accessibility | P2 | Keyboard | Browser | CUSTOMER |

**Preconditions:** CUST-A signed in on the Overview; use only the keyboard.
**Test data:** a deposit of `100.00` (needs room under the limits; on another day or as CUST-C).

| # | Step | Expected result |
| --- | --- | --- |
| 1 | Reload, press Tab | A skip link appears first; Enter moves the focus to the main content |
| 2 | Tab through the sidebar | Every item is reachable, with a visible focus ring; the current item is marked (`aria-current="page"`) |
| 3 | Make the deposit with the keyboard only | Every step can be completed; the review step receives the focus |

**Final expected result:** the main flows work without a mouse.

| Actual result | Status | Notes / Bug ID |
| --- | --- | --- |
|  | Not Tested |  |

### TC-UX-003 · Dialogs trap and return the focus

| Module | Priority | Test type | Execution | Required role |
| --- | --- | --- | --- | --- |
| UI/UX · Accessibility | P2 | Keyboard | Browser | CUSTOMER, ADMIN |

**Preconditions:** CUST-C (active) and ADMIN.
**Test data:** none.

| # | Step | Expected result |
| --- | --- | --- |
| 1 | As CUST-C, open the Activity **Details** dialog | The focus is on **Close**; Tab stays inside the dialog |
| 2 | Press Escape | The dialog closes; the focus returns to the Details button |
| 3 | As ADMIN, open "Freeze this wallet?" for CUST-C (type a reason first) | The focus is inside the dialog; Tab cycles within it |
| 4 | Press Escape | Closed; the focus is back on **Freeze wallet**. Clear the reason |

**Final expected result:** modal dialogs are keyboard-safe.

| Actual result | Status | Notes / Bug ID |
| --- | --- | --- |
|  | Not Tested |  |

### TC-UX-004 · Form errors: focus, markers and legends

| Module | Priority | Test type | Execution | Required role |
| --- | --- | --- | --- | --- |
| UI/UX · Forms | P2 | Validation · Accessibility | Browser | Anonymous |

**Preconditions:** signed out.
**Test data:** none.

| # | Step | Expected result |
| --- | --- | --- |
| 1 | On `/register`, look at the labels | Required fields show a red `*`; the legend "Fields marked * are required."; no placeholders; hints above the controls |
| 2 | Submit empty | The focus moves to the first invalid field; each error has an alert icon and a red border |
| 3 | Type into the field with the error | The error stays until the next submit (checks run on submit only) |
| 4 | Trigger a server error (for example the sign-in 401) | An error notice with "Reference: {correlationId}" |

**Final expected result:** errors are announced, located and traceable.

| Actual result | Status | Notes / Bug ID |
| --- | --- | --- |
|  | Not Tested |  |

### TC-UX-005 · Mobile width: the menu drawer

| Module | Priority | Test type | Execution | Required role |
| --- | --- | --- | --- | --- |
| UI/UX · Responsive | P2 | Responsive | Browser | CUSTOMER, COMPLIANCE_OFFICER |

**Preconditions:** the browser's device toolbar at 375 × 812 (or a window narrower than 1024 px).
**Test data:** none.

| # | Step | Expected result |
| --- | --- | --- |
| 1 | As CUST-A, open the Overview | No sidebar; a top bar with "Open menu", the demo badge and the profile menu |
| 2 | Click "Open menu" | A drawer titled "Menu" with the same items |
| 3 | Press Escape | Closed |
| 4 | Open it again and choose **Transactions** | The drawer closes and the page opens |
| 5 | Resize to 1280 px | The sidebar returns; the drawer is gone |
| 6 | Repeat steps 1–2 as COMPLIANCE | The staff items, grouped as on desktop |

**Final expected result:** navigation works on small screens.

| Actual result | Status | Notes / Bug ID |
| --- | --- | --- |
|  | Not Tested |  |

### TC-UX-006 · Forms and tables at mobile width

| Module | Priority | Test type | Execution | Required role |
| --- | --- | --- | --- | --- |
| UI/UX · Responsive | P2 | Responsive | Browser | CUSTOMER, ADMIN |

**Preconditions:** 375 px wide.
**Test data:** none.

| # | Step | Expected result |
| --- | --- | --- |
| 1 | As CUST-A, open Deposit, Transfer, My Wallet | Single column; the wallet card sits above the steps; nothing is cut off |
| 2 | Open Transactions and the Transfers tab | The tables can be read (they scroll sideways inside their card, or wrap) without the whole page scrolling sideways |
| 3 | As ADMIN, open Wallet management with CUST-C's card | The label/value list is one column; from 640 px it becomes two columns |
| 4 | Open the Audit log | The filters stack in one column; 2 columns from 640 px; 3 from 1024 px |

**Final expected result:** every screen is usable at phone width.

| Actual result | Status | Notes / Bug ID |
| --- | --- | --- |
|  | Not Tested |  |

### TC-UX-007 · The service status when the backend is down

| Module | Priority | Test type | Execution | Required role |
| --- | --- | --- | --- | --- |
| UI/UX · Error and recovery | P2 | Error and recovery | Browser | Anonymous |

**Preconditions:** signed out on Home. Do not run a rate-limit case at the same time.
**Test data:** none.

| # | Step | Expected result |
| --- | --- | --- |
| 1 | `docker compose stop backend`, reload Home | "The service is unavailable" |
| 2 | Try to sign in | An error notice; the page does not break |
| 3 | `docker compose start backend`, wait until healthy, reload | "The service is up"; sign-in works |

**Final expected result:** an outage is shown clearly, and the app recovers without a reinstall.

| Actual result | Status | Notes / Bug ID |
| --- | --- | --- |
|  | Not Tested |  |

### TC-UX-008 · Loading, refresh and refetch on window focus

| Module | Priority | Test type | Execution | Required role |
| --- | --- | --- | --- | --- |
| UI/UX | P2 | UI/UX | Browser | CUSTOMER, COMPLIANCE_OFFICER |

**Preconditions:** CUST-A and COMPLIANCE in two windows.
**Test data:** a deposit as CUST-A (room under the limits, or use CUST-C).

| # | Step | Expected result |
| --- | --- | --- |
| 1 | Use the device toolbar's "Slow 3G" throttling and open My Wallet | Loading placeholders, then the data |
| 2 | As COMPLIANCE, keep the Dashboard open. As the customer, submit a KYC application (or make a held transfer) in the other window | — |
| 3 | Focus the COMPLIANCE window | The Dashboard reloads its figures (refetch on focus) |
| 4 | On the Audit log, focus away and back | No reload (by design) |

**Final expected result:** screens stay current without polling, except the audited audit log.

| Actual result | Status | Notes / Bug ID |
| --- | --- | --- |
|  | Not Tested |  |

### TC-UX-009 · Money is displayed consistently

| Module | Priority | Test type | Execution | Required role |
| --- | --- | --- | --- | --- |
| UI/UX | P2 | UI/UX | Browser | CUSTOMER |

**Preconditions:** CUST-A with history.
**Test data:** none.

| # | Step | Expected result |
| --- | --- | --- |
| 1 | Compare the amounts on My Wallet, Transactions, Transfers and a receipt | Always two decimals, thousands separators, "THB"; signed (− / +) in lists; figures right-aligned in tables |
| 2 | Look at signed amounts | The sign is in the text, not shown by colour only |

**Final expected result:** amounts read the same everywhere.

| Actual result | Status | Notes / Bug ID |
| --- | --- | --- |
|  | Not Tested |  |

### TC-UX-010 · The Overview's monthly figures and chart (PI-08)

| Module | Priority | Test type | Execution | Required role |
| --- | --- | --- | --- | --- |
| Wallet · UI/UX | P2 | Data consistency · UI/UX | Browser | CUSTOMER |

**Preconditions:** phases 4–6 done for CUST-A.
**Test data:** CUST-A's movements this Bangkok month.

| # | Step | Expected result |
| --- | --- | --- |
| 1 | Open the Overview | Cards **Balance** (with **Refresh**, Available balance, Reserved, Status, "View wallet details"), **This month**, **Activity**, **Latest transactions** (5 items and "See all transactions") |
| 2 | Check **This month** | Money in = deposits + transfers received (200,000.00 + 2.00 + any later ones); Money out = withdrawals + transfers sent (50,000.00 + 100,000.00) |
| 3 | Check **Activity** | Grouped columns for the last 6 Bangkok months; only this month has bars |

**Final expected result:** the summary agrees with the history, however long it is: the figures are the server's exact monthly totals, never "at least" or "Not covered" (PI-08, resolved in PR 17).

| Actual result | Status | Notes / Bug ID |
| --- | --- | --- |
|  | Not Tested | PI-08 |

### TC-WAL-006 · Overview after the run (CUST-B)

| Module | Priority | Test type | Execution | Required role |
| --- | --- | --- | --- | --- |
| Wallet | P2 | Data consistency | Browser | CUSTOMER |

**Preconditions:** phases 4–7 done.
**Test data:** none.

| # | Step | Expected result |
| --- | --- | --- |
| 1 | As CUST-B, open the Overview | Balance matches My Wallet; Latest transactions lists the newest five posted items |
| 2 | Check that the rejected H-B3 and H-B4 are not in **Latest transactions** | Not listed (no money moved) |

**Final expected result:** the Overview reflects only posted movements.

| Actual result | Status | Notes / Bug ID |
| --- | --- | --- |
|  | Not Tested |  |

## Coverage summary

| # | Feature (brief item) | Browser cases | API / DB / Log cases |
| --- | --- | --- | --- |
| 1 | Registration and email verification | TC-AUTH-001 … 011, TC-AUTH-013 | TC-AUTH-012, TC-VAL-010 |
| 2 | Login, logout and sessions | TC-SES-001 … 013, TC-AUTH-011 | TC-SES-014, TC-RBAC-005 |
| 3 | Forgot password, reset and password history | TC-PWD-001 … 006, TC-PWD-009 | — |
| 4 | Change password | TC-PWD-007, TC-PWD-008 | — |
| 5 | Customer profile | TC-PRF-001 … 004 | TC-PRF-005 |
| 6 | KYC application and compliance approval/rejection | TC-KYC-001 … 006, TC-KYC-008 … 015 | TC-KYC-007 |
| 7 | Wallet creation and status | TC-KYC-010, TC-WAL-001 … 006 | TC-WAL-001 (API steps) |
| 8 | Deposit | TC-DEP-001 … 010 | TC-VAL-001 … 007, TC-IDM-001 … 003 |
| 9 | Withdrawal | TC-WDR-001 … 006 | TC-IDM-005 |
| 10 | Customer-to-customer transfer | TC-TRF-001 … 012, TC-RSK-001 … 004, TC-TXN-004 … 006 | TC-RSK-006, TC-VAL-009, TC-IDM-004 |
| 11 | Transfer review and decision | TC-REV-001 … 010 | TC-REV-004 (API step) |
| 12 | Risk scoring and blocked transactions | TC-RSK-001 … 005, TC-REV-002, TC-TRF-010 | TC-DATA-003 |
| 13 | Compliance investigations | TC-INV-001 … 004 | TC-INV-005 |
| 14 | Admin wallet management and customer search | TC-ADM-001 … 007 | TC-DATA-008 |
| 15 | Freeze and unfreeze | TC-FRZ-001 … 003, TC-FRZ-005 … 008, TC-REV-007 | TC-FRZ-002 (API steps), TC-FRZ-004 |
| 16 | Audit logs and role-based visibility | TC-AUD-001 … 004, TC-AUD-006 … 008, TC-SES-007, TC-STF-002 | TC-AUD-005, TC-DATA-008, TC-STF-004 |
| 17 | Idempotency and duplicate prevention | TC-DEP-008, TC-IDM-006, TC-REV-004, TC-AUD-007, TC-KYC-011 | TC-IDM-001 … 005, TC-IDM-007, TC-FRZ-004, TC-INV-005, TC-KYC-007 |
| 18 | Validation and error handling | TC-AUTH-006, TC-AUTH-008, TC-PRF-002, TC-KYC-002, TC-KYC-012, TC-DEP-002, TC-DEP-006, TC-TRF-001, TC-TRF-007, TC-ADM-005, TC-FRZ-006, TC-INV-003, TC-AUD-006, TC-UX-004, TC-UX-007, TC-TXN-008 | TC-VAL-001 … 011, TC-TXN-009 |
| 19 | Role-based access control | TC-RBAC-001 … 003, TC-RBAC-008, TC-AUD-008 | TC-RBAC-004 … 007, TC-RBAC-009, TC-STF-004, TC-SES-014 |
| 20 | UI/UX, responsive design and keyboard interactions | TC-UX-001 … 010, TC-SES-012, TC-DEP-007, TC-DEP-009, TC-FRZ-008 | — |
| 21 | Transaction history, movement detail (PR 15), filters and monthly totals (PR 17) | TC-TXN-001 … 008, TC-UX-010 | TC-TXN-009, TC-RBAC-007 |
| 22 | Staff dashboard, with the ADMIN figures (PR 18) | TC-STF-001 … 003, TC-SES-002, TC-SES-003 | TC-STF-003 (DB steps), TC-STF-004 |
| 23 | Data consistency (ledger, balances, outbox, logs) | TC-DEP-008, TC-STF-003 | TC-DATA-001 … 009 |
| 24 | API contract document (PR 19) | — | TC-ENV-003, TC-SES-014, TC-VAL-011 |
| — | Environment | TC-ENV-001 | TC-ENV-002, TC-ENV-003 |

### Cases by priority and execution type

Counted from the case headers above (196 cases). A case with both browser and API or DB steps is counted under the first execution type in its header. Recount after editing a case.

| Priority | Browser | API | DB | Log | Total |
| --- | --- | --- | --- | --- | --- |
| P0 | 52 | 10 | 4 | 1 | 67 |
| P1 | 51 | 16 | 3 | 1 | 71 |
| P2 | 51 | 7 | 0 | 0 | 58 |
| Total | 154 | 33 | 7 | 2 | 196 |

### Not covered by manual cases

| Item | Why | Covered by |
| --- | --- | --- |
| A reviewer who is a party to the transfer; a compliance officer deciding their own KYC | staff accounts are never customers (PI-09) | backend integration tests (for example `RiskReviewServiceIT`, `KycReviewFlowIT`) |
| Concurrent transfers from two sessions in the same millisecond | not reproducible by hand | Testcontainers concurrency tests (`TransferConcurrencyIT`, `IdempotencyConcurrencyIT`, `KycApprovalConcurrencyIT`) |
| Multi-instance rate limiting | out of MVP scope (MVP-ADR-06) | — |
| A wallet in status CLOSED | no screen or endpoint closes a wallet in the MVP | — |
