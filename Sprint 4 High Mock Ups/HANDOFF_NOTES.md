# S4-UIX-04 · High-fidelity mockups and developer handoff

**Assignee:** Kate Ayap, UI/UX Designer  
**Dependencies:** `S4-UIX-01`, `S4-UIX-02`, `S4-UIX-03`  

> **Delivery:** Nineteen selected `1440 × 1024` desktop mockups restyled in place, preserving existing records, amounts, report grouping, and restricted states. This is a design handoff, not a running application or a claim that backend permissions have been implemented.

---

## 1. Reference and identity

- Use the supplied finished **User Management** screen’s lavender workspace, white sidebar, indigo headings/table headers, muted-purple primary actions, rounded white panels, and subtle shadows.
- **Branding:** Retain **HOPE, Inc. ERP** branding rather than copying the reference’s *LoveLace* name. Sidebar identity is `HOPE, Inc. ERP / by HOPE`.
- Existing avatar imagery is reused; `Current account` is a placeholder for the authenticated identity.
- Use readable dark information-banner text rather than copying pale/white text from the reference where contrast would be inadequate.
- Linked sidebar, logo, table, and badge instances remain linked; shared main-component definitions were not edited.
- Palette values below are a handoff contract, not a newly published library. No native interactions were added in this visual restyle.

---

## 2. Mockup inventory

| Area | Screens |
| :--- | :--- |
| **Sales / line items** | New Sale and dynamic lines |
| **Balances** | Per-Transaction, Per-Customer |
| **Payments** | Record Payment modal |
| **Analytical reports** | Top Customers, Top Products, Top Sales |
| **Operational reports** | Product Master, All Employees, Active Employees, Job History |
| **Restricted reports** | Job History, Product Master, Active Employees, All Employees, Top Customers, Top Products, Top Sales |
| **Audit** | Superadmin Audit Log Viewer, summary and expanded before/after detail |

> **Note:** Source sample data, repeated rows/ranks, and placeholder account names are retained rather than silently rewritten. Replace illustrative content with validated fixtures before production; do not treat it as audited accounting data.

---

## 3. Visual palette

| Role | Value |
| :--- | :--- |
| **Workspace** | `#F5EDFF` |
| **Surface** | `#FFFFFF` |
| **Brand / heading ink** | `#30256B` |
| **Body ink** | `#252A30` |
| **Secondary ink** | `#625B82` |
| **Primary action** | `#625B9E` |
| **Table header** | `#2D2863`, white text |
| **Decorative card / row boundary** | `#DBD1F6` |
| **Input / secondary-control boundary** | `#8B7DB6` |
| **Selection / readonly tint** | `#F0EAFC` |
| **Information surface** | `#EDF3FF` |
| **Success** | `#17683D` on `#DDF7E7` |
| **Warning** | `#7A4B00` on `#FFF3CF` |
| **Neutral status** | `#51496A` on `#EEEAF7` |
| **Error / overdue** | `#A52638` on `#FDECEE` |

### Type, sizing, and hierarchy
- **Typography:**
  - **Roboto UI:** Page headings `24 px` Bold; sections `20–22 px` Bold; panel titles `16 px` Medium/Bold; body `14–16 px`; helpers `12–14 px`; table headings `13–14 px` Medium.
  - **Roboto Mono:** Monetary data `14 px` Regular; summary values `22–24 px` Bold. Preserve tabular/equal-width digits with any font fallback.
- **Layout & Dimensions:**
  - **Sidebar:** `256 px` | **Main padding:** `32 px` top, `40 px` horizontal.
  - **Border Radii:** White cards `12 px`; summary cards `10 px`; modal `16 px`; controls `4 px`; status pills `999 px`.
  - **Spacing Scale:** `4 / 8 / 12 / 16 / 20 / 24 / 32 / 40 px`.
  - **Control Heights & Targets:** Compact table actions `~32 px` high, regular controls `34–40 px`, payment amount input `52 px`. Interactive targets must be at least `24 × 24 px` even where glyphs are smaller.
- **Elevation & Shadows:**
  - **Card shadow:** `x0 y4 blur16`, `#30256B` at `7%`.
  - **Primary action:** `x0 y3 blur8`, `#30256B` at `15%`.
  - **Modal:** `x0 y16 blur48`, `#251D50` at `22%`; backdrop `#251D50` at `40%`.
- **Action Hierarchy:**
  - **Primary actions** commit or apply: *Save Sale*, *Record Payment*, *Apply filters*.
  - **Secondary actions** are white with purple outline/label: *Cancel*, *Reset*, *Print*, and non-primary row actions.
  - Do not disguise destructive actions as save actions. Disabled exports remain visibly subdued with a readable adjacent permission explanation.

---

## 4. Exact currency and date formatting

### Currency
- Selected balance examples are USD. Default USD display: `$1,234.50`, `$0.00`, `−$100.00` (Unicode minus `U+2212` before the symbol).
- Use `en-US` grouping, a period decimal separator, exactly two decimal places, and no space after `$`. Preserve real tenant/transaction currency; never infer USD from a dollar symbol alone or convert values silently.
- Right-align numeric/currency columns and their headings; use tabular lining digits. Keep symbol and amount together.
- Amount inputs accept a plain decimal while editing (`50.00`), label the currency, and format on blur. Reject non-finite values, ambiguous separators, unsupported characters, and payment precision beyond two decimals; do not silently round an over-precise payment.
- Use decimal arithmetic or integer minor units, not binary floating-point totals. Preserve authoritative catalog precision.
- **Proposed accounting presentation:** `line subtotal = quantity × effective unit price` (rounded half-up to two decimals per line); `billed = sum of line cents + tax/adjustment cents`; `paid = posted, non-voided payments`; `due = billed − paid`. Confirm backend accounting/rounding policy before release. A displayed deduction does not permit a negative payment.
- **Specimen reconciliation:** `T-003` billed `$234.50`, paid `$100.00`, due `$134.50`. Entering `$50.00` previews `$84.50` due. A preview is not a posted payment or changed ledger.

### Dates
- **Form/table date values and placeholders:** `YYYY-MM-DD`, for example `2026-11-05`. Validate real calendar dates. Date-only sales/due/payment values must not shift through timezone conversion.
- **Audit and generated-at timestamps:** `YYYY-MM-DD HH:mm:ss UTC`, for example `2026-11-05 10:42:16 UTC`. Freeze one timestamp per export.
- **Ranges:** Inclusive. Show `From X onward` or `Through Y` for one-sided bounds; `All dates` only for a truly unbounded resolved query. Display any applied backend default range explicitly.
- **Snapshots & Top N:** Snapshot reports show snapshot time/status/search, not a fictitious date range. `Top N` applies only to analytical reports.

---

## 5. Status semantics and WCAG AA

Status labels must remain literal text as well as color. Derive them from authoritative data. **Overdue** is a display precedence, not evidence that no payment was made. **Active/Inactive** describe lifecycle, not payment state.

| State / role | Meaning | Foreground / background | Contrast |
| :--- | :--- | :--- | :--- |
| **Paid** | Due = 0; handle credits separately | `#17683D` / `#DDF7E7` | `6.01:1` |
| **Partial** | Paid > 0, due > 0, not overdue | `#7A4B00` / `#FFF3CF` | `6.69:1` |
| **Unpaid** | Paid = 0, due > 0, not overdue | `#51496A` / `#EEEAF7` | `7.07:1` |
| **Overdue** | Due > 0 and due date before as-of date; overrides Partial/Unpaid label | `#A52638` / `#FDECEE` | `6.27:1` |
| **Active** | Record lifecycle | `#17683D` / `#DDF7E7` | `6.01:1` |
| **Inactive** | Record lifecycle | `#51496A` / `#EEEAF7` | `7.07:1` |
| **Table headings** | Includes nested tables | `#FFFFFF` / `#2D2863` | `13.16:1` |
| **Primary actions** | White label on purple | `#FFFFFF` / `#625B9E` | `5.98:1` |
| **Secondary text** | Helpers on white | `#625B82` / `#FFFFFF` | `6.29:1` |
| **Control boundary** | Outline on white | `#8B7DB6` / `#FFFFFF` | `3.68:1` |

- These WCAG sRGB luminance ratios measure the exact opaque pairs. Text pairs exceed `4.5:1` for normal text.
- Do not reduce active-status opacity. Decorative card borders are not the sole interactive boundary. Disabled controls may be subdued; their explanation remains normal contrast. These measurements are not full accessibility certification.
- **Focus & Keyboard Navigation:** `2 px` `#625B9E` outline with `2 px` offset. Implement visible keyboard focus, tab selected semantics/keyboard navigation, field labels/descriptions, and live announcements. The payment modal traps focus, announces its heading, supports `Escape` before commit, and returns focus to its invoking control. Never rely only on color, hover, or a status dot.

---

## 6. Button-gating contract

> Capabilities below are logical design requirements, not asserted existing API identifiers. Map to actual permission names and enforce on the server. A visible account/role label is not authorization. Recheck rights before writes and exports.

| Control | Enabled / visible condition | Blocked / pending behavior |
| :--- | :--- | :--- |
| **Save Sale** | Correct Create/Edit Sale capability, editable transaction, no pending write | Submit validates and focuses first error. During commit show `Saving…` and prevent duplicates; preserve entries on failure |
| **Add/remove line, product/quantity editing** | Same sale-edit eligibility | Hide mutation actions in read-only views. Price stays catalog-derived/read-only. Block commit while prices are stale/loading/failed |
| **Record Payment row action** | Payment-create capability, `due > 0` and server-confirmed transaction eligibility | Paid rows show *View details*. Do not expose enabled payment mutations without rights |
| **Modal Record Payment** | Eligible transaction; required fields valid; `amount > 0` and `≤ refreshed due`; no pending commit | Disabled when invalid/pending. Label `Recording…` while submitting; idempotency required |
| **Cancel** | Not in an irreversible commit phase | Confirm dirty discard. Cancelling a request must not imply an already-posted payment was reversed |
| **Balance tabs** | Balance-view capability | Preserve shared as-of and permitted filters across Per-Transaction / Per-Customer |
| **Apply filters** | View capability and valid range/Top N | Keep prior results until a valid query completes; show loading/recoverable failure states |
| **Print / Save as PDF** | Specific report View right plus any separate export right; valid query and complete authorized snapshot | Locked states expose no data/totals and disabled exports. Recheck rights before rendering |
| **Audit viewer / expanded detail** | Authenticated Superadmin and applicable audit-view policy | Deny ordinary users, including direct navigation. Events and before/after values are read-only |

- UI disabling is not a security boundary. Remove sensitive cached results/print documents when access changes.
- A direct browser `Print` command must not reveal restricted rows. Stale authorization returns an explicit access-denied state.

---

## 7. Validation error states

Place a `12–14 px` `#A52638` error below the field, with a `1 px` `#A52638` boundary and optional `#FDECEE` surface. Keep label, entered value, and correction instructions. Associate error text with the field’s accessible description and invalid state. Errors cannot rely on a red border alone. Submit-time multi-field failures get a summary and focus on the first invalid field. Never erase the form on failure.

| Failure | Exact message / required response |
| :--- | :--- |
| **Missing sales date** | `Enter a sales date.` |
| **Invalid calendar date** | `Enter a valid date in YYYY-MM-DD format.` |
| **Missing customer / salesperson** | `Select a customer.` / `Select a salesperson.` |
| **Product missing on a partially entered line** | `Select a product for this line.` *(A fully untouched add-row placeholder is not a sale line)* |
| **Quantity ≤ 0 or fractional** | `Enter a whole-number quantity greater than 0.` *(Apply any server quantity/inventory cap)* |
| **No completed lines** | `Add at least one line item before saving.` |
| **No applicable catalog price** | `No price is available for this product on the selected sales date. Choose another date or product.` *(Block Save)* |
| **Sales date changes prices** | `Recalculating prices for YYYY-MM-DD…` *(Keep quantities; update effective-date labels/totals together. Failed/stale prices keep Save blocked)* |
| **Empty payment amount** | `Enter a payment amount.` |
| **Zero/negative amount** | `Enter an amount greater than $0.00.` |
| **More than two payment decimals** | `Enter an amount with no more than 2 decimal places.` |
| **Amount exceeds refreshed due** | `Amount cannot exceed the remaining balance of $134.50.` *(Substitute the authoritative current balance, not this example)* |
| **Invalid/missing payment date** | `Enter a valid payment date in YYYY-MM-DD format.` |
| **Future payment date** | *Proposed default:* `Payment date cannot be in the future.` *(Confirm whether future-dated payments are permitted before release)* |
| **Missing method** | `Select a payment method.` |
| **Missing reference when method requires one** | `Enter the reference required for this payment method.` *(Otherwise keep reference optional; the Bank transfer specimen alone is not proof of a mandatory-reference policy)* |
| **Concurrent payment / stale balance** | `The balance has changed. Review the updated amount before recording payment.` *(Refresh summary; never silently clamp or duplicate payment)* |
| **Duplicate request** | Return the existing confirmed result using idempotency, not a second post |
| **From after To** | `End date must be on or after the start date.` |
| **Invalid Top N** | `Enter a whole number from 1 to 100.` *(Proposed design limit; confirm actual configured backend maximum)* |
| **No matching rows** | `No records match the applied filters.` *(Retain filter context and offer Reset; this is not a system error)* |
| **Lost permission** | `You no longer have access to this report.` *(Clear sensitive results and disable exports)* |
| **Failed save** | `We couldn’t save your changes. Your entries are preserved. Try again.` *(Use operation-specific wording and retain inputs)* |

> Error copy/behavior is specified here. Additional error variants are not claimed as separately rendered or interactive mockups.

---

## 8. Area-specific handoff

- **Sales / lines:** Auto-numbered ID is read-only and confirmed by the server on save. Sale header stays above lines. Product selection resolves catalog price as of sales date; show an effective-date label per line and retain the repricing notice. Repricing must not display mixed old/new totals. Grand total follows completed lines and authoritative adjustments.
- **Payments / balances:** Keep billed, paid, and due prominent above amount input. Remaining after payment is a preview. On successful posting, announce success, close, and refresh transaction/customer totals/status from authoritative data. On failure keep dialog and inputs. Server eligibility is separate from the display payment-status label.
- **Reports:** Four operational destinations remain grouped separately from three analytical destinations. Analytical reports use date/Top N; Job History uses employee/effective dates; snapshot reports use status/search. Locked destinations, report headings, and access explanations must agree. Locked states contain no report records or totals.
- **Audit:** Filters cover table, actor, action, and inclusive date range. Summary counts follow current filters. Expansion shows event/request identifiers, permitted IP metadata, actor/time, table/record, and field-level before/after values. Expansion must not mutate an event or bypass access checks. Preserve context when collapsing.

---

## 9. Print/PDF is a separate visual mode

- Do not propagate the lavender workspace or dark header fills to paper.
- Preserve the separate `S4-UIX-06` contract: white paper, black/gray ink, no sidebars/filter controls, repeating report/table headers, safe row breaks, and true page counts.
- That task’s approved print branding/generation metadata is independent of the screen-brand treatment and should not change without product approval.
- Restricted reports remain protected in Print/PDF and direct browser `Print`.

---

## 10. Acceptance checklist and product confirmations

- [ ] All nineteen screens share the palette, type, hierarchy, active navigation, and status treatment.
- [ ] Currency uses grouped two-decimal tabular values; dates/placeholders use `YYYY-MM-DD`; timestamps are explicit UTC. Source amounts/reconciliations are preserved.
- [ ] Final rendered table headers and badges meet the specified ratios; validate keyboard focus, labels, modal behavior, and target sizes.
- [ ] Server permission checks, pending states, idempotency, validation, and permission-loss behavior match the gating table.
- [ ] Repricing, stale/concurrent payments, and write failures preserve or safely refresh the correct state.
- [ ] No restricted records leak through view, cache, or print paths.
- [ ] Replace repeated/placeholder wireframe records only with validated fixtures, not invented accounting data.

> **Confirm before release:** Actual backend capability names; maximum Top N; future payment policy; catalog precision/rounding; method-specific reference requirements; tenant currency/timezone. The static high-fidelity delivery does not resolve these business policies by assumption.
