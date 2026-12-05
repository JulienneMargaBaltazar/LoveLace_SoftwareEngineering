# Test Cases: S3-TST-05 - Regression Test of Sprints 1-2 (#128)

**Task ID:** S3-TST-05  
**Assignee:** Julienne Baltazar, Tester  
**Dependencies:** S3-DEV-09  

---

## Functional Acceptance Criteria & Guardrails Coverage
- **Requirement 1:** Re-verify login, password reset, user approval, block/unblock, and permission updates (Sprint 1).
- **Requirement 2:** Re-verify Customer CRUD, Product catalog, effective-date Price History, and soft-delete/restore workflows (Sprint 2).
- **Technical Guardrail:** Block Sprint 3 sign-off if any P1/P2 regression is discovered in Sprints 1 or 2.

---

## Detailed Test Cases

### TC-S3-05-01: Sprint 1 Regression - Authentication & Password Reset
- **Preconditions:** Integrated Sprint 3 build is deployed. Valid active user credentials exist.
- **Step-by-Step Instructions:**
  1. Navigate to the Login page and submit invalid credentials.
  2. Submit valid credentials for an active user.
  3. Log out and click **Forgot Password / Reset Password**.
  4. Complete the password reset flow using a new password.
  5. Log in using the newly set password.
- **Expected Output:**
  - Step 1: Login fails with an authentication error message.
  - Step 2: Login succeeds and redirects to the dashboard.
  - Steps 3–5: Password reset completes without errors, and login succeeds with the new password.

---

### TC-S3-05-02: Sprint 1 Regression - User Approval & Block/Unblock
- **Preconditions:** Admin user account, a `Pending` newly registered account, and an `Active` standard user account exist.
- **Step-by-Step Instructions:**
  1. Log in as Admin and navigate to **User Management**.
  2. Approve the `Pending` user account, then verify that user can log in.
  3. As Admin, **Block** the `Active` standard user account.
  4. Attempt to log in as the blocked user in a separate session.
  5. As Admin, **Unblock** the user and attempt to log in as that user again.
- **Expected Output:**
  - Step 2: User status changes to `Active` and login succeeds.
  - Steps 3–4: Blocked user is prevented from logging in (or immediately logged out) with a blocked-account message.
  - Step 5: Unblocked user can log in normally again.

---

### TC-S3-05-03: Sprint 1 Regression - Rights Dialog Permission Updates
- **Preconditions:** Admin account and a standard user account exist.
- **Step-by-Step Instructions:**
  1. Log in as Admin and open the **Rights Dialog** for a standard user.
  2. Toggle existing Sprint 1/2 permissions (e.g., `Customer View/Add`, `Product View/Edit`) alongside Sprint 3 HR permissions.
  3. Click **Save** and close the dialog.
  4. Re-open the Rights Dialog and log in as the target user to verify access.
- **Expected Output:**
  - Steps 2–4: All permission flags persist accurately without overwriting or corrupting neighboring Sprint 1, 2, or 3 rights.

---

### TC-S3-05-04: Sprint 2 Regression - Customer CRUD & Soft-Delete/Restore
- **Preconditions:** Logged in as a user with full Customer permissions (`View`, `Add`, `Edit`, `Delete`).
- **Step-by-Step Instructions:**
  1. Navigate to the **Customers** module and create a new customer record.
  2. Search/view the customer in the directory and edit its contact details.
  3. Perform a **Soft Delete** on the customer record.
  4. Verify the customer no longer appears in the active customer list.
  5. Toggle "Show Deleted" (or navigate to Archived/Deleted Customers) and **Restore** the customer.
- **Expected Output:**
  - Steps 1–2: Customer is created and updated cleanly without database constraint errors.
  - Steps 3–4: Soft-deleted customer is hidden from active queries (`deleted_at IS NOT NULL`).
  - Step 5: Restored customer returns to the active directory with all original data intact.

---

### TC-S3-05-05: Sprint 2 Regression - Product Catalog, Price History & Soft-Delete/Restore
- **Preconditions:** Logged in as a user with full Product permissions (`View`, `Add`, `Edit`, `Delete`).
- **Step-by-Step Instructions:**
  1. Navigate to the **Products** module and create a new product with an initial price.
  2. Edit the product's catalog description/category.
  3. Add a **Price History** entry with `effective_date = CURRENT_DATE` and a future-dated entry (`effective_date > CURRENT_DATE`).
  4. Verify the active product price reflects only the `CURRENT_DATE` entry.
  5. Soft-delete the product, verify it is hidden from active catalog, and then restore it.
- **Expected Output:**
  - Steps 1–4: Product CRUD and effective-date pricing rules work identically to Sprint 2 sign-off (future price does not overwrite current price).
  - Step 5: Soft-delete and restore execute cleanly without P1/P2 regressions.