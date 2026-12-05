# Test Cases: S4-TST-07 - Sales Soft-Delete/Restore, Child-Payment Delete Block, and Sale/Sale-Detail Per-Right Permission Tests (#168)

**Task ID:** S4-TST-07  
**Assignee:** Julienne Baltazar, Tester  
**Dependencies:** S4-DEV-07, S4-DBA-05  

---

## Functional Acceptance Criteria & Guardrails Coverage
- **Requirement 1:** Deleting a sale with recorded payments is blocked with a clear error message, while an unpaid sale soft-deletes and restores cleanly.
- **Requirement 2:** Users with `Sale View/Edit` rights but without `Sale Detail Add/Edit/Delete` rights (and vice versa) are properly enforced across both UI and API endpoints.
- **Technical Guardrail:** Soft-deleted sales disappear from customer open balances and Top Sales reports, and reappear upon restore.

---

## Detailed Test Cases

### TC-S4-07-01: Block Deletion of Sale With Recorded Payments
- **Preconditions:** Logged in with Sales Delete permission. Active sale `SALE-PAID-PARTIAL` exists and has at least one recorded payment (partial or full).
- **Step-by-Step Instructions:**
  1. Navigate to the **Sales** list/details and locate `SALE-PAID-PARTIAL`.
  2. Click **Delete** and confirm deletion (and/or send a direct `DELETE /sales/:id` API request via Postman/`cURL`).
  3. Inspect the UI message, HTTP response code, and database/list status of `SALE-PAID-PARTIAL`.
- **Expected Output:**
  - Step 2–3: Deletion is blocked; UI displays a clear error message explaining that a sale with recorded payments cannot be deleted, API returns HTTP `400 Bad Request` or `409 Conflict`, and `SALE-PAID-PARTIAL` remains active (`deleted_at IS NULL`) with its payment history intact.

---

### TC-S4-07-02: Soft-Delete and Restore Unpaid Sale
- **Preconditions:** Logged in with Sales Delete / Restore permission. Unpaid sale `SALE-UNPAID-01` exists with zero recorded payments.
- **Step-by-Step Instructions:**
  1. Locate `SALE-UNPAID-01` and execute **Soft Delete**.
  2. Verify `SALE-UNPAID-01` is removed from the default active Sales list and `deleted_at` is set.
  3. Toggle **Show Deleted / Archived Sales** (or open Deleted Sales view) and click **Restore** on `SALE-UNPAID-01`.
  4. Verify `SALE-UNPAID-01` reappears in the active Sales list with its header and line items intact.
- **Expected Output:**
  - Steps 1–2: Unpaid sale soft-deletes cleanly (`deleted_at IS NOT NULL`) and is hidden from active sales views.
  - Steps 3–4: Restoring sets `deleted_at = NULL` and returns `SALE-UNPAID-01` to active status cleanly.

---

### TC-S4-07-03: Soft-Deleted Sales Excluded From Customer Open Balances & Top Sales Reports (and Reappear on Restore)
- **Preconditions:** Active sale `SALE-TOP-01` for Customer `CUST-A` has an open balance of `500.00` and ranks in the **Top Sales** report.
- **Step-by-Step Instructions:**
  1. Note `CUST-A`'s current open balance and check the **Top Sales** report to confirm `SALE-TOP-01` is included.
  2. Soft-delete `SALE-TOP-01`.
  3. Refresh `CUST-A`'s open balance view and re-run the **Top Sales** report.
  4. Restore `SALE-TOP-01` from deleted/archived sales.
  5. Refresh `CUST-A`'s open balance view and re-run the **Top Sales** report again.
- **Expected Output:**
  - Steps 2–3: Upon soft-delete, `SALE-TOP-01`'s `500.00` open balance is deducted from `CUST-A`'s open balance and `SALE-TOP-01` disappears from the **Top Sales** report.
  - Steps 4–5: Upon restore, `CUST-A`'s open balance increases by `500.00` and `SALE-TOP-01` reappears in the **Top Sales** report.

---

### TC-S4-07-04: `Sale View/Edit` Without `Sale Detail Add/Edit/Delete` Rights (UI & API)
- **Preconditions:** Test user has `Sale View = true`, `Sale Edit = true`, and `Sale Detail Add/Edit/Delete = false`. An existing sale with line items is available.
- **Step-by-Step Instructions:**
  1. Log in as the test user, open the **Sales** list, and open an existing sale.
  2. Attempt to edit sale header fields (allowed by `Sale Edit`), then check line-item controls (**Add Line Item**, **Edit Line Item**, **Delete Line Item**).
  3. Using Postman or `cURL` with the test user's token, attempt to `POST`, `PUT`/`PATCH`, or `DELETE` a sale detail/line item directly via API.
- **Expected Output:**
  - Steps 1–2: Sale viewing and allowed header edits work, while line-item Add/Edit/Delete actions are hidden or disabled in the UI.
  - Step 3: Direct API requests to add, modify, or delete sale line items fail with HTTP `403 Forbidden` and leave line items unchanged.

---

### TC-S4-07-05: `Sale Detail Add/Edit/Delete` Rights Without `Sale Edit` Right (UI & API)
- **Preconditions:** Test user has `Sale View = true`, `Sale Edit = false`, and `Sale Detail Add/Edit/Delete = true`. An existing sale is open.
- **Step-by-Step Instructions:**
  1. Log in as the test user and open an existing sale.
  2. Verify line-item Add/Edit/Delete actions are permitted according to the assigned `Sale Detail` rights while unauthorized `Sale Edit` header actions are restricted.
  3. Using Postman or `cURL` with the test user's token, test `POST`/`PATCH`/`DELETE` on sale detail endpoints (allowed -> succeeds) versus unauthorized sale header `PUT`/`PATCH` endpoints (restricted -> returns `403 Forbidden`).
- **Expected Output:**
  - Steps 2–3: Granular `Sale Detail` permissions are honored independently from `Sale Edit` in both UI and API endpoints, with unauthorized actions returning HTTP `403 Forbidden`.