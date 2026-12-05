# Test Cases: S4-TST-03 - Report Tests (#164)

**Task ID:** S4-TST-03  
**Assignee:** Julienne Baltazar, Tester  
**Dependencies:** S4-DEV-04, S4-DEV-05  

---

## Functional Acceptance Criteria & Guardrails Coverage
- **Requirement 1:** Cross-check output of all 7 reports against raw database queries for accuracy (including Top N limits and date boundaries).
- **Requirement 2:** Test per-report permission toggles in Rights Dialog—confirming unauthorized users see no access and receive `403 Forbidden` via direct API calls.
- **Requirement 3:** Verify `Print / Save as PDF` output for every report renders cleanly without clipped columns or navigation chrome.
- **Technical Guardrail:** Soft-deleted sales/customers/products are handled consistently according to each report's specification.

---

## Detailed Test Cases

### TC-S4-03-01: Data Accuracy Cross-Check Across All 7 Reports (Date Boundaries & Top N)
- **Preconditions:** Test dataset includes sales, payments, customers, products, and employees across multiple dates (including exact start/end boundary dates) and soft-deleted records.
- **Step-by-Step Instructions:**
  1. Navigate to the **Reports** module and open each of the 7 reports one by one.
  2. Apply date-range filters including exact boundary dates (`start_date` and `end_date`) and test **Top N** limits (e.g., Top `3`, Top `5`) on applicable ranking reports.
  3. Run corresponding SQL queries directly against the database for each of the 7 reports using the exact same date boundaries, Top N limits, and soft-delete rules.
  4. Compare report rows, totals, and counts against the raw SQL query results.
- **Expected Output:**
  - Steps 2–4: Every one of the 7 reports matches the raw SQL query outputs, inclusive date boundary behavior, Top N row limits, and soft-delete handling rules with zero discrepancies.

---

### TC-S4-03-02: Per-Report Permission Gating in Rights Dialog & Direct API `403`
- **Preconditions:** Test user account has selective report permissions configured in the **Rights Dialog** (e.g., Report A allowed, Report B denied).
- **Step-by-Step Instructions:**
  1. As Admin, open the **Rights Dialog** for the test user, enable access to specific reports, and disable others, then save.
  2. Log in as the test user and navigate to **Reports**.
  3. Verify UI visibility/navigation for allowed vs. restricted reports.
  4. Using Postman or `cURL` with the restricted user's auth token, send a direct `GET` request to the API endpoint of a report the user does **not** have permission for.
- **Expected Output:**
  - Steps 2–3: Allowed reports are accessible; restricted reports are hidden or blocked in the UI.
  - Step 4: Direct API request for an unauthorized report returns HTTP `403 Forbidden` and does not leak report data.

---

### TC-S4-03-03: Print / Save as PDF Layout Verification for All 7 Reports
- **Preconditions:** Logged in as a user with access to all 7 reports; each report has populated data rows.
- **Step-by-Step Instructions:**
  1. Open Report 1 and click **Print / Save as PDF** (or trigger print preview).
  2. Inspect the print preview / generated PDF pages for column clipping, horizontal overflow, text truncation, and unwanted UI chrome (top navbars, sidebars, action buttons).
  3. Repeat Steps 1–2 for all remaining reports (Reports 2 through 7).
- **Expected Output:**
  - Steps 1–3: All 7 reports render cleanly in `Print / Save as PDF` view with all columns readable (no clipped columns) and without distracting navigation chrome.