# Test Cases: S3-TST-03 - Job History Tests (#125)

**Task ID:** S3-TST-03  
**Assignee:** Julienne Baltazar, Tester  
**Dependencies:** S3-DEV-06, S3-DEV-07  

---

## Functional Acceptance Criteria & Guardrails Coverage
- **Requirement 1:** Adding past, today, and future-dated promotions/transfers updates the employee's current job/department/salary only when `effective_date <= CURRENT_DATE`.
- **Requirement 2:** Duplicate `effective_date` for the same employee returns `409 Conflict` and `salary <= 0` returns `400 Bad Request`.
- **Requirement 3:** Deleting the current job history entry cleanly reverts the employee's current assignment to the previous effective record.
- **Technical Guardrail:** Decimal salary precision is preserved without rounding errors.

---

## Detailed Test Cases

### TC-S3-03-01: Add Job History with Today's Date (`effective_date == CURRENT_DATE`)
- **Preconditions:** Logged in with `HR Add` and `View Job History` rights. Employee `EMP-002` currently holds Job `Junior Dev`, Department `IT`, Salary `30000.00` (hired last month).
- **Step-by-Step Instructions:**
  1. Open `EMP-002`'s profile and navigate to the **Job History** section.
  2. Click **Add Job History / Promotion**.
  3. Enter `effective_date` = today's date (`CURRENT_DATE`), Job = `Mid Developer`, Department = `Engineering`, Salary = `45000.00`.
  4. Click **Save**.
  5. Inspect the Job History timeline and the Employee Profile header/summary card.
- **Expected Output:**
  - Step 4: Record saves with HTTP `201 Created`.
  - Step 5: The new entry appears at the top of the timeline, AND the employee's current summary immediately updates to Job: `Mid Developer`, Department: `Engineering`, Salary: `45,000.00`.

---

### TC-S3-03-02: Add Past-Dated Job History (`effective_date < CURRENT_DATE`)
- **Preconditions:** Employee `EMP-002` has a hire record on `2026-01-01` (`Salary: 30000.00`) and a current record on `CURRENT_DATE` (`Salary: 45000.00`).
- **Step-by-Step Instructions:**
  1. Click **Add Job History** on `EMP-002`'s profile.
  2. Enter `effective_date` = `2026-06-15` (between hire date and today), Job = `Associate Dev`, Department = `IT`, Salary = `36000.00`.
  3. Click **Save**.
  4. Inspect the timeline order and the employee's current summary header.
- **Expected Output:**
  - Step 3–4: The backdated entry is inserted chronologically between `2026-01-01` and `CURRENT_DATE`. Because `CURRENT_DATE` is still the most recent record with `effective_date <= CURRENT_DATE`, the employee's current summary **remains** `Mid Developer` / `45,000.00`.

---

### TC-S3-03-03: Add Future-Dated Job History (`effective_date > CURRENT_DATE`)
- **Preconditions:** Employee `EMP-002` has current active assignment `Mid Developer` / `45,000.00` effective `CURRENT_DATE`.
- **Step-by-Step Instructions:**
  1. Click **Add Job History** on `EMP-002`'s profile.
  2. Enter `effective_date` = a future date (e.g., 30 days from today), Job = `Senior Developer`, Department = `Engineering`, Salary = `65000.00`.
  3. Click **Save**.
  4. Refresh the page and inspect both the Job History timeline and the Employee Profile current summary.
- **Expected Output:**
  - Step 3–4: The future record appears on the timeline (marked as upcoming/scheduled), while the employee's current active assignment **does not change** (remains `Mid Developer` / `45,000.00`).

---

### TC-S3-03-04: Reject Duplicate Effective Date (`409 Conflict`)
- **Preconditions:** Employee `EMP-002` already has a job history record with `effective_date = 2026-06-15`.
- **Step-by-Step Instructions:**
  1. Open DevTools Network tab (or Postman).
  2. Attempt to add a new job history record for `EMP-002` with `effective_date = 2026-06-15` and any valid job/salary.
  3. Submit the form and inspect the HTTP response status and UI message.
- **Expected Output:**
  - Step 3: Backend rejects the duplicate date with HTTP `409 Conflict`. UI displays a clear error message (e.g., *"A job history record already exists for this effective date"*), and no duplicate row is created.

---

### TC-S3-03-05: Validate Salary Must Be Positive (`400 Bad Request`)
- **Preconditions:** Logged in with `HR Add` permission; employee `EMP-002` is open.
- **Step-by-Step Instructions:**
  1. Open **Add Job History** and fill in valid date, job, and department.
  2. Enter `0` in the Salary field and submit (also test via direct API `POST` if frontend blocks input).
  3. Enter `-2500.50` in the Salary field and submit (also test via direct API `POST`).
- **Expected Output:**
  - Steps 2 & 3: Both zero and negative salary submissions are blocked. API returns HTTP `400 Bad Request` with a validation error indicating salary must be greater than `0`.

---

### TC-S3-03-06: Deleting Current Job History Entry Reverts Employee Assignment
- **Preconditions:** Logged in with `HR Delete` permission. Employee `EMP-002` has Record A (`2026-06-15`, `Associate Dev`, `36000.00`) and current Record B (`CURRENT_DATE`, `Mid Developer`, `45000.00`).
- **Step-by-Step Instructions:**
  1. Navigate to `EMP-002`'s Job History timeline.
  2. Click **Delete** on Record B (the current effective record) and confirm deletion.
  3. Inspect the Employee Profile summary header and the `employee` database table.
- **Expected Output:**
  - Step 2–3: Record B is removed from the timeline, and the employee's current job, department, and salary automatically revert to Record A (`Associate Dev`, `IT`, `36,000.00`).

---

### TC-S3-03-07: Preserve Decimal Salary Precision Without Rounding
- **Preconditions:** Logged in with `HR Add` / `HR Edit` rights.
- **Step-by-Step Instructions:**
  1. Add a job history entry with a precise decimal salary containing cents, such as `58492.79`.
  2. Inspect the displayed salary in the Job History timeline and Employee Summary UI.
  3. Inspect the raw JSON response in DevTools Network tab.
  4. Query the `job_history` and `employee` tables directly in PostgreSQL/Supabase.
- **Expected Output:**
  - Steps 2–4: UI displays `58,492.79`, API JSON returns `58492.79` (or `"58492.79"`), and the database stores exact `NUMERIC/DECIMAL` value `58492.79` with zero floating-point drift or rounding to `58493`.