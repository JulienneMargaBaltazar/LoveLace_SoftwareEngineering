# Test Cases: S3-TST-06 - Bug Reports and Fix Verification (#129)

**Task ID:** S3-TST-06  
**Assignees:** Julienne Baltazar (Tester), Jasmin Bautista (DBA)  
**Dependencies:** S3-TST-01 through S3-TST-05  

---

## Functional Acceptance Criteria & Guardrails Coverage
- **Requirement 1:** Every bug report includes reproduction steps, role/permission context, expected vs. actual behavior, and API/screenshot evidence.
- **Requirement 2:** All Critical and High bugs are verified fixed and closed before Sprint 3 demo.
- **Technical Guardrail:** Re-run affected permission and timeline regression tests after bug-fix PRs merge.

---

## Detailed Verification Procedures

### TC-S3-06-01: Bug Report Documentation & Evidence Audit
- **Preconditions:** One or more defects have been identified during execution of `S3-TST-01` through `S3-TST-05`.
- **Step-by-Step Instructions:**
  1. Open GitHub Issues and filter for all Sprint 3 bug reports.
  2. Open each bug issue and check its body against the mandatory reporting template:
     - Clear, numbered **Steps to Reproduce**.
     - **Role & Permission Context** (exact user role and toggled rights active during the test).
     - **Expected Behavior** vs. **Actual Behavior**.
     - **Evidence** (attached UI screenshot and/or raw API request/response JSON payload + HTTP status code).
     - **Severity Label** (`Critical`, `High`, `Medium`, or `Low`).
  3. Update any incomplete bug tickets before moving them to developer triage.
- **Expected Output:**
  - Step 2–3: 100% of Sprint 3 bug reports contain complete reproduction steps, permission context, expected vs. actual results, severity labels, and visual/API evidence.

---

### TC-S3-06-02: Critical & High Severity Bug Triage Gate
- **Preconditions:** All Sprint 3 test suites (`S3-TST-01` to `S3-TST-05`) have completed initial test runs.
- **Step-by-Step Instructions:**
  1. Filter GitHub Issues in the project board by `Sprint 3` and labels `Critical` or `High`.
  2. Review the status of every matching issue.
  3. Confirm that for every `Critical` or `High` issue, a corresponding bug-fix PR has been merged and the issue has passed QA verification.
- **Expected Output:**
  - Step 3: Zero open/unresolved `Critical` or `High` severity issues remain prior to the Sprint 3 demo/sign-off.

---

### TC-S3-06-03: Bug Fix Verification & Affected Area Regression Re-Run
- **Preconditions:** Developer bug-fix PRs have been merged and deployed to the test environment.
- **Step-by-Step Instructions:**
  1. For each resolved bug issue, follow the exact **Steps to Reproduce** documented in the ticket using the same role/permission context.
  2. Inspect both the UI behavior and DevTools Network API payloads to confirm the root cause is resolved.
  3. Re-run related test cases from `S3-TST-03` (Job History timeline/effective dates) and `S3-TST-04` (HR permissions & salary redaction) that touch the modified code paths.
  4. Document verification results (screenshot/payload) in a comment on the GitHub issue and close the issue.
- **Expected Output:**
  - Steps 1–2: The reported bug no longer reproduces under the original conditions.
  - Step 3: Related permission and timeline regression test cases pass with no newly introduced side effects.
  - Step 4: Verified bug issues are formally closed with verification notes.