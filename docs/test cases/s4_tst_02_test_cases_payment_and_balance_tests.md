# Test Cases: S4-TST-02 - Payment and Balance Tests (#163)

**Task ID:** S4-TST-02  
**Assignee:** Julienne Baltazar, Tester  
**Dependencies:** S4-DEV-03, S4-DEV-06  

---

## Functional Acceptance Criteria & Guardrails Coverage
- **Requirement 1:** Partial payment updates balance and sets status to `Partial`; final payment sets balance to `0.00` and status to `Paid`.
- **Requirement 2:** Submitting a payment `> remaining balance` or `<= 0` returns `400 Bad Request`.
- **Requirement 3:** Customer Balance view matches the exact sum of open balances across all active invoices for that customer.
- **Technical Guardrail:** Decimal precision across multiple partial payments (e.g., `33.33 + 33.33 + 33.34 = 100.00`).

---

## Detailed Test Cases

### TC-S4-02-01: Partial Payment & Final Payment Status Transitions
- **Preconditions:** Active sale/invoice `INV-001` exists with a total amount of `500.00`, remaining balance of `500.00`, and status `Unpaid` (or `Open`).
- **Step-by-Step Instructions:**
  1. Open `INV-001` and record a partial payment of `200.00`.
  2. Observe the updated remaining balance and payment status on `INV-001`.
  3. Record a second partial payment of `150.00` and observe the balance and status.
  4. Record the final payment of `150.00` (equal to the remaining balance) and observe the balance and status.
- **Expected Output:**
  - Steps 1–3: Remaining balance decreases accurately (`300.00`, then `150.00`) and status transitions to `Partial`.
  - Step 4: Remaining balance becomes `0.00` and status transitions to `Paid`.

---

### TC-S4-02-02: Reject Overpayment and Non-Positive Payments (`400 Bad Request`)
- **Preconditions:** Active invoice `INV-002` has a remaining balance of `250.00`.
- **Step-by-Step Instructions:**
  1. Attempt to record a payment of `250.01` (exceeding the `250.00` remaining balance) via UI and/or direct API `POST /payments`.
  2. Attempt to record a payment of `0.00` via UI and/or direct API `POST /payments`.
  3. Attempt to record a negative payment of `-50.00` via UI and/or direct API `POST /payments`.
- **Expected Output:**
  - Steps 1–3: Every invalid payment attempt is rejected with HTTP `400 Bad Request` and a clear error message; `INV-002`'s remaining balance stays `250.00` and no invalid payment record is saved.

---

### TC-S4-02-03: Customer Balance View Matches Sum of Active Open Invoice Balances
- **Preconditions:** Customer `CUST-01` has multiple sales/invoices:
  - Active Invoice A: Balance `120.50` (`Partial`)
  - Active Invoice B: Balance `279.50` (`Unpaid`)
  - Paid Invoice C: Balance `0.00` (`Paid`)
  - Soft-deleted / Cancelled Invoice D: Balance `500.00` (`Deleted`)
- **Step-by-Step Instructions:**
  1. Sum the open balances of all active non-paid invoices for `CUST-01` (`120.50 + 279.50 = 400.00`).
  2. Navigate to the **Customer Balance** view (or Customer profile balance summary) for `CUST-01`.
  3. Record a `100.00` payment against Invoice A and refresh the Customer Balance view.
- **Expected Output:**
  - Step 2: Customer Balance displays `400.00` (excluding paid and soft-deleted invoices).
  - Step 3: Customer Balance immediately updates to `300.00`, matching the sum of remaining active balances (`20.50 + 279.50`).

---

### TC-S4-02-04: Decimal Precision Across Multiple Partial Payments (`33.33 + 33.33 + 33.34 = 100.00`)
- **Preconditions:** Active invoice `INV-003` has a total amount of `100.00` and remaining balance of `100.00`.
- **Step-by-Step Instructions:**
  1. Record first partial payment of `33.33` and check remaining balance (`66.67`) and status (`Partial`).
  2. Record second partial payment of `33.33` and check remaining balance (`33.34`) and status (`Partial`).
  3. Record third partial payment of `33.34` and check remaining balance and status.
  4. Verify payment sums and balance in the UI, API response, and database.
- **Expected Output:**
  - Steps 1–2: Balances calculate cleanly as `66.67` and `33.34` with status `Partial`.
  - Steps 3–4: Final remaining balance is exact `0.00` with status `Paid` and zero rounding or floating-point discrepancy.