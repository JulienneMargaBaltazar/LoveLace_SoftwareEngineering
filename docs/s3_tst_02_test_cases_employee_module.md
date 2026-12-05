# Test Cases: S3-TST-02 - Employee Module (#124)

**Task ID:** S3-TST-02  
**Assignee:** Julienne Baltazar, Tester  
**Dependencies:** S3-DEV-03, S3-DEV-04  

---

## Functional Acceptance Criteria & Guardrails Coverage
- **Requirement 1:** Search by `empno`/name, filtering by department/job/status, and pagination behavior.
- **Requirement 2:** Linking and unlinking an `app_user` account to an employee, and confirming duplicate linking of the same employee is blocked.
- **Technical Guardrail:** `audit_log` entries are created for all employee create and edit actions.

---

## Detailed Test Cases

### TC-S3-02-01: Search Employee by `empno` and Name
- **Preconditions:** Logged in as a user with `HR View` permission. Multiple employee records exist in the database (e.g., `empno: EMP-001`, Name: `Juan Dela Cruz`).
- **Step-by-Step Instructions:**
  1. Navigate to the **Employee Directory** page.
  2. Locate the search input field and enter a valid, exact employee number (e.g., `EMP-001`).
  3. Trigger the search (press Enter or click Search).
  4. Observe the filtered table results.
  5. Clear the search input field and verify the full directory list resets.
  6. Enter a partial first or last name (e.g., `Dela Cruz`) into the search input field and submit.
  7. Enter a non-existent keyword (e.g., `ZZZZZ999`) and submit.
- **Expected Output:**
  - Step 3–4: Only the employee matching `EMP-001` is displayed in the table.
  - Step 5: Clearing the search restores the default unfiltered directory list.
  - Step 6: All employees whose first or last name contains `Dela Cruz` (case-insensitive) are displayed.
  - Step 7: An empty state message (e.g., *"No employees found"*) is displayed without console or server errors.

---

### TC-S3-02-02: Filter Employee Directory by Department, Job, and Status
- **Preconditions:** Employees exist across different departments (e.g., IT, HR), job titles (e.g., Developer, Tester), and statuses (`Active`, `Separated`).
- **Step-by-Step Instructions:**
  1. Navigate to the **Employee Directory** page.
  2. Open the **Department** filter dropdown and select `IT`.
  3. Open the **Job** filter dropdown and select `Developer`.
  4. Open the **Status** filter dropdown and select `Active`.
  5. Observe the resulting list of employees.
  6. Reset all filters back to "All".
- **Expected Output:**
  - Steps 2–4: Each filter dynamically narrows down the table rows using `AND` logic.
  - Step 5: Only employees who belong to `IT`, hold the job `Developer`, AND have status `Active` are shown.
  - Step 6: Resetting filters displays all employees again.

---

### TC-S3-02-03: Employee Directory Pagination Behavior
- **Preconditions:** Total number of employee records in the database exceeds the default page size (e.g., >10 or >20 records).
- **Step-by-Step Instructions:**
  1. Navigate to the **Employee Directory** page and note the records displayed on Page 1.
  2. Click the **Next** button (or Page `2`) in the pagination controls.
  3. Verify that the records on Page 2 do not overlap with Page 1.
  4. Apply a filter (e.g., `Status: Active`) while on Page 2.
  5. Navigate through pages of the filtered result set.
- **Expected Output:**
  - Step 2–3: Page 2 loads smoothly with the next sequential batch of records, and page indicator updates to Page 2.
  - Step 4: Applying a filter resets pagination back to Page 1 to prevent empty out-of-bounds views.
  - Step 5: Navigating pages preserves the active filter criteria and search query.

---

### TC-S3-02-04: Create Employee & Verify `audit_log` Entry
- **Preconditions:** Logged in as a user with `HR Add` permission.
- **Step-by-Step Instructions:**
  1. Navigate to the **Employee Directory** and click **Add Employee**.
  2. Fill in all required fields (`empno`, First Name, Last Name, Email, `hire_date`, Department, Job, Initial Salary).
  3. Click **Save / Submit**.
  4. Locate the newly created employee in the Employee Directory.
  5. Open the database/SQL editor (or Audit Log viewer) and query the `audit_log` table for the latest entry matching the new employee's ID/record.
- **Expected Output:**
  - Step 3: Success notification appears, modal/form closes, and API returns HTTP `201 Created`.
  - Step 4: New employee appears in the directory with accurate details.
  - Step 5: A new row exists in `audit_log` with action type `INSERT` (or `CREATE`), accurate timestamp, actor user ID, and JSON payload/details of the created employee.

---

### TC-S3-02-05: Edit Employee & Verify `audit_log` Entry
- **Preconditions:** Logged in as a user with `HR Edit` permission; an existing employee record is available.
- **Step-by-Step Instructions:**
  1. Open an existing employee's profile from the directory and click **Edit**.
  2. Modify non-history profile fields (e.g., update Phone Number or Address).
  3. Click **Save Changes**.
  4. Refresh the employee profile page to verify persistence.
  5. Query the `audit_log` table for the latest entry on this employee record.
- **Expected Output:**
  - Step 3–4: Success toast notification displays, API returns HTTP `200 OK`, and updated fields persist after page refresh.
  - Step 5: A new row exists in `audit_log` with action type `UPDATE` (or `EDIT`), logging the actor user ID, timestamp, and updated field values.

---

### TC-S3-02-06: Link and Unlink `app_user` Account to Employee
- **Preconditions:** An active employee record (`EMP-010`) with no linked user account exists, and an `app_user` (`user_test@lovelace.com`) with `empno = NULL` exists.
- **Step-by-Step Instructions:**
  1. Navigate to the user linking interface (via Employee Profile or User Management).
  2. Select employee `EMP-010` and link `user_test@lovelace.com` to it, then click **Save**.
  3. Verify in the UI and `app_user` database table that `app_user.empno` is set to `EMP-010`.
  4. Click **Unlink** on `EMP-010` / `user_test@lovelace.com` and confirm the action.
  5. Check both the Employee Directory and User Management list.
- **Expected Output:**
  - Step 2–3: Linking succeeds; UI displays the linked username on the employee profile, and `app_user.empno` in the database equals `EMP-010`.
  - Step 4–5: Unlinking sets `app_user.empno` back to `NULL`. Both the employee record and `app_user` account remain intact and active.

---

### TC-S3-02-07: Block Duplicate `app_user` Linking to Same Employee
- **Preconditions:** Employee `EMP-010` is already linked to `user_A@lovelace.com`. Another unlinked account `user_B@lovelace.com` exists.
- **Step-by-Step Instructions:**
  1. Open the linking dropdown/dialog for `user_B@lovelace.com`.
  2. Check if `EMP-010` is selectable in the employee dropdown.
  3. If selectable (or via direct API `PATCH`/`POST` call), attempt to assign `EMP-010` to `user_B@lovelace.com`.
  4. Similarly, attempt to link `user_A@lovelace.com` to a second employee (`EMP-011`).
- **Expected Output:**
  - Step 2–3: Already-linked employees are either excluded from selection or rejected on submit with HTTP `400 Bad Request` / `409 Conflict` and a clear error message (e.g., *"Employee is already linked to another user account"*).
  - Step 4: One-to-one mapping is strictly enforced; `user_A@lovelace.com` remains exclusively linked to `EMP-010`.