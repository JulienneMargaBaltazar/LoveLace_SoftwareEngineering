# Test Cases: S4-TST-05 - Full Regression Across All Modules (#166)

**Task ID:** S4-TST-05  
**Assignee:** Julienne Baltazar, Tester  
**Dependencies:** S4-DEV-09, S4-TST-04  

---

## Functional Acceptance Criteria & Guardrails Coverage
- **Requirement 1:** Execute smoke and functional checks across all 6 guide modules verifying zero regressions from Sprint 4 merges.
- **Requirement 2:** Log and verify resolution of all `Critical` and `High` defects prior to release sign-off.
- **Technical Guardrail:** Block final release sign-off if any `P1`/`P2` defect remains open across any module.

---

## Detailed Test Cases

### TC-S4-05-01: Cross-Sprint Smoke & Functional Regression Across All 6 Modules
- **Preconditions:** Integrated Sprint 4 release candidate build is deployed with all Sprint 4 PRs merged.
- **Step-by-Step Instructions:**
  1. **Auth, User Management & Rights:** Test login, logout, password reset, user approval/block/unblock, and Rights Dialog permission toggles.
  2. **Master Data (Customer, Product & Price History):** Verify create/edit/search/soft-delete/restore for customers and products, plus effective-date price history lookups.
  3. **HR & Employee Module:** Verify department/job CRUD & delete guards, employee search/filters/pagination, `app_user.empno` linking, job history effective dates/salary precision, separation dates, and salary/job-history permission redaction.
  4. **Sales Module:** Verify sequential sale numbering, archived entity exclusion, price-as-of-date lookup, missing-price blocking, and line-item/header total updates.
  5. **Payments & Balance Module:** Verify partial/full payments, status transitions (`Partial`/`Paid`), overpayment/`<= 0` `400` rejections, decimal precision, and Customer Balance accuracy.
  6. **Reports & Audit Log Viewer:** Verify report filtering/data accuracy, per-report permissions, PDF/print layout, and audit log recording across modules.
- **Expected Output:**
  - Steps 1–6: All 6 modules pass smoke and core functional checks with zero regressions introduced by Sprint 4 merges.

---

### TC-S4-05-02: Critical/High Defect Closure & P1/P2 Release Sign-Off Gate
- **Preconditions:** Full regression execution (`TC-S4-05-01`) has completed and all discovered defects have been logged.
- **Step-by-Step Instructions:**
  1. Review all logged issues for the release candidate, specifically checking `Critical` / `High` severity and `P1` / `P2` priority items.
  2. Confirm that every `Critical` / `High` defect has a merged fix and has passed re-verification.
  3. Check whether any `P1` or `P2` defect remains open in any module.
- **Expected Output:**
  - Steps 2–3: All `Critical` and `High` defects are verified fixed and closed. If any `P1`/`P2` defect remains open in any module, final release sign-off is formally blocked until resolved and re-tested.