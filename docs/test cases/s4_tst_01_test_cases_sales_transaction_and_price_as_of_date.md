# Test Cases: S4-TST-01 - Sales Transaction and Price-As-Of-Date (#162)

**Task ID:** S4-TST-01  
**Assignee:** Julienne Baltazar, Tester  
**Dependencies:** S4-DEV-01, S4-DEV-02  

---

## Functional Acceptance Criteria & Guardrails Coverage
- **Requirement 1:** Sequential auto-numbering on new sales and confirmation that archived customers/employees cannot be selected.
- **Requirement 2:** Create sales dated in the past, today, and between historical price changes; verify `unit_price` auto-fills with the exact price effective on `sales_date`.
- **Requirement 3:** Adding a product with no price effective on or before `sales_date` is blocked cleanly.
- **Technical Guardrail:** Line-item edits/deletes immediately update header totals and do not mutate historical prices on other sales.

---

## Detailed Test Cases

### TC-S4-01-01: Sequential Auto-Numbering on New Sales
- **Preconditions:** Logged in with Sales Create permission. At least one existing sale record exists (e.g., `SALE-0005` or `INV-2026-005`).
- **Step-by-Step Instructions:**
  1. Navigate to the **Sales / Transactions** module and click **New Sale**.
  2. Observe the Sale/Invoice number field (either auto-generated on form load or generated upon saving).
  3. Select a valid active customer, active employee, `sales_date = CURRENT_DATE`, and a product with an active price, then save the sale.
  4. Click **New Sale** again to create a second consecutive sale and save it.
- **Expected Output:**
  - Step 2–3: A unique sequential sale number is assigned automatically (e.g., increments from the latest number without gaps or duplicates) and persists after save.
  - Step 4: The second sale increments sequentially from the first sale created in Step 3.

---

### TC-S4-01-02: Prevent Selection of Archived Customers and Employees
- **Preconditions:** Archived/soft-deleted customer (`CUST-ARCHIVED`) and archived/soft-deleted or separated employee (`EMP-ARCHIVED`) exist alongside active ones.
- **Step-by-Step Instructions:**
  1. Open the **New Sale** form.
  2. Open the **Customer** selector/dropdown and search for `CUST-ARCHIVED`.
  3. Open the **Employee / Salesperson** selector/dropdown and search for `EMP-ARCHIVED`.
  4. If an archived ID is submitted directly via API (`POST /sales`), inspect the server response.
- **Expected Output:**
  - Steps 2–3: Archived customers and archived/inactive employees do not appear as selectable options in the UI dropdowns.
  - Step 4: Direct API submission with archived/invalid references is rejected with HTTP `400 Bad Request` or `422 Unprocessable Entity`.

---

### TC-S4-01-03: Price-As-Of-Date Lookup (Past, Today, and Between Historical Price Changes)
- **Preconditions:** Product `PROD-100` has historical price entries:
  - `2026-01-01` to `2026-05-31`: `100.00`
  - `2026-06-01` to `2026-10-31`: `150.00`
  - `2026-11-01` to present (`CURRENT_DATE`): `200.00`
- **Step-by-Step Instructions:**
  1. Open **New Sale**, set `sales_date = 2026-03-15` (past date within first price window), add `PROD-100`, and observe `unit_price`.
  2. Create another sale with `sales_date = 2026-08-15` (between price changes), add `PROD-100`, and observe `unit_price`.
  3. Create a third sale with `sales_date = CURRENT_DATE` (today), add `PROD-100`, and observe `unit_price`.
  4. Save all three sales and inspect their saved line-item `unit_price` values.
- **Expected Output:**
  - Step 1: `unit_price` auto-fills to `100.00`.
  - Step 2: `unit_price` auto-fills to `150.00`.
  - Step 3: `unit_price` auto-fills to `200.00`.
  - Step 4: Each sale stores the exact `unit_price` effective on its respective `sales_date`.

---

### TC-S4-01-04: Block Product With No Effective Price on or Before `sales_date`
- **Preconditions:** Product `PROD-NEW` has a price history starting on `2026-10-01` (or has no price history at all).
- **Step-by-Step Instructions:**
  1. Open **New Sale** and set `sales_date = 2026-05-01` (before `PROD-NEW`'s price effective date).
  2. Attempt to add `PROD-NEW` as a line item (or submit via API).
- **Expected Output:**
  - Step 2: Adding `PROD-NEW` is blocked cleanly with a clear message (e.g., *"No active price found for this product on the selected sales date"*), and HTTP `400 Bad Request` / `422 Unprocessable Entity` is returned if sent via API without creating a line item.

---

### TC-S4-01-05: Line-Item Edits/Deletes Update Header Totals & Preserve Other Sales' Historical Prices
- **Preconditions:** Sale A (`2026-03-15`) has `PROD-100` at `100.00` (`Qty: 2`, Line Total: `200.00`). Sale B (`2026-08-15`) has `PROD-100` at `150.00` (`Qty: 1`, Line Total: `150.00`).
- **Step-by-Step Instructions:**
  1. Open Sale A and change `PROD-100` quantity from `2` to `4`, or add a second line item (`Qty: 1`, `unit_price: 50.00`), and save.
  2. Verify Sale A's header total updates immediately to reflect the change (`400.00` or `450.00`).
  3. Delete a line item from Sale A and confirm Sale A's header total recalculates immediately.
  4. Open Sale B and verify its line-item `unit_price` (`150.00`) and header total (`150.00`) remain completely untouched.
- **Expected Output:**
  - Steps 1–3: Sale A's header total updates accurately and immediately upon line-item add, quantity edit, or delete.
  - Step 4: Sale B's historical `unit_price` (`150.00`) and totals are never mutated by edits to other sales or later price changes.