

# S4-UIX-05 · Final UI/UX walkthrough & developer handoff

---

##FIGMA LINK: https://www.figma.com/design/NrTBDfBsiYar4atEQhihN1/Wireframes_LoveLace?node-id=339-40072&p=f&t=1nlNM0WySUNLetLV-0

**Review owner:** Kate Ayap, UI/UX Designer  
**Dependency:** `S4-DEV-08` — completion/build availability not established in this review  
**Scope:** Selected Sprint One–Four boards; User Management, Customer, Product, HR, Sales & Payments, Reports, and Audit Viewer (seven named areas; Audit treated as a cross-cutting admin area).  

> **Status:** Design walkthrough completed. Final-polish corrections are **OPEN**. Not approved for final presentation / zero-overflow sign-off yet.

---

## 1. What was reviewed

| Sprint | Desktop screens checked | Additional review coverage |
| :--- | :---: | :--- |
| **Sprint One** | 29 | User Management, Customer, Product, HR, Sales, Reports; 8 standalone dialog/detail frames and 3 table instances inventoried; 6 module screens and both Rights dialogs visually inspected. |
| **Sprint Two** | 4 | Customer/Product empty and no-search-results screens; delete/restore modals, blocked-delete drawers and alerts. |
| **Sprint Three** | 16 | HR directory, profile/history, edit-entry, restricted/read-only, empty/search states; 27 dialog assets (10 modals, 17 drawers) checked; 9 screens and 2 dialog assets visually sampled. |
| **Sprint Four** | 32 | Sales, balances, receivables, Record Payment, report access/results, audit list and `UPDATE`/`INSERT`/`DELETE` detail, semantic statuses, empty states and blocked deletion. |
| **Total** | **81** | Authored desktop widths are `1440 px`. Decorative selected `Rectangle 11` was excluded from screen coverage. |

### Method and evidence boundary
- Screen inventory and visible text/action containment checks covered the authored desktop roots. Representative module/state screenshots informed the visual walkthrough; this is not a claim that every sublayer received an individual visual inspection.
- No rendered primary action was confirmed outside its authored desktop root. This is not a zero-overflow pass at narrower or shorter viewports.
- Intentional truncation, hidden duplicate layers, and scrolling JSON content were excluded from user-facing overflow defects. Audit JSON viewports are configured for vertical scrolling; the clipped JSON below their visible area is intentional.
- All four selected sprint subtrees contain zero native prototype interactions. Navigation destinations, keyboard behavior, permissions, and real save/delete/export behavior cannot be verified from these static boards. This does not establish a broken production route.
- Existing UI designs were not changed during this walkthrough. Findings were logged as per-element annotations, with one canvas summary per sprint. No fix is marked verified until its correction and retest are evidenced.

---

## 2. Cross-module consistency assessment

| Area | Observed | Disposition |
| :--- | :--- | :--- |
| **Sidebar** | `256 px` width is consistent in the reviewed desktop families. Module labels/order and branding vary by sprint/role; one selected User Management item is invisible. | `F01`, `F07`, `F08`. Confirm permission-aware map rather than globally adding items. |
| **Table spacing** | Common card width is `1104 px` with `12 px` corners. Sprint One lists use `44 px` headers / `64 px` rows; Sprint Four balances use `38 px` headers / `48 px` rows. | `F19`: agree named standard/compact variants or normalize intentionally. |
| **Modals / drawers** | Purple primary actions and grouped footer actions recur. Rights dialogs are taller than desktop frames; payment dialog and audit drawer need laptop-height specifications. | `F03`–`F05`, `F14`. Require viewport-bounded overlays and reachable dismiss/footer actions. |
| **Empty states** | Useful title, explanation, and next action are present; search no-results offers **Clear Filters**. | `F11`, `F16`, `F17`: correct counts and entity-specific wording. |
| **Buttons / status** | Add/create actions are generally in upper-right toolbars; form/modal actions are grouped. Status colors have text in later Sales designs. | `F10`, `F12`, `F13`: correct semantic label and destructive/restore wording. |
| **Content polish** | Report demo rows, HR metadata, and department deletion copy need correction. | `F06`, `F15`, `F18`; use approved data and deletion semantics. |

---

## 3. Final-polish log

> **Note:** All entries below are **OPEN**; no correction/retest is claimed.  
> - **P1** = presentation/accessibility or reachability blocker / high-risk acceptance gap  
> - **P2** = required usability/content consistency correction  
> - **P3** = standardization/source-of-truth decision  
> **Review owner:** Kate Ayap | **UI implementation owner:** to be assigned by development.

| ID / Priority | Finding and evidence | Required correction / verification |
| :--- | :--- | :--- |
| **F01 · P1** | **User Management Admin:** selected User Management menu has white fill and white label/icon; it renders as a blank navigation gap. | Restore deep-purple selected surface with readable on-primary text/icon. Check selection visibility against other roles. |
| **F02 · P1** | **Same Admin screen:** permission guidance is white on pale blue (`#EDF5FF`), nearly unreadable. | Use approved dark on-soft text and recheck text contrast. |
| **F03 · P1** | **Rights dialog A and Rights dialog B** are about `650×1180 px`; footer starts near `y=1106`; no descendant scroll region is authored. | Bound modal height to viewport, scroll permission body, retain accessible title/close/footer; retest short laptop heights. |
| **F04 · P1** | **Rights dialog A** has its header hidden (`visible=false`), so title and dismiss control are absent. | Restore a visible titled/dismissible header, or document an approved full-page alternative. |
| **F05 · P1** | **Record Payment dialog** is `768 px` tall at `y=128` in a `1024 px` screen. **Audit detail drawer** is fixed at `1024 px`, footer `y=948`; only JSON panels scroll. **HR pages** reach `1278 px` without authored scrolling. | Define responsive viewport-height behavior, body/page scrolling, and reachable footer actions. These are concrete design geometry risks, not verified runtime clipping. Validate all target viewports. |
| **F06 · P1** | **Top Customers** repeats `C-003`, employee text `"E-002 --- Juan Reyes"` in `CUSTOMER NAME`, and ranks `1/2/2`. **Top Products** repeats identical `P-001` rows, all rank `1`. | Replace with approved entity-correct demo data; confirm aggregation/ranking/tie behavior; validate matching export output. Do not invent business records. |
| **F07 · P2** | Sprint Four wordmarks/subtitles use **HOPE** while the supplied high-fidelity baseline uses **LoveLace**. Earlier HR profile / edit-entry screens also retain older gray wordmark/square cards. | Normalize approved product branding and shared surface/radius treatment. Confirm real account/email data before altering it. |
| **F08 · P2** | **Same-role sidebar differs:** Customer Admin places *Reports* before *User Management*; User Management/Product Admin reverse the order; HR/Sales Admin examples omit *User Management*. | Agree one permission-aware navigation map/order with development; omissions may be intentional access rules. |
| **F09 · P2** | **HR Jobs Admin** has white page canvas, unlike lavender module canvases with white table cards. | Align canvas/surface distinction to approved high-fidelity baseline. |
| **F10 · P2** | **Sales Superadmin** has a pink/red restorable row with `"Active"` badge text and **Restore** action. | Use the actual approved Voided/Soft-Deleted label; status must never rely on color alone. |
| **F11 · P2** | All four Sprint Two empty/no-results screens retain `"Showing 1–8 of 1,248"` and `"Page 1 of 10."` | Show accurate zero results; hide or disable pagination. Retest after clearing search/filters. |
| **F12 · P2** | **Restore Product modal** primary CTA reads `"Restore Customer."` | Change to `"Restore Product"` and check title/action/entity agreement. |
| **F13 · P2** | **Product blocked-delete drawer** tells users to reassign dependencies to `"another customer."` | Use the actual product dependency and resolution rule; confirm destination/action label. |
| **F14 · P3** | **Restore Customer modal** uses white surface while peer delete/restore dialogs are pale lavender. | Standardize modal surface or document intended hierarchy/variant. |
| **F15 · P2** | **HR read-only profile and profile/history** show `"Senior Software Engineer"` in *Department* and *Hire Date*. | Correct field bindings/content using authoritative employee data; verify profile variants. |
| **F16 · P2** | **Employee empty and employee no-results** placeholders say `"Search customers…"`. | Use `"Search employees…"`. |
| **F17 · P2** | **Department empty and department no-results** tables retain `JOB CODE`. | Apply approved department identifier label, e.g. `DEPARTMENT CODE`, consistent with schema. |
| **F18 · P2** | **Delete Department modal** has joined `"Engineering’This…"` and ambiguous inactive/restorable deletion wording. | Correct punctuation; confirm soft-delete/removal/restore semantics before final copy. |
| **F19 · P3** | **Balances table** uses `38/48 px` density versus `44/64 px` list density. | Adopt documented standard/compact variants, or align spacing after approval. |
| **F20 · P3** | Sprint Four contains duplicate sale/balances/receivables/payment/audit versions, e.g. `369:89802` and `369:92275`. | Mark canonical final/demo frames; label superseded copies. Do not delete alternatives without approval. |

---

## 4. `S4-DEV-08` runtime walkthrough checklist

> Run against the actual integrated build; record build identifier, browser, viewport, role, result, and screenshot/video evidence. All checkboxes start pending.

- [ ] **User Management:** sidebar route, selected item visibility, role-specific user list, Rights open/close/Cancel/Save; Superadmin account restrictions; long permission list scrolling.
- [ ] **Customer:** add/edit, dependency-blocked delete, restore, empty list, no-match search, Clear Filters; accurate counts/pagination.
- [ ] **Product:** list/detail/price history, add/edit, blocked dependency guidance, product-specific restore CTA, empty/search recovery.
- [ ] **HR:** directory → profile → timeline → back; read-only and no-view/add/edit/delete variants; long forms/timeline scrolling; correct employee metadata and labels.
- [ ] **Sales & Payments:** draft with zero line items, add/remove items, date-based prices, Save validation, balances → customer receivables → transaction, Record Payment amount/date/method validation, Cancel/save feedback, status badges, blocked delete → View payments.
- [ ] **Reports:** operational/analytical navigation, permission-denied states, date/Top-N filters, clear/reset, valid ranking data, Print/Save as PDF output matching applied filters and role access.
- [ ] **Audit Viewer:** Superadmin-only route and access denial for unauthorized roles, filters → event details → close/back, actor employee link destination, `UPDATE`/`INSERT`/`DELETE` distinctions, long JSON scrolling.
- [ ] **Shared interaction polish:** keyboard tab order and visible focus; `Esc`/dismiss behavior where intended; focus return after modal close; disabled/loading/validation states; safe destructive confirmation and recovery.

---

## 5. Viewport / zero-clipped-actions acceptance matrix

| Viewport | Current evidence | Required runtime acceptance |
| :--- | :--- | :--- |
| **`1366×768` laptop** | Not exercised. Tall dialog/drawer/page risks are logged. | No page-level horizontal overflow; all primary/destructive/cancel/close controls reachable without browser zoom-out. |
| **`1440×900` desktop** | Not exercised. | Responsive tables/filters, page scrolling, and modal body scrolling preserve reachable actions. |
| **`1440×1024` authored desktop** | Design containment reviewed; no rendered primary action outside screen root confirmed. Rights standalone dialogs exceed this height. | Retest real build with validation errors, long strings, empty, and populated data. |
| **`1920×1080` desktop** | Not exercised. | Stable content width/alignment; no stretched overlays or detached footer controls. |

> For each viewport: check sidebar/account footer, longest table row/action cluster, filter toolbar, form footer, modal title/close/footer, and audit comparison/JSON. Table-internal scrolling and deliberate truncation may be used only when the full value/actions remain accessible; neither is a pass for clipped controls. Keep modal/drawer header/footer reachable while the body scrolls.

---

## 6. Closure and presentation gate

- [ ] `S4-DEV-08` integrated build identified and available.
- [ ] `F01`–`F06` corrected and evidence-linked; rerun affected screens at laptop/desktop sizes.
- [ ] `F07`–`F18` corrected or explicitly accepted with rationale by the product/UI owner.
- [ ] `F19` table density and `F20` canonical presentation frames decided.
- [ ] Seven-area role/navigation walkthrough completed in the build.
- [ ] Zero layout overflow / clipped-action checks pass at all agreed viewports.
- [ ] Kate Ayap records final UI sign-off and presentation-ready frame/build references.

**Verification record template:**  
`Finding ID · canonical frame · implementation/build reference · viewport/browser/role · before/after evidence · expected result · actual result · reviewer · decision`  

*(Until this record is populated, a correction remains unverified.)*
