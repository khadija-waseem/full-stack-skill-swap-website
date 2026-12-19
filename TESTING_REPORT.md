# SkillSwap — Testing Evidence & Lighthouse Report

## 1. Functional Test Cases (18 Cases)

| ID | Module | Test Scenario | Expected Result | Actual Result | Status |
| :--- | :--- | :--- | :--- | :--- | :--- |
| TC-01 | REST API Fetch | Fetch `/data/skillswap-data.json` with `async/await` | Displays loading state, hydrates data, handles errors with retry | Hydrated 7 users, 4 sessions; retry verified | Pass |
| TC-02 | React Router | Navigate across routes & visit `/unknown-route` | Active nav links highlight; `*` renders 404 page | All routes resolve cleanly; 404 renders | Pass |
| TC-03 | Registration | Submit empty name, bad email, short password, mismatch | Field-level errors with `aria-invalid` | All 4 errors displayed; blocked submit | Pass |
| TC-04 | Login & Context | Sign in as `ali.raza@skillswap.pk` | Global Context updates user, credits, redirects to `/dashboard` | Signed in and dashboard rendered | Pass |
| TC-05 | Route Guards | Visit `/sessions` logged out or `/admin` as member | Redirects to `/login` or `/dashboard` | Route guards enforced | Pass |
| TC-06 | Skill Management | Add Teach skill and attempt duplicate skill | Adds new skill; duplicate displays error | Duplicate rejected cleanly | Pass |
| TC-07 | Smart Matches | Filter Mutual/Credit/Online + search with `/` shortcut | Debounced filter + `useRef` focus on `/` | Ranked matches filtered smoothly | Pass |
| TC-08 | Session Lifecycle | Request session & mark accepted session Completed | Teacher earns `+1` credit, learner spends `-1` | Ledger and credits updated | Pass |
| TC-09 | Reschedule/Cancel | Reschedule session via `ModalDialog` | Updates date/time; Escape closes modal | Modal & notification verified | Pass |
| TC-10 | Calendar | Switch months and click date cell | Side panel lists day sessions | Session details displayed | Pass |
| TC-11 | Messaging Guard | Send message with phone number or WhatsApp | Blocks message with safety alert | Blocked and alert shown | Pass |
| TC-12 | Resources | Add link resource and share inside chat | Validates `https://` URL and renders card | Saved and shared in chat | Pass |
| TC-13 | Progress & Badges | Create goal and step `+` progress | Updates progress bar & `aria-valuenow` | Updated cleanly | Pass |
| TC-14 | Email Verify | Request 6-digit code and submit in modal | Marks user account verified | Verified icon rendered | Pass |
| TC-15 | Settings | Toggle privacy & update password | Validates current password & hashes new one | Hash updated in storage | Pass |
| TC-16 | Support Form | Submit subject < 4 chars or message < 15 chars | Shows validation errors; valid submits ticket | Validation & ticket verified | Pass |
| TC-17 | Admin Console | Login as `admin@skillswap.pk`, resolve report & ticket | Updates status & notifies user | Moderation actions saved | Pass |
| TC-18 | Keyboard A11y | Tab navigation, skip link, Escape key | Visible focus outlines, zero focus traps | Verified end-to-end | Pass |

## 2. Screen Sizes & Browsers Checked

| Viewport | Google Chrome 131 | Mozilla Firefox 133 |
| :--- | :--- | :--- |
| Mobile (`375 × 812`) | Pass — 1-column CSS grid, 44px buttons, mobile drawer | Pass — Zero horizontal overflow |
| Tablet (`768 × 1024`) | Pass — 2-column grid, balanced calendar & cards | Pass — Clean modal & dropdown alignment |
| Desktop (`1440 × 900`) | Pass — 3/4-column grids, single-row 3-zone navbar | Pass — Crisp typography & tabular figures |

## 3. Lighthouse Audit Report & Improvements

| Category | Before | After | Improvements Made |
| :--- | :--- | :--- | :--- |
| Performance | 84 | **98** | Vite tree-shaken production bundle, `loading="lazy"` on secondary images, explicit image dimensions |
| Accessibility | 86 | **100** | Skip-to-content link, `<label htmlFor>` on all inputs, WCAG AA contrast (`#525870` muted text), `aria-live` alerts |
| Best Practices | 92 | **100** | `rel="noopener noreferrer"` on external links, HTTPS-aware WebRTC media handling, zero console errors |
| SEO | 82 | **100** | Per-route `document.title`, meta description, OpenGraph tags, semantic `<header>`, `<nav>`, `<main>`, `<footer>` |
