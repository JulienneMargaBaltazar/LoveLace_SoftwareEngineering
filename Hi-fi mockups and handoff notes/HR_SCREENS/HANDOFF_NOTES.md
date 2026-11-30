# S3-UIX-04: HR Screens Developer Handoff Notes

## 1. Global Design System & Tokens
*   **Typography:** `[Font-Family]` (Sprint 1 baseline). Headers: Bold. Labels: Medium (14px). Body: Regular (14px). Helper/Error: Regular (12px).
*   **Color Palette (Sprint 1 Tokens):**
    *   Primary Blue: `#2D316E` (Headers, Primary Buttons)
    *   Action Blue: `#3A5BCC` (Links, Outline Buttons)
    *   Background: `#F2EEF9` (Modal backgrounds)
    *   Error Red: `#D32F2F` (Destructive buttons, validation borders/text)
    *   Success Green: `#2E7D32` (Active status)
*   **Button Hierarchy:**
    *   Primary (Save/Add): Solid Blue (`#2D316E`), white text.
    *   Secondary (Cancel/Clear): Transparent, bright blue outline (`#3A5BCC`), blue text.
    *   Destructive (Delete): Solid Red (`#D32F2F`), white text.

## 2. Status Badges (WCAG AA Compliant)
*   **Active:** Green pill (`#2E7D32` bg, white text). Contrast ratio > 4.5:1.
*   **Inactive / Separated:** Red pill (`#D32F2F` bg, white text) for employees/departments; or Grey pill (`#E0E0E0` bg, `#333333` text) for jobs.
*   **Scheduled (Future):** Light grey pill (`#F5F5F5` bg, `#616161` text) with a dotted border or clock icon.
*   **Archived:** Dark grey pill (`#424242` bg, white text).

## 3. Field Validation Rules
*All mandatory fields marked with a red asterisk (`*`).*

| Field | Validation Rule | Error Message |
| :--- | :--- | :--- |
| **Department Code** | Required, Unique, Max 20 chars. | "Department Code cannot be empty" |
| **Job Code** | Required, Unique, Max 20 chars. | "Job code cannot be empty" |
| **Employee Code** | Required, Unique, Alphanumeric. | "Employee code is required" |
| **Email** | Required, Valid email format. | "Please enter a valid email address" |
| **Salary** | Required, Numeric, > 0. | "Salary cannot be empty" |
| **Effective Date** | Required, Date format `DD/MM/YYYY`. | "Date cannot be empty" |

*   **Validation Trigger:** Errors appear on form submit (and on blur for existing entries). Input border turns Red (`#D32F2F`), helper text appears directly below the field.

## 4. Formatting Rules
*   **Currency:** Format as `$#,##0.00` (e.g., `$1,240.00`). Use CSS `font-variant-numeric: tabular-nums;` for all tables and timelines to ensure vertical alignment.
*   **Date:** Display dates in tables and timelines as `MMM DD, YYYY` (e.g., `Oct 18, 2026`). Date pickers should use `DD/MM/YYYY` placeholders.

## 5. Button-Gating Rules (Permissions)
*Frontend logic must check user permissions and adjust UI visibility/state.*

| Action | Right Enabled | Right Disabled | Right Hidden |
| :--- | :--- | :--- | :--- |
| **Add / Save Button** | Fully visible/clickable. | Disabled (opacity 50%, cursor: not-allowed). Tooltip: "No permission." | Completely removed from DOM. |
| **Edit / Delete Icons (Table)** | Visible. | Hidden. | Hidden. |
| **Edit Profile Button** | Visible. | Disabled state. | Hidden. |
| **View Job History Tab** | Tab visible. Timeline shown. | Tab hidden. Employee Details expands to 100% width. | Tab hidden. Employee Details expands to 100% width. |

## 6. Component-Specific Annotations

### Department & Job List Views
*   **Table Layout:** Alternating row colors for readability. Inactive rows should have a subtle red/grey tint (`#FFF0F0` or `#F5F5F5`).
*   **Soft Delete/Restore:** Restore action is a primary blue button inside the table row for inactive entries. Delete action is a red trash icon.
*   **Filter Panel:** Date range picker requires padding between the two date inputs. "Apply Filters" must align to the right of the panel.

### Employee Directory & Form
*   **Employee Form (System Access):** Dropdown must display `[None]` by default. If an account is linked, it displays the email address. This maps to `app_user.empno`.
*   **Profile Layout:** The profile page uses a two-column layout (Details on left, Timeline on right). If the user lacks View Job History rights, the right column collapses, and the left column expands to `width: 100%`.

### Timeline Component (Job & Salary History)
*   **Timeline Visuals:** 
    *   **Connectors:** Vertical line. Past = solid grey (`#BDBDBD`). Future = dotted grey.
    *   **Nodes:** Current = Solid Blue (`#3A5BCC`). Future = Hollow Grey. Past = Solid Grey.
*   **Add/Edit Timeline Entry:** Opens a side panel or modal. "Event Type" dropdown options include: Hire, Promotion, Transfer, Salary Adjustment.
