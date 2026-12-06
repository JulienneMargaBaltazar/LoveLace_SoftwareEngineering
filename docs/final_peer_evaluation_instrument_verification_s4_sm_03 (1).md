# Final Peer Evaluation Instrument & Verification (`S4-SM-03`)

## 1. Document & Task Metadata

| Field | Value |
| :--- | :--- |
| **Project** | LoveLace ERP (Sprints 1–4) |
| **Task ID** | `S4-SM-03` (GitHub Issue `#180`) |
| **Assignee** | Baltazar, Julienne (Scrum Master) |
| **Evaluation Instrument** | Google Form: `LoveLace ERP — Final Peer Evaluation (S4-SM-03)` (generated via Apps Script `createLoveLacePeerEvaluationForm3Members`) |
| **Confidentiality Guardrail** | Individual peer feedback submissions and raw respondent-to-teammate scores are kept confidential and excluded from repository files |

## 2. Team Roster & Submission Workflow

| Step / Item | Details | Notes |
| :--- | :--- | :--- |
| **Team Roster (4 Members)** | Ayap, Kate; Baltazar, Julienne; Bautista, Jasmin; Sarcilla, Janelle | Each member evaluates their `3` teammates across the full project (Sprints 1–4) |
| **Step 0 — Evaluator Info** | `Your Name & Role` (Required text field) | Identifies the person submitting the evaluation |
| **Step 1 — 1st Member** | `1st Member Being Evaluated` + `12` rating scales (`1–5`) | First teammate evaluation block |
| **Step 2 — 2nd Member** | `2nd Member Being Evaluated` + `12` rating scales (`1–5`) | Second teammate evaluation block |
| **Step 3 — 3rd Member** | `3rd Member Being Evaluated` + `12` rating scales (`1–5`) | Third teammate evaluation block |
| **Expected Total Submissions** | `4` form submissions (`1` per team member) | Covers all peer evaluations without raw score exposure in the repo |

## 3. Scoring Scale & Totals

| Scoring Metric | Formula / Rule | Maximum Value | Percentage Basis |
| :--- | :--- | :--- | :--- |
| **Single Criterion Rating** | Scale from `1` (`Low`) to `5` (`High`) | `5` points per criterion | — |
| **Per-Teammate Score (Single Evaluator)** | Sum of `12` criteria (`4` Communication + `4` Technical + `4` Other) | `60` points | `100%` (`Score / 60`) |
| **Combined 3-Peer Score** | Sum of scores across `3` peer evaluators for one teammate | `180` points | `100%` (`Combined Score / 180`) |

## 4. Peer Evaluation Instrument Criteria

| Category | Criterion ID & Name | Instrument Description (2 Sentences) | Scale |
| :--- | :--- | :--- | :--- |
| **Communication** | `1.1` Clarity & Responsiveness | Shares clear, accurate updates on progress, blockers, and deliverables across team channels. Responds reliably within a reasonable timeframe during sprints and handoffs. | `1–5` |
| **Communication** | `1.2` Sprint Ceremonies & Task Tracking | Participates actively in sprint planning, check-ins, reviews, and retrospectives. Keeps task statuses, assignments, and issue or PR references up to date. | `1–5` |
| **Communication** | `1.3` Cross-Role Coordination | Coordinates smoothly across UI/frontend, backend/API, database, and QA handoffs. Helps align dependencies early so teammates are not blocked. | `1–5` |
| **Communication** | `1.4` Feedback & PR/Review Collaboration | Provides constructive, actionable feedback during code reviews, testing, and design checks. Receives critiques and course corrections openly and professionally. | `1–5` |
| **Technical** | `2.1` Artifact / Code Quality & Completeness | Delivers clean, well-structured work—such as code, database schemas/queries, UI screens, test cases, or docs—that fulfills acceptance criteria. Leaves deliverables in a working, complete state for integration. | `1–5` |
| **Technical** | `2.2` Adherence to Guardrails & Standards | Follows agreed project conventions, branch/PR workflows, and security or permission rules. Respects data privacy, auditability, and secret-hygiene guardrails with no leaked credentials or `.env` files. | `1–5` |
| **Technical** | `2.3` Testing, Debugging & Regression Care | Tests functionality thoroughly across normal cases, edge cases, and error states. Debugs issues carefully and avoids introducing regressions into existing features. | `1–5` |
| **Technical** | `2.4` Problem-Solving & Initiative | Investigates root causes and proposes practical solutions when hitting technical hurdles. Takes initiative to unblock tasks and improve stability without waiting to be asked. | `1–5` |
| **Other** | `3.1` Reliability & Accountability | Follows through consistently on assigned tasks and sprint commitments. Flags delays, scope risks, or capacity issues early so the team can adjust. | `1–5` |
| **Other** | `3.2` Workload Balance & Teamwork | Contributes a fair share of effort across the full project timeline. Steps in to support teammates during crunch periods and fosters a collaborative team atmosphere. | `1–5` |
| **Other** | `3.3` Documentation & Reproducibility | Provides clear context, PR summaries, setup steps, or verification notes for their work. Makes it straightforward for teammates and reviewers to understand and reproduce results. | `1–5` |
| **Other** | `3.4` Overall Contribution | Reflects the overall value and dependability of this teammate’s contributions to the completed LoveLace ERP system. Considers their combined impact across all four sprints. | `1–5` |

## 5. Acceptance Criteria & Guardrail Verification

| Item Type | Requirement / Guardrail | Status | Verification Notes |
| :--- | :--- | :--- | :--- |
| **Functional Acceptance** | **Requirement 1:** Distribute peer evaluation forms/templates with clear submission deadlines to all team members. | `[ ]` / `[x]` | Distributed to all 4 team members; deadline: `TBD` |
| **Functional Acceptance** | **Requirement 2:** Confirm 100% completion and securely compile/submit evaluations per course/project guidelines. | `[ ]` / `[x]` | Target: `4 / 4` submissions received and compiled per guidelines |
| **Technical Guardrail** | **Guardrail:** Maintain confidentiality of individual peer feedback submissions. | `[x]` | Raw scores and individual responses excluded from public repo files |