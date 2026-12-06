# Final Project & Retrospective Report: HOPE, Inc. ERP System (`S4-SM-04`)

**Task ID:** S4-SM-04 (Issue `#181`)  
**Project:** LoveLace, Inc. / HOPE, Inc. Enterprise Resource Planning (ERP) System  
**Repository:** `JulienneMargaBaltazar/LoveLace_SoftwareEngineering`  
**Live Deployment:** `https://love-lace-software-engineering.vercel.app`  
**Assignee:** Julienne Baltazar, Scrum Master  
**Dependencies:** `S4-TST-06` (`#167`), `S4-SM-03`, `S4-SM-04` (`#181`)  
**Report Date:** December 7, 2026  

---

## 1. Executive Summary & Acceptance Criteria Coverage

This document serves as the formal **Final Project & Retrospective Report** for the HOPE, Inc. ERP System, delivered within the 8-week (4-sprint) software engineering timeline.

### Functional Acceptance Criteria & Guardrails Verification
- **Requirement 1 (System Scope & 8-Week Delivery):** Completed and presented the full HOPE, Inc. ERP system covering all **6 core guide modules** (Authentication & RBAC, Master Data: Customers & Products/Price History, Human Resources: Departments/Jobs/Employees/Job History, Sales & Payments/Balances, Operational Reporting, and System Audit Logging) across Sprints 1–4.
- **Requirement 2 (Project & Retrospective Summary):** Documented sprint-by-sprint velocity across Sprints 1–4, architectural highlights, cross-sprint lessons learned, and formal QA sign-off (`S4-TST-06` / `#167`).
- **Technical Guardrail (Master Task Plan Reconciliation):** All PR links and final task statuses across Sprints 1–4 have been reconciled in the master Sprint Task Plan spreadsheet (`team tasks - Sheet1.pdf`), with all engineering, database, UI/UX, and QA tasks verified `Done`.

---

## 2. Sprint Velocity & Delivery Summary (Sprints 1–4)

The team executed the project across four 2-week sprints (8 weeks total), structured into four specialized tracks: **DEV** (Full-Stack Development), **DBA** (Database Architecture & Queries), **UIX** (UI/UX Design & Usability), **TST** (Quality Assurance & Testing), and **SM** (Scrum Master & Governance).

| Sprint | Focus Area & Core Deliverables | Planned Tasks | Completed Tasks | Completion Rate | Key Milestones & PR Highlights |
| :--- | :--- | :---: | :---: | :---: | :--- |
| **Sprint 1** (Weeks 1–2) | Project scaffold, base/core DB schema, email verification, auth flows, user management, rights dialog, main portal | 25 | 25 | **100%** | Repo & DB setup (`#16`, `#17`, `#19`), Core migrations (`#20`, `#21`), Auth & Password Reset (`#23`, `#38`, `#39`), User Management & Rights (`#48`, `#49`, `#58`), Main Portal (`#62`) |
| **Sprint 2** (Weeks 3–4) | Customer & Product CRUD, soft-delete/restore, historical pricing (`pricehist`), current-price queries, `audit_user()` wiring | 26 | 26 | **100%** | Customer & Product CRUD/soft-delete (`#197`, `#201`, `#202`, `#214`, `#215`, `#217`), Price History & Current-Price Lookup (`#192`, `#229`, `#234`), Audit Triggers & Session Wiring (`#213`, `#238`) |
| **Sprint 3** (Weeks 5–6) | Department & Job CRUD, Employee directory, sequential Job History, salary/HR RBAC redaction, DB indexing & backup | 26 | 26 | **100%** | Dept & Job CRUD (`#245`, `#247`), Employee & Job History (`#248`, `#250`, `#252`–`#254`), Salary/HR Redaction (`#224`, `#255`, `#256`), DB Views, Indexes & Backup (`#225`, `#227`, `#246`) |
| **Sprint 4** (Weeks 7–8) | Sales transactions (price-as-of-date), partial/full payments, transaction/customer balances, 7 reports, Audit Log diff viewer, final QA | 27* | 25 (+2 closeout) | **92.6%** *(100% dev/QA; 2 SM closeout tasks in final sign-off)* | Sales & Price-As-Of-Date (`#271`, `#272`), Payments & Balances (`#258`, `#295`, `#298`), 7 Reports & Print CSS (`#259`, `#268`, `#273`, `#296`), Audit Log Viewer (`#260`, `#270`, `#307`), QA Sign-Off (`#287` / `#167`) |
| **Total** | **Full End-to-End ERP System** | **104** | **102 (+2 closeout)** | **98.1% (100% Product Scope)** | All functional, security, and regression requirements delivered on schedule |

*\*Note: The remaining two `To Do` items in Sprint 4 (`S4-SM-03` Peer Evaluation collection and `S4-SM-05` Final Pre-Submission Audit) are administrative closeout tasks following the publication of this report.*

---

## 3. Architectural Highlights & Module Walkthrough

### 3.1 System Architecture Overview
- **Frontend:** Responsive multi-page web application (`landingpage.html`, `login.html`, `signup.html`, `forgotpassword.html`, `dashboard.html`, `/customers`, `/products`, `/hr`, `/sales`, `/reports`, `/users`, `/audit-logs`) hosted on Vercel with consistent design tokens, role badges (`Superadmin`, `Admin`, `User`), status pills, and print-friendly `@media print` layouts (`#268`).
- **Backend & Security:** RESTful API layer enforcing session authentication, server-side Role-Based Access Control (RBAC), per-report permission gating, and payload redaction for sensitive HR compensation data.
- **Database & Audit Layer:** Relational schema supporting soft-delete/restore lifecycles, temporal effective-dated records (`pricehist` and employee `jobhistory`), automated transaction numbering (`#299`), and database-level audit triggers bound to session actor context (`audit_user()`).

### 3.2 Completed System Modules (6 Guide Modules)

1. **Authentication, User Management & Granular RBAC (`/login.html`, `/signup.html`, `/forgotpassword.html`, `/users`)**
   - End-to-end registration with email verification, Superadmin approval queue (`Pending Registrations`), password reset workflow, account block/unblock controls, and granular per-module/per-report `Rights` assignment.
2. **Executive Dashboard (`/dashboard.html`)**
   - Live operational KPIs (`All-Time Sales Revenue`, `Total Customers`, `Products Catalog`, `Pending / Inactive Sales`), historical revenue trendline, sales status distribution, customer payment-term breakdown (`30D`, `45D`, `COD`), and latest sales transactions feed.
3. **Master Data: Customers, Products & Historical Pricing (`/customers`, `/products`)**
   - Full CRUD, search/filtering, and soft-delete/restore for Customer accounts and Product catalogs.
   - Effective-dated **Price History** (`pricehist`) with automated resolution of the active current price and historical price-as-of-date lookups.
4. **Human Resources & Compensation Governance (`/hr`)**
   - Tabbed management for **Employees**, **Jobs**, and **Departments**, including chronological **Job History** tracking (promotions, transfers, salary changes, separation dates) with strict server-side redaction of salary and job history payloads for unauthorized roles.
5. **Sales Order Processing, Payments & Customer Balances (`/sales`)**
   - Multi-line sales transaction entry (`TR000xxx`) resolving product prices as of the transaction date, payment allocation (`Paid`, `Partially Paid`, `Unpaid`), soft-delete/void workflows, and dedicated **Transaction Balances** and **Customer Balances** views.
6. **Operational Reports & System Audit Log Viewer (`/reports`, `/audit-logs`)**
   - **7 Built-In Operational Reports:** *Top Customers*, *Product Master List*, *Top Products*, *Active Employees*, *All Employees*, *Employee Job History*, and *Top Sales*—complete with date-range filters, `Top N` limits, `Print`, and `Save as PDF` support.
   - **Read-Only System Audit Logs:** Filterable by database table, date range, event operation (`INSERT`, `UPDATE`, `SOFT DELETE`), and actor email/employee number, featuring an interactive payload `Diff` drawer for full compliance traceability.

*(Recommended Visual Appendix: Embed cropped screenshots of `/landingpage.html`, `/dashboard.html`, `/customers`, `/products`, `/hr`, `/sales` [with populated rows], `/reports`, `/users`, and `/audit-logs` here if required by your course submission template.)*

---

## 4. End-of-Project Retrospective (Sprints 1–4)

### What Went Well
- **Incremental Vertical Slicing:** Structuring each sprint around complete database-to-UI slices (Auth in S1, Master Data in S2, HR in S3, Sales/Reports/Audit in S4) kept integration risk low and ensured a working build at every sprint review.
- **Database-First Integrity & Auditability:** Implementing `audit_user()` session wiring, foreign-key delete guards, and temporal queries (`current price` and `price-as-of-date`) at the database layer prevented business-logic drift across API endpoints.
- **Proactive Security & QA Verification:** Dedicated permission and regression suites in every sprint caught edge cases early—such as raw JSON API exposure of HR salary fields (`#127`) and direct API access to restricted reports (`#164`)—resulting in a 100% pass rate across all 136 final test cases.

### Challenges & How We Resolved Them
- **Temporal Data & Historical Pricing Accuracy:** Ensuring historical sales orders retained the exact product price active on the order date—even after subsequent price updates—required dedicated SQL date-window queries (`S2-DBA-02`, `S4-DBA-01`) and targeted test scenarios (`S4-TST-01`).
- **Cross-Role Field Redaction:** Hiding salary fields in the UI alone was insufficient; we updated backend serializers (`S3-DEV-08`) so unauthorized roles receive redacted payloads at the API boundary, verified via automated `403` and payload inspection tests (`S3-TST-04`).
- **Audit Actor Attribution Across Sessions:** Ensuring database triggers accurately captured the authenticated application user rather than a generic DB connection role required explicit session-context wiring (`S1-DBA-06`, `S2-DEV-09`, `S3-DEV-09`, `S4-DEV-09`).

### Key Lessons Learned
1. **Lock Down RBAC at the Serialization Layer Early:** Defining role-redaction rules alongside initial schema migrations saves rework when building downstream reporting and audit endpoints.
2. **Standardize Soft-Delete & Audit Conventions Across All Modules:** Establishing shared status conventions (`Active` / `Inactive` / `Deleted`) and unified audit triggers in Sprints 1–2 accelerated feature delivery in Sprints 3–4.
3. **Reconcile PR Links Continuously:** Updating the master Sprint Task Plan sheet as PRs merge—rather than only at sprint closeout—keeps traceability effortless during final submission audits.

---

## 5. Final QA Sign-Off Summary (`S4-TST-06` / `#167`)

Per the **Final Test Sign-Off Report (`S4-TST-06`)**, full functional, integration, security, and cross-module regression testing was completed on release candidate `v1.0.0-rc1` (`main` branch):

- **Total Test Cases Executed:** `136`
- **Passed:** `136` (**100% Pass Rate**) | **Failed:** `0` | **Blocked:** `0`
- **Open Critical/Major Defects (P1/P2):** `0`
- **Security & RBAC Checks Verified:**
  - HR salary & job history UI/API redaction & `403 Forbidden` mutation enforcement (Issue `#127` — Closed/Verified)
  - Per-report rights dialog & server-side `403 Forbidden` enforcement (Issue `#164` — Closed/Verified)
  - Audit log actor attribution & mutation trail completeness (Issue `#165` — Closed/Verified)
- **QA Release Status:** **APPROVED FOR FINAL PRESENTATION & SUBMISSION**

---

## 6. Final Closeout Checklist

- [x] **S4-TST-06:** Final Test Sign-Off Report completed (`#167`).
- [x] **S4-SM-04:** Sprint 4 showcase, Sprints 1–4 retrospective, and Final Project Report published (`#181`).
- [x] **Task Plan Reconciliation:** All Sprint 1–4 technical tasks reconciled with merged PR numbers and `Done` statuses.
- [ ] **S4-SM-03:** Collect final team peer evaluations.
- [ ] **S4-SM-05:** Complete final pre-submission repository & deliverables audit (`README`, `.env.example`, migration/seed/backup scripts, and release tag).