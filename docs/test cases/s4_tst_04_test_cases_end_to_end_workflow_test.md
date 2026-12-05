# Test Cases: S4-TST-04 - End-to-End Test: Register, Approve, Assign Rights, Login, Sell, Pay, Run Reports (#165)

**Task ID:** S4-TST-04  
**Assignee:** Julienne Baltazar, Tester  
**Dependencies:** S4-DEV-08, S4-DEV-09  

---

## Functional Acceptance Criteria & Guardrails Coverage
- **Requirement 1:** Register a new user -> Superadmin approves & links `empno` -> assigns Sales/Report rights -> new user logs in -> creates customer/product -> creates sale -> records payment -> runs reports.
- **Requirement 2:** Superadmin opens **Audit Log Viewer** and verifies every step in the workflow is recorded with accurate actor attribution and timestamps.
- **Technical Guardrail:** Execute E2E scenario on a clean staging instance without manual database intervention.

---

## Detailed Test Cases

### TC-S4-04-01: Full Cross-Module Business Workflow on Clean Staging Instance
- **Preconditions:** Clean staging instance is running with a valid Superadmin account and an existing active employee (`EMP-E2E-01`) not yet linked to a user account. No manual SQL/DB edits are performed during the test.
- **Step-by-Step Instructions:**
  1. **Register:** On the registration page, register a new user account (`e2e.sales@lovelace.com`).
  2. **Approve & Link `empno`:** Log in as **Superadmin**, open **User Management**, approve `e2e.sales@lovelace.com`, and link `empno = EMP-E2E-01`.
  3. **Assign Rights:** In the **Rights Dialog** for `e2e.sales@lovelace.com`, grant permissions for Customer, Product, Sales, Payments, and Reports.
  4. **Login:** Log out of Superadmin and log in as `e2e.sales@lovelace.com`.
  5. **Create Customer & Product:** Create a new customer (`E2E Customer`) and a new product (`E2E Product`) with an active price effective today.
  6. **Create Sale:** Create a new sale for `E2E Customer` (linked to `EMP-E2E-01`) containing `E2E Product` and save.
  7. **Record Payment:** Record a payment (partial or full) against the newly created sale.
  8. **Run Reports:** Open relevant reports and verify the new customer, sale, and payment appear accurately.
- **Expected Output:**
  - Steps 1–4: Registration, approval, `empno` linking, rights assignment, and user login complete cleanly via the UI.
  - Steps 5–8: Customer, product, sale, payment, and report views all succeed end-to-end without manual database intervention.

---

### TC-S4-04-02: Audit Log Viewer Verification for Full E2E Workflow
- **Preconditions:** `TC-S4-04-01` has been completed on the staging instance.
- **Step-by-Step Instructions:**
  1. Log in (or switch) to the **Superadmin** account.
  2. Open the **Audit Log Viewer** module.
  3. Filter or search audit entries corresponding to the actions executed in `TC-S4-04-01` (user approval/rights update, customer creation, product creation, sale creation, payment recording).
  4. Inspect the actor attribution, action type, target entity/details, and timestamp for each entry.
- **Expected Output:**
  - Steps 3–4: Every workflow step is present in the **Audit Log Viewer** with the accurate acting user (`Superadmin` for admin actions, `e2e.sales@lovelace.com` for sales/payment/master-data actions) and chronological timestamps.