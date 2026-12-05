# Sprint 3 Mid-Sprint Check & Impediment Log (`S3-SM-02` / `#140`)

**Task ID:** S3-SM-02  
**Issue:** `#140`  
**Assignee:** Julienne Baltazar, Scrum Master  
**Dependencies:** `S3-SM-01`  

---

## 1. Week 5 / Day 5 Mid-Sprint Health Check

| Track / Area | Scope Assessed | Week 5 Status | Health / Notes |
| :--- | :--- | :--- | :--- |
| **DBA Views & Constraints** | HR schema updates, foreign keys, views, and `audit_log` triggers (`S3-DBA-01..03`). | Completed / Merged | Merged on schedule in Week 5 Days 1–4; unblocked DEV tasks. |
| **UIX Mockups & States** | HR module wireframes, employee forms, timeline & restricted UI states (`S3-UIX-01..03`). | Completed / Shared | Mockups delivered on time for frontend implementation. |
| **Department & Job CRUD** | Backend endpoints and UI views for Department & Job management + delete guards. | In Review / Merged | Core CRUD complete; PR review turnaround monitored. |
| **Employee List & Form** | Employee search, pagination, profile form, `app_user.empno` linking, and separation dates. | In Progress | On track for Week 6 QA handoff; dependencies unblocked. |

---

## 2. Impediment & Blocker Tracker

| Impediment ID | Description / Cross-Role Blocker | Affected Tasks | Owner | Target Resolution Deadline | Status |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `IMP-S3-01` | API response payload alignment for masked salary/job-history fields when permission is denied. | `S3-DEV-05`, `S3-UIX-06`, `S3-TST-03` | Backend Lead / Scrum Master | Week 5, Day 5 (EOD) | Resolved |
| `IMP-S3-02` | PR review queue turnaround check to ensure no PR sits unreviewed for `>24 hours` entering Week 6. | All Sprint 3 DEV/DBA PRs | Scrum Master / Role Leads | Ongoing (`<24h` SLA) | Monitoring |

---

## 3. PR Review Escalation Guardrail (`>24 Hours` SLA)
- **Guardrail Rule:** Any Pull Request remaining unreviewed for **`>24 hours`** is flagged by the Scrum Master and escalated to the corresponding role lead to prevent Week 6 QA bottlenecks.
- **Audit Action:** Reviewed open PR timestamps on Week 5 Day 5; assigned reviewers to all pending PRs and confirmed zero stale (`>24h`) PRs blocking Week 6 QA execution.