# Sprint 2 Review & Retrospective Report (`S2-SM-05` / `#105`)

**Task ID:** S2-SM-05 *(Issue body ref: S2-SM-04)*  
**Issue:** `#105`  
**Assignee:** Julienne Baltazar, Scrum Master  
**Dependencies:** `S2-TST-06`, `S2-SM-03`, `S2-DBA-05`  

---

## 1. Sprint 2 Review & Demo Checklist

**Demo Environment:** Integrated Sprint 2 Build running against seeded demo dataset (`S2-DBA-05`)  
**Release Gate Status:** Confirmed **0 open P1 defects** (`S2-TST-06`) prior to demo execution.

| Demo Area | Scope & Verification Flow | Seeded Dataset (`S2-DBA-05`) | Status |
| :--- | :--- | :--- | :--- |
| **Customer CRUD** | Create, search, view, and update customer profiles; verify field validation and unique constraints. | Verified on seeded customer records | Passed / Demoed |
| **Product Catalog** | Create, search, view, and update product catalog items; confirm SKU/code integrity and active status filtering. | Verified on seeded product catalog | Passed / Demoed |
| **Effective-Date Price History** | Add new price records with `effective_date`; verify historical price timeline ordering and lookup of active price as of target date. | Verified on multi-price seeded products | Passed / Demoed |
| **Soft-Delete & Restore** | Soft-delete active customer and product records (`deleted_at` populated), verify exclusion from default active lists, and restore cleanly. | Verified on seeded archive candidates | Passed / Demoed |
| **Per-Action Permissions** | Toggle Customer/Product/Price History View, Add, Edit, and Delete rights in Rights Dialog; confirm UI gating and `403 Forbidden` API enforcement. | Verified across Admin & restricted roles | Passed / Demoed |

---

## 2. Sprint 2 Velocity Comparison

| Metric | Planned | Completed | Notes |
| :--- | :---: | :---: | :--- |
| **Sprint 1 Velocity** | Baseline | 100% Core Auth & RBAC | Established initial DB schema, login/session flow, User Management, and Rights Dialog. |
| **Sprint 2 Velocity** | 100% Master Data & Pricing | 100% Master Data & Pricing | Delivered Customer CRUD, Product Catalog, Effective-Date Price History, Soft-Delete/Restore, and Per-Action Permissions with 0 open P1 bugs. |
| **Trend / Observations** | Stable throughput | On-track | Early completion of `S2-DBA-05` seeded data and clear API contracts enabled smooth QA sign-off (`S2-TST-06`) before demo. |

---

## 3. Sprint 2 Retrospective

### What Went Well (Wins)
- **Seeded Demo Dataset (`S2-DBA-05`):** Having realistic pre-seeded customers, products, and multi-date price histories eliminated manual data setup delays during QA and the live Sprint 2 review.
- **Consistent Soft-Delete & Permission Patterns:** Reusing Sprint 1's Rights Dialog framework for per-action Customer, Product, and Price History permissions kept UI and backend `403` enforcement uniform.
- **Zero P1 Defects at Demo Gate:** Cross-functional testing (`S2-TST-06`) caught and resolved edge cases around effective-date price lookups before the Sprint 2 presentation.

### Bottlenecks & Challenges
- **Late Dependency Handoffs:** Downstream frontend integration and QA execution waited on final API payload shapes for effective-date price history queries and soft-delete restore endpoints.
- **Test Data Alignment:** Initial QA edge-case checks required additional boundary price dates beyond the baseline seed script.

### Actionable Improvements for Sprint 3
1. **Prioritize Foundation Tasks Early (`S3-DBA-01..03` & `S3-UIX-01..03`):** Schedule all Sprint 3 DBA migrations/seeds and UI/UX wireframes in **Week 5 Days 1–4** so DEV tasks are never blocked.
2. **Freeze API Contracts Before Mid-Sprint:** Document request/response schemas and `400`/`403`/`409` status codes in issue descriptions prior to frontend and QA test authoring.
3. **Expand Seed Scripts for Edge Cases:** Include boundary dates, inactive/archived records, and multi-role users in Sprint 3 seed data from day one to accelerate HR, Job History, and permission testing.