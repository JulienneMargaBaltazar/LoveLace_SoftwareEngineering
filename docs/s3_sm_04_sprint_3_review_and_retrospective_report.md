# Sprint 3 Review & Retrospective Report (`S3-SM-04` / `#144`)

**Task ID:** S3-SM-04 *(Issue body ref: S3-SM-07)*  
**Issue:** `#144`  
**Assignee:** Julienne Baltazar, Scrum Master  
**Dependencies:** `S3-TST-06`, `S3-SM-06`  

---

## 1. Sprint 3 Review & HR Module Deliverables Summary

**Demo Environment:** Integrated Sprint 3 Build with seeded HR dataset (`S3-DBA-05`)  
**QA Sign-Off Status:** All Critical and High bugs resolved and verified prior to demo (`S3-TST-06`).  # Sprint 3 Review & Retrospective Report (`S3-SM-04` / `#144`)

**Task ID:** S3-SM-04 *(Issue body ref: S3-SM-07)*  
**Issue:** `#144`  
**Assignee:** Julienne Baltazar, Scrum Master  
**Dependencies:** `S3-TST-06`, `S3-SM-06`  

---

## 1. Sprint 3 Review & HR Module Deliverables Summary

**Demo Environment:** Integrated Sprint 3 Build with seeded HR dataset (`S3-DBA-05`)  
**QA Sign-Off Status:** All Critical and High bugs resolved and verified prior to demo (`S3-TST-06`).

| HR Deliverable | Scope & Verification Summary | QA Status |
| :--- | :--- | :--- |
| **Department & Job Management** | Full CRUD operations plus foreign-key delete guards blocking deletion of active departments/jobs with assigned employees (`S3-TST-01`). | Passed / Signed Off |
| **Employee Profiles & `app_user` Linking** | Search, filter, pagination, `1:1` `app_user.empno` linking, and separation date validation preserving job history (`S3-TST-02`, `S3-TST-07`). | Passed / Signed Off |
| **Job History Timeline** | Chronological job history entries, effective-date validation, and exact salary decimal precision (`S3-TST-03`). | Passed / Signed Off |
| **HR & Salary Permission Redaction** | Strict UI and raw API payload redaction of salary/job history for unauthorized users plus `403` enforcement on HR mutations (`S3-TST-04`). | Passed / Signed Off |
| **Database Backup & Restore** | Verified end-to-end DBA backup and restore preserving foreign keys, views, and `audit_log` triggers (`S3-TST-07`). | Passed / Signed Off |

---

## 2. Sprint 3 Velocity & Board Metrics Archive

| Metric | Planned | Completed | Notes |
| :--- | :--- | :--- | :--- |
| **Sprint 1 Velocity** | Baseline | 100% Auth & RBAC | Core authentication, user approval, and Rights Dialog. |
| **Sprint 2 Velocity** | 100% Master Data | 100% Master Data | Customer, Product, effective-date Price History, Soft-Delete. |
| **Sprint 3 Velocity** | 100% HR Module | 100% HR Module | Departments, Jobs, Employees, Job History, Redaction & Backup/Restore delivered with 0 open Critical/High defects. |
| **Board Archive Status** | Sprint 3 Completion | Archived | All completed Sprint 3 metrics, PR links, and burndown notes archived on `SoftEng_Lovelace`. |

---

## 3. Sprint 3 Retrospective

### What Went Well (Wins)
- **Early Foundation Delivery (`S3-DBA-01..03` & `S3-UIX-01..03`):** Completing database migrations and UI wireframes in Week 5 Days 1–4 kept all downstream DEV tasks unblocked.
- **24-Hour PR Review SLA (`S3-SM-02`):** Enforcing the `<24h` review escalation prevented mid-sprint PR pileups and ensured smooth Week 6 QA handoffs (`S3-SM-03`).
- **API-Level Security Verification:** Pairing UI checks with raw API payload inspections caught subtle data-exposure edge cases in salary redaction early.

### Bottlenecks & Challenges
- **Complex Edge-Case Setup for Job History & Separation Dates:** Testing overlapping effective dates and separation dates required careful coordination between seed scripts and QA test cases.
- **Regression Scope Growth:** As modules accumulated across Sprints 1–3, full regression execution required stricter pre-QA DoD verification (`S3-SM-03`).

### Concrete Improvements for Sprint 4
1. **Lock Cross-Module E2E Data Flow Early (`S4-DEV-08..09`):** Define the end-to-end user-to-employee-to-sale-to-payment-to-report data flow in Week 7 Day 1 so E2E testing (`S4-TST-04`) runs cleanly on staging without manual DB intervention.
2. **Pre-Validate Report SQL Queries Alongside UI Views (`S4-DEV-04..05`):** Provide reference SQL queries for all 7 reports so QA (`S4-TST-03`) can verify date boundaries, Top N filters, and soft-delete rules immediately upon PR merge.
3. **Strict P1/P2 Release Gate Enforcement (`S4-TST-05` & `S4-TST-06`):** Maintain zero-tolerance blocking on any open P1/P2 defect across all 6 modules ahead of the final project presentation.

---

## 4. Sprint 4 Kickoff Readiness Checklist

- [x] Completed Sprint 3 board metrics and velocity records archived.
- [x] All Sprint 3 Critical and High defects verified closed (`S3-TST-06`).
- [x] Sprint 4 backlog tasks (`S4-DBA`, `S4-UIX`, `S4-DEV`, `S4-TST`, `S4-SM`) assigned owners, target due days, and dependency links.
- [x] Staging environment clean and ready for Sprint 4 development and E2E workflow testing.


| HR Deliverable | Scope & Verification Summary | QA Status |
| :--- | :--- | :--- |
| **Department & Job Management** | Full CRUD operations plus foreign-key delete guards blocking deletion of active departments/jobs with assigned employees (`S3-TST-01`). | Passed / Signed Off |
| **Employee Profiles & `app_user` Linking** | Search, filter, pagination, `1:1` `app_user.empno` linking, and separation date validation preserving job history (`S3-TST-02`, `S3-TST-07`). | Passed / Signed Off |
| **Job History Timeline** | Chronological job history entries, effective-date validation, and exact salary decimal precision (`S3-TST-03`). | Passed / Signed Off |
| **HR & Salary Permission Redaction** | Strict UI and raw API payload redaction of salary/job history for unauthorized users plus `403` enforcement on HR mutations (`S3-TST-04`). | Passed / Signed Off |
| **Database Backup & Restore** | Verified end-to-end DBA backup and restore preserving foreign keys, views, and `audit_log` triggers (`S3-TST-07`). | Passed / Signed Off |

---

## 2. Sprint 3 Velocity & Board Metrics Archive

| Metric | Planned | Completed | Notes |
| :--- | :--- | :--- | :--- |
| **Sprint 1 Velocity** | Baseline | 100% Auth & RBAC | Core authentication, user approval, and Rights Dialog. |
| **Sprint 2 Velocity** | 100% Master Data | 100% Master Data | Customer, Product, effective-date Price History, Soft-Delete. |
| **Sprint 3 Velocity** | 100% HR Module | 100% HR Module | Departments, Jobs, Employees, Job History, Redaction & Backup/Restore delivered with 0 open Critical/High defects. |
| **Board Archive Status** | Sprint 3 Completion | Archived | All completed Sprint 3 metrics, PR links, and burndown notes archived on `SoftEng_Lovelace`. |

---

## 3. Sprint 3 Retrospective

### What Went Well (Wins)
- **Early Foundation Delivery (`S3-DBA-01..03` & `S3-UIX-01..03`):** Completing database migrations and UI wireframes in Week 5 Days 1–4 kept all downstream DEV tasks unblocked.
- **24-Hour PR Review SLA (`S3-SM-02`):** Enforcing the `<24h` review escalation prevented mid-sprint PR pileups and ensured smooth Week 6 QA handoffs (`S3-SM-03`).
- **API-Level Security Verification:** Pairing UI checks with raw API payload inspections caught subtle data-exposure edge cases in salary redaction early.

### Bottlenecks & Challenges
- **Complex Edge-Case Setup for Job History & Separation Dates:** Testing overlapping effective dates and separation dates required careful coordination between seed scripts and QA test cases.
- **Regression Scope Growth:** As modules accumulated across Sprints 1–3, full regression execution required stricter pre-QA DoD verification (`S3-SM-03`).

### Concrete Improvements for Sprint 4
1. **Lock Cross-Module E2E Data Flow Early (`S4-DEV-08..09`):** Define the end-to-end user-to-employee-to-sale-to-payment-to-report data flow in Week 7 Day 1 so E2E testing (`S4-TST-04`) runs cleanly on staging without manual DB intervention.
2. **Pre-Validate Report SQL Queries Alongside UI Views (`S4-DEV-04..05`):** Provide reference SQL queries for all 7 reports so QA (`S4-TST-03`) can verify date boundaries, Top N filters, and soft-delete rules immediately upon PR merge.
3. **Strict P1/P2 Release Gate Enforcement (`S4-TST-05` & `S4-TST-06`):** Maintain zero-tolerance blocking on any open P1/P2 defect across all 6 modules ahead of the final project presentation.

---

## 4. Sprint 4 Kickoff Readiness Checklist
- [x] Completed Sprint 3 board metrics and velocity records archived.
- [x] All Sprint 3 Critical and High defects verified closed (`S3-TST-06`).
- [x] Sprint 4 backlog tasks (`S4-DBA`, `S4-UIX`, `S4-DEV`, `S4-TST`, `S4-SM`) assigned owners, target due days, and dependency links.
- [x] Staging environment clean and ready for Sprint 4 development and E2E workflow testing.
