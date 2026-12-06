# Test Cases: S3-TST-01 - Department and Job (#123)

**Task ID:** S3-TST-01  
**Assignee:** Julienne Baltazar, Tester  
**Dependencies:** S3-DEV-01, S3-DEV-02  

---

## Functional Acceptance Criteria & Guardrails Coverage
- **Requirement 1:** Verify create, edit, search, duplicate code rejection (`409 Conflict`), and empty-field validation (`400 Bad Request`).
- **Requirement 2:** Verify deleting a department or job assigned to an active employee is blocked with a clear error message, while unreferenced records soft-delete and restore cleanly.
- **Technical Guardrail:** Include both UI form checks and direct API payload checks.

---

## Detailed Test Cases

### TC-S3-01-01: Create Department & Job (UI & API)
- **Preconditions:** Logged in as a user with `HR Add` (or Department/Job Admin) permission. Department code `DEPT-QA` and Job code `JOB-QAE` do not yet exist.
- **Step-by-Step Instructions:**
  1. Navigate to the **Departments** management page and click **Add Department**.
  2. Enter valid values (e.g., Code: `DEPT-QA`, Name: `Quality Assurance`, Description: `Software QA Team`) and click **Save**.
  3. Inspect the UI list and the DevTools Network `POST /departments` response payload.
  4. Navigate to the **Jobs** management page and click **Add Job**.
  5. Enter valid values (e.g., Code: `JOB-QAE`, Title: `QA Engineer`, Description: `Automated & Manual Testing`) and click **Save**.
  6. Inspect the UI list and the DevTools Network `POST /jobs` response payload.
- **Expected Output:**
  - Steps 2–3: API returns HTTP `201 Created` with the created department JSON object, and `DEPT-QA` appears immediately in the Departments list.
  - Steps 5–6: API returns HTTP `201 Created` with the created job JSON object, and `JOB-QAE` appears immediately in the Jobs list.

---

### TC-S3-01-02: Edit Department & Job Details
- **Preconditions:** Logged in with `HR Edit` permission. Department `DEPT-QA` and Job `JOB-QAE` exist.
- **Step-by-Step Instructions:**
  1. Open `DEPT-QA` in the Departments list and click **Edit**.
  2. Update the Name to `Quality Assurance & Testing` and save.
  3. Refresh the page and verify persistence.
  4. Open `JOB-QAE` in the Jobs list, click **Edit**, update the Title to `Senior QA Engineer`, and save.
  5. Refresh the page and inspect the `PUT`/`PATCH` API response payloads.
- **Expected Output:**
  - Steps 2–3: API returns HTTP `200 OK`, and the updated department name persists after refresh.
  - Steps 4–5: API returns HTTP `200 OK`, and the updated job title persists after refresh.

---

### TC-S3-01-03: Search Departments and Jobs
- **Preconditions:** Multiple departments and jobs exist in the system.
- **Step-by-Step Instructions:**
  1. Navigate to the **Departments** page and enter a partial code (`QA`) or name (`Assurance`) in the search bar.
  2. Clear the search bar and enter a non-existent string (`XYZ-999`).
  3. Repeat Steps 1 and 2 on the **Jobs** page using a valid job code/title and an invalid keyword.
- **Expected Output:**
  - Step 1 & Step 3 (valid): Only matching departments/jobs are filtered and displayed in the table.
  - Step 2 & Step 3 (invalid): An empty state message (e.g., *"No records found"*) is shown with no errors.

---

### TC-S3-01-04: Reject Duplicate Department & Job Codes (`409 Conflict`)
- **Preconditions:** Department code `DEPT-QA` and Job code `JOB-QAE` already exist in the database.
- **Step-by-Step Instructions:**
  1. Open **Add Department** in the UI, enter Code `DEPT-QA` (also test lowercase `dept-qa` for case-insensitivity) with a different name, and submit.
  2. Send a direct `POST /departments` API request via Postman/`cURL` with `{"code": "DEPT-QA", "name": "Duplicate Dept"}`.
  3. Open **Add Job** in the UI, enter Code `JOB-QAE` with a different title, and submit.
  4. Send a direct `POST /jobs` API request via Postman/`cURL` with `{"code": "JOB-QAE", "title": "Duplicate Job"}`.
- **Expected Output:**
  - Steps 1–4: Both UI submissions and direct API calls are rejected with HTTP `409 Conflict` and a descriptive error message (e.g., *"Department/Job code already exists"*). No duplicate records are created.

---

### TC-S3-01-05: Empty-Field Validation on Department & Job (`400 Bad Request`)
- **Preconditions:** Logged in with `HR Add` / `HR Edit` rights; Postman or `cURL` ready for direct API payload testing.
- **Step-by-Step Instructions:**
  1. Open the **Add Department** UI form, leave required fields (`code`, `name`) blank or enter whitespace-only strings (`"   "`), and click **Save**.
  2. Send a direct `POST /departments` API request with an empty/missing payload (`{"code": "", "name": ""}`).
  3. Open the **Add Job** UI form, leave required fields (`code`, `title`) blank or whitespace-only, and click **Save**.
  4. Send a direct `POST /jobs` API request with an empty/missing payload (`{"code": "", "title": ""}`).
- **Expected Output:**
  - Steps 1 & 3: UI displays inline field validation errors and prevents submission.
  - Steps 2 & 4: Backend rejects the malformed payloads with HTTP `400 Bad Request` and validation error details.

---

### TC-S3-01-06: Block Deletion of Department/Job Assigned to Active Employee
- **Preconditions:** Logged in with `HR Delete` permission. Active employee `EMP-001` is currently assigned to Department `DEPT-IT` and Job `JOB-DEV`.
- **Step-by-Step Instructions:**
  1. Navigate to **Departments**, locate `DEPT-IT`, and click **Delete**.
  2. Also send a direct `DELETE /departments/:id` API request for `DEPT-IT` via Postman/`cURL`.
  3. Navigate to **Jobs**, locate `JOB-DEV`, and click **Delete**.
  4. Also send a direct `DELETE /jobs/:id` API request for `JOB-DEV` via Postman/`cURL`.
- **Expected Output:**
  - Steps 1–2: Deletion is blocked; UI displays a clear error message (e.g., *"Cannot delete department because it is currently assigned to active employees"*), API returns HTTP `409 Conflict` or `400 Bad Request`, and `DEPT-IT` remains active (`deleted_at IS NULL`).
  - Steps 3–4: Deletion is blocked with a clear error message in the UI and an error status (`409`/`400`) in the API; `JOB-DEV` remains active.

---

### TC-S3-01-07: Soft-Delete and Restore Unreferenced Department & Job
- **Preconditions:** Logged in with `HR Delete` / `HR Edit` permissions. Department `DEPT-UNUSED` and Job `JOB-UNUSED` have zero active employees assigned to them.
- **Step-by-Step Instructions:**
  1. Navigate to **Departments**, locate `DEPT-UNUSED`, and click **Delete** (confirm prompt).
  2. Verify `DEPT-UNUSED` disappears from the active departments list and check the database/API payload to confirm `deleted_at` is populated.
  3. Toggle **Show Deleted / Archived** and click **Restore** on `DEPT-UNUSED`.
  4. Verify `DEPT-UNUSED` returns to the active list and can be assigned to an employee.
  5. Repeat Steps 1–4 for `JOB-UNUSED` on the **Jobs** management page.
- **Expected Output:**
  - Steps 1–2 & 5: Unreferenced records soft-delete cleanly (`deleted_at IS NOT NULL`) with HTTP `200 OK` / `204 No Content` and are hidden from active dropdowns/lists.
  - Steps 3–4 & 5: Restoring sets `deleted_at = NULL` and returns both `DEPT-UNUSED` and `JOB-UNUSED` to active status cleanly.
