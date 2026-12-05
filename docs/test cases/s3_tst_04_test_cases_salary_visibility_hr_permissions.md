# Test Cases: S3-TST-04 - Salary Visibility & HR Permissions (#127)

**Task ID:** S3-TST-04  
**Assignee:** Julienne Baltazar, Tester  
**Dependencies:** S3-DEV-08, S3-DEV-09  

---

## Functional Acceptance Criteria & Guardrails Coverage
- **Requirement 1:** Log in as a user with `HR View` rights but WITHOUT `View Job History`; confirm timeline and salary are hidden in the UI AND absent from raw API JSON responses (DevTools/Postman check).
- **Requirement 2:** Verify users lacking `HR Add`, `Edit`, or `Delete` rights cannot trigger mutations via UI buttons or direct API calls (`403 Forbidden`).
- **Requirement 3:** Verify toggling `View Job History` in the Rights Dialog immediately grants/revokes access.
- **Technical Guardrail:** Inspect raw network payloads—do not rely solely on visual UI checks for salary redaction.

---

## Detailed Test Cases

### TC-S3-04-01: Salary & Job History Redaction in UI and Raw API Payloads
- **Preconditions:** Test account `hr_viewer@lovelace.com` has `HR View = true` and `View Job History = false`. Target employee has existing salary and job history records.
- **Step-by-Step Instructions:**
  1. Log in as `hr_viewer@lovelace.com`.
  2. Open Browser DevTools (`F12`) and switch to the **Network** tab (filter by `Fetch/XHR`).
  3. Navigate to the **Employee Directory** and inspect the `GET /employees` JSON response.
  4. Click on an employee's profile page and inspect the UI as well as the `GET /employees/:id` and `GET /job-history` network responses.
- **Expected Output:**
  - Step 3: Salary fields are `null`, omitted, or redacted in the directory API JSON payload.
  - Step 4: In the UI, the salary value and Job History timeline section are hidden/not rendered. In the raw API JSON responses, `salary` is completely absent/redacted and job history endpoints return empty/redacted payloads or `403 Forbidden` (no sensitive salary figures leaked in network traffic).

---

### TC-S3-04-02: Enforce Missing `HR Add` Permission (UI & Direct API `403`)
- **Preconditions:** Test account has `HR View = true`, `View Job History = true`, `HR Add = false`.
- **Step-by-Step Instructions:**
  1. Log in as the test user and navigate to the **Employee Directory** and an **Employee Profile**.
  2. Check the UI for **Add Employee** and **Add Job History** buttons.
  3. Copy the user's valid JWT/session token from DevTools.
  4. Using Postman or `cURL`, send a `POST` request to create a new employee and another `POST` request to create a job history entry.
- **Expected Output:**
  - Step 2: **Add Employee** and **Add Job History** buttons are hidden or disabled in the UI.
  - Step 4: Both direct API `POST` requests fail with HTTP `403 Forbidden` and no database records are created.

---

### TC-S3-04-03: Enforce Missing `HR Edit` Permission (UI & Direct API `403`)
- **Preconditions:** Test account has `HR View = true`, `View Job History = true`, `HR Edit = false`.
- **Step-by-Step Instructions:**
  1. Log in as the test user and open an existing employee's profile.
  2. Check the UI for **Edit Employee** or **Edit Job History** buttons.
  3. Using Postman or `cURL` with the user's auth token, send a `PUT`/`PATCH` request to modify an employee's details or job history record.
- **Expected Output:**
  - Step 2: All Edit controls are hidden or disabled in the UI.
  - Step 3: Direct API `PUT`/`PATCH` requests fail with HTTP `403 Forbidden` and existing records remain unchanged.

---

### TC-S3-04-04: Enforce Missing `HR Delete` Permission (UI & Direct API `403`)
- **Preconditions:** Test account has `HR View = true`, `View Job History = true`, `HR Delete = false`.
- **Step-by-Step Instructions:**
  1. Log in as the test user and open an existing employee's profile and Job History timeline.
  2. Check the UI for **Delete Employee** or **Delete Job History** buttons.
  3. Using Postman or `cURL` with the user's auth token, send a `DELETE` request to delete an employee and a job history record.
- **Expected Output:**
  - Step 2: All Delete buttons/icons are hidden or disabled in the UI.
  - Step 3: Direct API `DELETE` requests fail with HTTP `403 Forbidden` and no records are deleted.

---

### TC-S3-04-05: Immediate Access Grant/Revoke via `View Job History` Toggle
- **Preconditions:** Browser Session A logged in as Admin; Browser Session B (Incognito) logged in as `hr_viewer@lovelace.com` (`HR View = true`, `View Job History = false`).
- **Step-by-Step Instructions:**
  1. In Session A (Admin), open **User Management -> Rights Dialog** for `hr_viewer@lovelace.com`.
  2. Toggle **View Job History** to **ON** and save.
  3. In Session B (`hr_viewer`), refresh the employee profile page and inspect both the UI and DevTools Network JSON response.
  4. Return to Session A (Admin), open Rights Dialog, toggle **View Job History** to **OFF**, and save.
  5. In Session B, refresh the employee profile page again and inspect UI and Network payload.
- **Expected Output:**
  - Step 3: Salary and Job History timeline immediately become visible in the UI and present in the raw API JSON payload without requiring a server restart.
  - Step 5: Salary and Job History timeline immediately disappear from the UI and are stripped from the raw API JSON payload.