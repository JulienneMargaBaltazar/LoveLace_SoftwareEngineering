# Test Cases: S3-TST-07 - Employee Separation Date, Soft Delete/Restore & DB Backup/Restore (#130)

**Task ID:** S3-TST-07  
**Assignees:** Julienne Baltazar (Tester), Jasmin Bautista (DBA)  
**Dependencies:** S3-DEV-05, S3-DBA-06  

---

## Functional Acceptance Criteria & Guardrails Coverage
- **Requirement 1:** Setting `separation_date < hire_date` is rejected, and valid separation dates update employee status accurately without erasing job history.
- **Requirement 2:** Execute the DBA backup script, perform test mutations, run the restore script, and verify full data recovery.
- **Technical Guardrail:** Confirm restored databases preserve all foreign keys, views, and `audit_log` triggers.

---

## Detailed Test Cases

### TC-S3-07-01: Reject Invalid Separation Date (`separation_date < hire_date`)
- **Preconditions:** Logged in with `HR Edit` permission. Active employee `EMP-005` exists with `hire_date = 2026-03-15`.
- **Step-by-Step Instructions:**
  1. Open `EMP-005`'s profile and click **Edit** (or open the Separation workflow).
  2. Set `separation_date` to `2026-03-14` (one day before `hire_date`).
  3. Attempt to save the changes (also test via direct API `PUT`/`PATCH` call if the UI datepicker disables earlier dates).
  4. Inspect the HTTP status, error message, and employee's current status.
- **Expected Output:**
  - Step 3–4: System rejects the update with HTTP `400 Bad Request` and displays a clear validation message (e.g., *"Separation date cannot be earlier than hire date"*). Employee's status remains `Active` and `separation_date` remains `NULL`.

---

### TC-S3-07-02: Valid Separation Date Updates Status & Preserves Job History
- **Preconditions:** Active employee `EMP-005` (`hire_date = 2026-03-15`) has multiple job history entries.
- **Step-by-Step Instructions:**
  1. Open `EMP-005`'s profile and set `separation_date = 2026-12-01` (valid date `>= hire_date`).
  2. Save the changes and refresh the Employee Directory.
  3. Filter the Employee Directory by `Status: Separated` (or `Inactive`).
  4. Open `EMP-005`'s profile and inspect the **Job History** timeline.
- **Expected Output:**
  - Steps 2–3: Employee status automatically updates to `Separated` (or `Inactive`) and appears under the Separated status filter.
  - Step 4: All historical job, department, and salary entries in the Job History timeline remain completely intact and readable.

---

### TC-S3-07-03: Employee Soft-Delete and Restore Edge Cases
- **Preconditions:** Logged in with `HR Delete` / `HR Edit` permissions. Employee `EMP-006` exists with associated job history records and a linked `app_user` account.
- **Step-by-Step Instructions:**
  1. Navigate to `EMP-006`'s profile and execute **Soft Delete**.
  2. Search for `EMP-006` in the default active Employee Directory.
  3. Query the database to confirm `deleted_at` is populated on `employee`, while child `job_history` rows are not hard-deleted.
  4. Toggle "Show Deleted" (or open Deleted Employees view) and click **Restore** on `EMP-006`.
  5. Open `EMP-006`'s restored profile and inspect their details and Job History timeline.
- **Expected Output:**
  - Steps 1–3: `EMP-006` is excluded from default active searches (`deleted_at IS NOT NULL`), and no foreign key errors or cascading hard-deletes occur.
  - Steps 4–5: `EMP-006` is restored (`deleted_at = NULL`) and reappears in the active directory with all personal details and job history records intact.

---

### TC-S3-07-04: End-to-End Database Backup & Restore Smoke Test
- **Preconditions:** Staging/test database is populated with baseline Sprint 1–3 records (users, customers, products, employees, job history, audit logs). DBA backup and restore scripts (`S3-DBA-06`) are accessible.
- **Step-by-Step Instructions:**
  1. Record baseline row counts across core tables (`app_user`, `customer`, `product`, `employee`, `job_history`, `audit_log`) and note specific sample records.
  2. Execute the DBA backup script and verify a non-empty backup file/dump is generated without errors.
  3. Perform deliberate test mutations on the live database:
     - Create a new employee (`EMP-TEMP-99`).
     - Modify an existing employee's salary/department.
     - Soft-delete or hard-delete a test record.
  4. Execute the DBA restore script using the backup artifact from Step 2.
  5. Query the restored database for row counts and sample records.
- **Expected Output:**
  - Step 2: Backup script completes with exit code `0` and produces a valid backup artifact.
  - Step 4: Restore script completes cleanly with exit code `0` and zero SQL errors.
  - Step 5: `EMP-TEMP-99` no longer exists, modified/deleted records are restored to their exact pre-mutation values, and all baseline row counts match 100%.

---

### TC-S3-07-05: Post-Restore Schema Integrity (Foreign Keys, Views & `audit_log` Triggers)
- **Preconditions:** Database has just been restored in `TC-S3-07-04`.
- **Step-by-Step Instructions:**
  1. Run a schema inspection query (e.g., querying `information_schema.table_constraints`, `information_schema.views`, and `information_schema.triggers`) on the restored database.
  2. Attempt to insert a `job_history` record referencing a non-existent `empno` (to test Foreign Key enforcement).
  3. Query all application database views (e.g., current employee/pricing views) to confirm they execute without error.
  4. Perform a new employee insert or update action through the application UI/API and inspect the `audit_log` table.
- **Expected Output:**
  - Step 1: All expected Foreign Key constraints, database views, and trigger definitions are present.
  - Step 2: Insert fails with a Foreign Key violation error (`23503`), proving referential integrity is enforced.
  - Step 3: All database views return accurate results without missing relation errors.
  - Step 4: The `audit_log` trigger fires automatically and records a new entry for the post-restore mutation.