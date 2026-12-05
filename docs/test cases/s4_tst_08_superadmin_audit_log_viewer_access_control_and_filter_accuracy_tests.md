# Sprint 4 QA Test Cases: Superadmin Audit Log Viewer Access Control & Filter Accuracy (`S4-TST-08` / `#169`)

**Task ID:** S4-TST-08  
**Issue:** `#169`  
**Assignee:** Julienne Baltazar, Tester  
**Dependencies:** `S4-DEV-08`  

---

## 1. Test Scope & Coverage Matrix

| Acceptance Criterion / Guardrail | Test Case ID(s) | Verification Type |
| :--- | :--- | :--- |
| **Requirement 1:** Admin and standard user accounts cannot access the Audit Log page or query its API endpoint (`403 Forbidden`). | `TC-S4-TST-08-01`, `TC-S4-TST-08-02` | UI Navigation & Direct API Security |
| **Requirement 2:** Superadmin can filter logs by module/table, user, action type, and date range and inspect before/after field changes accurately. | `TC-S4-TST-08-03`, `TC-S4-TST-08-04`, `TC-S4-TST-08-05` | UI Filter Accuracy & Payload Inspection |
| **Technical Guardrail:** Confirm no UI or API mechanism allows modifying or deleting audit log entries. | `TC-S4-TST-08-06` | Immutability & Tamper-Resistance (`403`/`404`/`405`) |

---

## 2. Detailed Test Cases

### `TC-S4-TST-08-01` — Standard User Access Restriction (UI & API `403 Forbidden`)
- **Objective:** Verify that a standard non-Superadmin user account cannot view or access the Audit Log Viewer page or query its backend endpoint.
- **Preconditions:**
  - `S4-DEV-08` is deployed and audit log entries exist in `audit_log`.
  - Test account `user_standard` (active, non-Superadmin) exists with a valid session token.
- **Execution Steps:**
  1. Log in to the ERP application as `user_standard`.
  2. Inspect the sidebar / navigation menu for any link to **Audit Log Viewer**.
  3. Attempt to navigate directly via browser URL to the Audit Log Viewer route (e.g., `/audit-logs` or `/admin/audit-logs`).
  4. Send a direct authenticated `GET` request to the audit log API endpoint (e.g., `GET /api/audit-logs`) using `user_standard`'s session/token.
- **Expected Output:**
  - The **Audit Log Viewer** navigation item is hidden from the UI menu.
  - Direct URL navigation is blocked and redirects to an unauthorized/home page or displays an Access Denied view.
  - The API returns HTTP **`403 Forbidden`** with zero audit log records leaked in the response body.

---

### `TC-S4-TST-08-02` — Admin (Non-Superadmin) Access Restriction (UI & API `403 Forbidden`)
- **Objective:** Verify that elevated **Admin** accounts (who are not **Superadmin**) are strictly blocked from accessing the Audit Log Viewer UI and API.
- **Preconditions:**
  - Test account `user_admin` with Admin privileges (non-Superadmin) is active.
- **Execution Steps:**
  1. Log in to the ERP application as `user_admin`.
  2. Check the navigation menu and Rights Dialog to confirm Audit Log access is exclusive to Superadmin.
  3. Attempt to load the Audit Log Viewer URL directly in the browser.
  4. Execute `GET /api/audit-logs` and `GET /api/audit-logs/{id}` using `user_admin`'s credentials.
- **Expected Output:**
  - Admin user cannot view the Audit Log Viewer page in the UI.
  - Both list and detail API endpoints return HTTP **`403 Forbidden`**.

---

### `TC-S4-TST-08-03` — Superadmin Access & Multi-Criteria Filtering (Table, User, Action, Date Range)
- **Objective:** Verify that a Superadmin account can load the Audit Log Viewer and accurately filter events across module/table, actor user, action type, and date range.
- **Preconditions:**
  - Logged in as a **Superadmin** account.
  - Seeded/recorded audit events exist across multiple tables (`customer`, `product`, `employee`, `sale`, `payment`), multiple users, action types (`INSERT`, `UPDATE`, `DELETE`, `RESTORE`), and distinct timestamps.
- **Execution Steps:**
  1. Navigate to **Audit Log Viewer** as Superadmin.
  2. Filter by **Module/Table** (e.g., `sale`) and execute search; verify all returned rows belong exclusively to `sale`.
  3. Clear filters, then filter by **User / Actor** (e.g., `empno` / username of a test user); verify all returned rows match that actor.
  4. Clear filters, then filter by **Action Type** (e.g., `UPDATE`); verify only `UPDATE` events appear.
  5. Filter by **Date Range** (`start_date` to `end_date`, including same-day boundary timestamps); verify only events within `[start_date 00:00:00, end_date 23:59:59]` are returned.
  6. Combine all four filters simultaneously (`table=sale`, `user=test_actor`, `action=UPDATE`, `date_range=[today, today]`) and cross-check the result count against a direct SQL query on `audit_log`.
- **Expected Output:**
  - Each individual filter and the combined multi-filter query return exact matches corresponding 1:1 with the underlying `audit_log` table records.
  - Pagination and total record counts update accurately with each filter change.

---

### `TC-S4-TST-08-04` — Before/After Field Change Diff Inspection
- **Objective:** Verify that inspecting an audit log entry accurately displays old (`before`) and new (`after`) field values for `INSERT`, `UPDATE`, and `DELETE`/soft-delete events.
- **Preconditions:**
  - Logged in as **Superadmin**.
  - Known test transactions performed:
    1. Created a new Customer (`INSERT`).
    2. Updated a Product's description or Employee's department (`UPDATE`).
    3. Soft-deleted an unpaid Sale (`UPDATE` setting `deleted_at`) or hard-deleted an unreferenced record (`DELETE`).
- **Execution Steps:**
  1. Locate the `INSERT` audit entry in the Audit Log Viewer and open its detail/diff modal or drawer.
  2. Locate the `UPDATE` audit entry and inspect its before/after diff view.
  3. Locate the `DELETE` / soft-delete audit entry and inspect its before/after state.
- **Expected Output:**
  - **`INSERT` entry:** `Before` state is empty/`null`; `After` state displays all newly inserted field values accurately.
  - **`UPDATE` entry:** `Before` state displays the exact previous values and `After` state highlights the modified fields with their new values.
  - **`DELETE` / Soft-Delete entry:** Captures the pre-deletion record values in `Before` (and `deleted_at` timestamp transition in `After` for soft-deletes) with accurate actor attribution and timestamp.

---

### `TC-S4-TST-08-05` — Cross-Module Audit Coverage Verification
- **Objective:** Confirm that audit events generated across all 6 ERP modules appear accurately in the Superadmin Audit Log Viewer.
- **Preconditions:**
  - Actions executed across Auth/Users, Rights, Customer, Product/Price History, HR/Job History, Sales, and Payments.
- **Execution Steps:**
  1. Query the Audit Log Viewer as Superadmin filtering sequentially across each core module/table.
  2. Verify each entry displays valid `timestamp`, `actor` (`user_id` / `empno`), `table_name`, `record_id`, and `action`.
- **Expected Output:**
  - Events from all 6 ERP modules are present, uncorrupted, and attributed to the exact user who performed each action.

---

### `TC-S4-TST-08-06` — Audit Log Immutability & Tamper-Resistance Guardrail (UI & API)
- **Objective:** Verify that no UI control or API endpoint allows modifying or deleting existing audit log entries, even by a Superadmin.
- **Preconditions:**
  - Logged in as **Superadmin** with an existing `audit_log` record ID (`{log_id}`).
- **Execution Steps:**
  1. Inspect the Audit Log Viewer list and detail views in the UI for any **Edit**, **Update**, **Delete**, or **Clear Logs** buttons/actions.
  2. Attempt direct HTTP mutation requests against the audit log endpoints using Superadmin's valid session/token:
     - `PUT /api/audit-logs/{log_id}` with modified payload
     - `PATCH /api/audit-logs/{log_id}` with modified payload
     - `DELETE /api/audit-logs/{log_id}`
     - `DELETE /api/audit-logs`
  3. Re-query `GET /api/audit-logs/{log_id}` and inspect the database row directly.
- **Expected Output:**
  - Zero edit or delete controls exist anywhere in the UI.
  - All `PUT`, `PATCH`, and `DELETE` API requests fail with HTTP **`405 Method Not Allowed`**, **`404 Not Found`**, or **`403 Forbidden`**.
  - The target `audit_log` record remains completely unchanged in the database.