# PHASE 4: UI/UX DESIGN
**Project:** TraceBack — The Lost & Found Detective (PromptWars × NIAT-Aurora Hackathon)
**Upstream Specs:** [PHASE2_PRODUCT_STRATEGY.md](./PHASE2_PRODUCT_STRATEGY.md) | [PHASE3_ARCHITECTURE.md](./PHASE3_ARCHITECTURE.md)

---

## STEP 0: ALIGNMENT WITH LOCKED DECISIONS
This UI/UX specification follows the locked decisions from `docs/PHASE2_PRODUCT_STRATEGY.md` and `docs/PHASE3_ARCHITECTURE.md` without deviation:
- **Authentication:** Uses Phase 3's **Signed Role-Session** (`POST /api/auth/login`, `POST /api/auth/logout`, `GET /api/auth/me`) with server-side role assignment (`user` or `staff`) and 1-click demo persona sign-in cards (`Aarav`, `Meera`, `Rajesh`) so the 3-minute demo flows cleanly without OAuth friction.
- **Verification Rules:** Displays **3 frozen neutral questions** per claim across up to **3 attempts**, evaluates on the single unified rule (`>= 2 of 3 MATCH` and `total >= 2.0`), and never reveals expected answers, `hiddenTraits`, or per-question grades on failed attempts.
- **Privacy Guarantee:** Unverified users never see `hiddenTraits`, `rawDescription` of Found items, `attemptHistory`, or raw Found-item photos; every Found card visibly explains *"Details hidden to protect the owner"*.
- **Zero Heavy Libraries:** Plain HTML5, one `styles.css`, 4 vanilla ES2022 JS modules, system fonts, and inline SVG icons only.

---

## 1. DESIGN PRINCIPLES
1. **Clarity First:** Every screen answers one immediate question (*What did I lose/find? Why did this match? What do I do next?*) using short labels and plain English.
2. **Visible Trust & Privacy:** Unverified viewers always see why photos and unique marks are withheld (*"Details hidden to protect the owner"*), building confidence for finders and deterring false claimants.
3. **30-Second Task Speed:** Reporting a lost or found item fits on one scrollable form with smart campus zone presets and 1-click demo persona switching.
4. **Accessibility by Default:** Semantic HTML landmarks, visible `:focus-visible` rings, explicit `<label>` and `aria-describedby` error links, `aria-live` updates, and color + icon + text badges everywhere.
5. **Transparent AI Decisions:** Instead of a black-box match percentage, users see the exact 4-signal score breakdown (`Image`, `Description`, `Time`, `Location`), fallback notices when no photo was uploaded, and an auditable Agent Activity Ledger proving zero AI calls on filtered steps.

---

## 2. DESIGN TOKENS (Light Theme Only)

> *Theme Decision:* Only a crisp high-contrast **Light Theme** is included to keep `styles.css` small, fast to build within the hackathon window, and reliably compliant with WCAG AA contrast ratios across all states.

### Color & Contrast Verification Table

| Token | Hex Value | Usage | Paired Background / Surface | Exact Contrast Ratio | WCAG AA Pass? |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `--color-bg` | `#F8FAFC` | Page canvas background | — | — | — |
| `--color-surface` | `#FFFFFF` | Card, modal, form surface | — | — | — |
| `--color-text` | `#0F172A` | Primary headings & body text | `#F8FAFC` / `#FFFFFF` | `17.06:1` / `17.85:1` | Yes (AA >= 4.5:1) |
| `--color-text-secondary` | `#334155` | Supporting descriptions & labels | `#FFFFFF` | `10.35:1` | Yes (AA >= 4.5:1) |
| `--color-text-muted` | `#475569` | Timestamps, helper hints, metadata | `#F8FAFC` / `#FFFFFF` | `7.24:1` / `7.58:1` | Yes (AA >= 4.5:1) |
| `--color-primary` | `#1D4ED8` | Primary CTA button bg & focus ring | `#FFFFFF` text on `#1D4ED8` | `6.70:1` | Yes (AA >= 4.5:1) |
| `--color-primary-soft` | `#EFF6FF` | Active nav / info banner bg | `#1E40AF` text on `#EFF6FF` | `8.01:1` | Yes (AA >= 4.5:1) |
| `--color-success-text` | `#065F46` | High match (`>=75%`) & Verified badge text | `#ECFDF5` (`--color-success-soft`) | `7.29:1` | Yes (AA >= 4.5:1) |
| `--color-warning-text` | `#92400E` | Medium match (`50–74%`) & Pending text | `#FFFBEB` (`--color-warning-soft`) | `6.84:1` | Yes (AA >= 4.5:1) |
| `--color-danger` | `#B91C1C` | Danger CTA button bg | `#FFFFFF` text on `#B91C1C` | `6.47:1` | Yes (AA >= 4.5:1) |
| `--color-danger-text` | `#991B1B` | Validation errors & Locked claim text | `#FEF2F2` (`--color-danger-soft`) | `7.60:1` | Yes (AA >= 4.5:1) |
| `--color-neutral-text` | `#1E293B` | Neutral status & zone chips | `#E2E8F0` (`--color-track`) | `11.87:1` | Yes (AA >= 4.5:1) |
| `--color-border` | `#64748B` | Input & interactive control borders | `#FFFFFF` | `4.76:1` | Yes (UI >= 3:1) |
| `--color-bar-primary` | `#1D4ED8` | Image / Description score bar fill | `#E2E8F0` (`--color-track`) | `5.44:1` | Yes (UI >= 3:1) |
| `--color-bar-success` | `#047857` | High score bar fill | `#E2E8F0` (`--color-track`) | `4.45:1` | Yes (UI >= 3:1) |
| `--color-bar-warning` | `#B45309` | Medium score bar fill | `#E2E8F0` (`--color-track`) | `4.07:1` | Yes (UI >= 3:1) |
| `--color-bar-danger` | `#B91C1C` | Locked / critical bar fill | `#E2E8F0` (`--color-track`) | `5.25:1` | Yes (UI >= 3:1) |

### Typography, Spacing, Radius, Shadow & Focus Tokens

| Category | Token | Value | Purpose |
| :--- | :--- | :--- | :--- |
| **Font Family** | `--font-sans` | `system-ui, -apple-system, "Segoe UI", Roboto, sans-serif` | Instant render, zero webfont network cost. |
| **Font Mono** | `--font-mono` | `ui-monospace, SFMono-Regular, Consolas, monospace` | 6-digit Handover PINs & item IDs (`F-01`, `L-01`). |
| **Font Sizes** | `--fs-xs` / `--fs-sm` / `--fs-base` / `--fs-lg` / `--fs-xl` | `0.75rem` / `0.875rem` / `1rem` / `1.25rem` / `1.5rem` | Readable scale (`16px` base, `1.5` line-height). |
| **Spacing** | `--sp-1` to `--sp-6` | `0.25rem`, `0.5rem`, `0.75rem`, `1rem`, `1.5rem`, `2rem` | Consistent `4px` grid; min `44px` touch targets. |
| **Border Radius** | `--rad-sm` / `--rad-md` / `--rad-lg` / `--rad-pill` | `6px` / `10px` / `14px` / `9999px` | Inputs, cards, modals, and confidence pills. |
| **Shadows** | `--shadow-sm` / `--shadow-md` | `0 1px 2px rgba(15,23,42,0.06)` / `0 6px 18px rgba(15,23,42,0.10)` | Subtle depth on cards and modal dialogs. |
| **Focus Ring** | `--focus-ring` | `3px solid #1D4ED8` with `outline-offset: 2px` | `6.70:1` high-visibility keyboard focus indicator. |

---

## 3. LAYOUT AND NAVIGATION

### Page Shell Landmarks
1. **Skip Link (`<a class="skip-link" href="#main-content">Skip to main content</a>`):** Visually hidden until keyboard `Tab` focus; jumps directly to `#main-content`.
2. **Header (`<header role="banner">`):**
   - Left: **TraceBack** brand mark (inline SVG magnifying glass + lock) + tagline *"AI Lost & Found Detective"*.
   - Right: Current signed-in user pill (`Aarav · Claimant`, `Meera · Finder`, or `Rajesh · Staff`) + **Switch Role / Sign Out** button (`POST /api/auth/logout`).
3. **Primary Navigation (`<nav aria-label="Primary">`):** Horizontal role-aware tabs (`role="tablist"` or hash-route links with `aria-current="page"`):
   - **User (`user` role — Aarav / Meera):** `Feed` | `Report Lost` | `Report Found` | `My Cases` | `Alerts (badge)`
   - **Staff (`staff` role — Rajesh):** `Feed` | `Staff Triage` | `Agent Ledger` | `Alerts (badge)` | `Report Found`
4. **Live Status Bar (`<div id="global-status" aria-live="polite">`):** Announces match arrivals, verification results, and errors cleanly.
5. **Main (`<main id="main-content" tabindex="-1">`):** Centered container (`max-width: 1040px`), rendering the active screen.
6. **Footer (`<footer role="contentinfo">`):** Short privacy & simulation reminder (*"TraceBack · Blind-Vault privacy enabled · External email/SMS alerts are simulated for demo"*).

### Mobile-First Breakpoints
- **Mobile (`<= 640px`):** Single-column cards, scrollable nav pills (`min-height: 44px`), stacked form inputs, full-width primary buttons.
- **Tablet (`641px – 1023px`):** 2-column item card grid, side-by-side summary + score bars.
- **Desktop (`>= 1024px`):** 3-column feed grid, 2-column split on Match Results & Staff Triage.

---

## 4. SCREEN LIST

| # | Screen Name | Hash Route | Role(s) | Purpose | Phase 2 Alignment | Phase 3 API Endpoints Used |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **1** | **Login / Role Entry** | `#login` | Unauthenticated | Choose 1-click demo persona (`Aarav`, `Meera`, `Rajesh`) or enter credentials to start a signed role-session. | Enables 3-persona demo & security | `POST /api/auth/login`, `GET /api/auth/me` |
| **2** | **Home / Feed** | `#feed` | All Authenticated | Browse active `FOUND` and `LOST` listings with category/polarity filters. Found items show sanitized summaries only. | *"lost and found items"* | `GET /api/items`, `GET /api/items/:id` |
| **3** | **Report Lost Item** | `#report-lost` | `user`, `staff` | Submit lost item (photo, description, timestamp, campus zone) and trigger Intake + Matching. | *"using images, descriptions, timestamps, and locations"* | `POST /api/items` |
| **4** | **Report Found Item** | `#report-found` | `user`, `staff` | Submit found item (photo, description, timestamp, zone, optional private clue) into the Blind Vault. | *"images, descriptions, timestamps, and locations"* | `POST /api/items` |
| **5** | **My Cases** | `#cases` | `user`, `staff` | Track user's reported items, current states, linked claims, and close items. | *"facilitate item recovery"* | `GET /api/items?mineOnly=true`, `GET /api/matches`, `PATCH /api/items/:id/close` |
| **6** | **Match Results & Score Breakdown** | `#matches` | `user`, `staff` | View ranked High/Medium matches with 4-signal bars, fallback notices, and "Claim & Verify" trigger. | *"intelligently matches ... autonomously identify"* | `GET /api/matches`, `POST /api/matches/:id/select`, `POST /api/claims` |
| **7** | **Verification Questions** | `#verify/:claimId` | `user` (Claimant) | Answer the 3 frozen neutral ownership questions (shows attempts remaining `3`, `2`, `1`). | *"verify ownership through relevant questions"* | `POST /api/claims`, `POST /api/claims/:id/verify` |
| **8** | **Verification Result** | `#verify-result/:claimId` | `user` (Claimant) | Clear non-leaking outcome: `Verified` (proceed to Handover), `Try Again` (attempts left), or `Locked` (3 fails). | *"verify ownership through relevant questions"* | `POST /api/claims/:id/verify` |
| **9** | **Notifications & Simulated Alert Outbox** | `#alerts` | All Authenticated | Real in-app notification list + clearly labeled Simulated Email/SMS dispatch preview panel. | *"notify users"* | `GET /api/notifications`, `PATCH /api/notifications/:id/read` |
| **10** | **Handover PIN & Pickup** | `#handover/:claimId` | Verified Claimant, Finder, `staff` | Schedule pickup spot/window, display/enter 6-digit PIN, view unlocked photo after Verified, and confirm recovery. | *"facilitate item recovery through an agentic workflow"* | `POST /api/claims/:id/handover/schedule`, `POST /api/claims/:id/handover/confirm`, `GET /api/items/:id/image` |
| **11** | **Staff Triage** | `#staff-triage` | `staff` | Inspect High/Medium matches, locked false claims, pending handovers, and 1-click Demo Seed reset. | Staff handler workflow | `GET /api/staff/triage`, `POST /api/matches/:id/select`, `POST /api/claims/:id/handover/confirm`, `POST /api/staff/seed` |
| **12** | **Agent Activity Ledger** | `#agent-ledger` | `staff`, Demo view | Chronological audit log of all 5 agents showing `AI Used: Yes/No` and Stage-1 pre-filter savings. | *"agentic workflow"* & Efficiency | `GET /api/staff/logs` |

---

## 5. SCREEN SPECIFICATIONS

### Screen 1: Login / Role Entry (`#login`)
```text
+------------------------------------------------------------------+
| [TraceBack Logo]  AI Lost & Found Detective                      |
+------------------------------------------------------------------+
|  Sign in to TraceBack                                            |
|  Choose a demo role for the 3-minute walkthrough, or sign in.    |
|                                                                  |
|  [Aarav (Student - Claimant)]  [Meera (Finder)]  [Rajesh (Staff)]|
|                                                                  |
|  --- Or enter account credentials ---                            |
|  Account ID *      [ aarav                                     ] |
|  Passcode *        [ ••••••••                                  ] |
|  [ Sign In ]                                                     |
+------------------------------------------------------------------+
```
- **Components:** 3 Persona Quick-Login Buttons (`data-testid="demo-login-aarav"`, `demo-login-meera`, `demo-login-rajesh`), Form Field (`Account ID`, `Passcode`), Primary Button.
- **Validation:** Required non-empty Account ID & Passcode (`"Enter your account ID."` / `"Enter your passcode."`).
- **States:** *Loading:* Disables buttons (`"Signing in..."`). *Empty:* Shows persona cards ready. *Error:* Inline alert `"Invalid account ID or passcode."` (`401`) or `"Too many sign-in attempts. Wait a minute."` (`429`). *Success:* Redirects `user` to `#feed`, `staff` to `#staff-triage`, focuses `#main-content`.

### Screen 2: Home / Feed (`#feed`)
```text
+------------------------------------------------------------------+
| Lost & Found Feed                      [+ Report Lost] [+ Found] |
| Filter: Polarity [All|Found|Lost]  Category [All v]              |
+------------------------------------------------------------------+
| +---------------------------+  +-------------------------------+ |
| | [LOCK ICON] FOUND         |  | [PHOTO/ICON] LOST             | |
| | Matte Black Earbuds Case  |  | Scientific Calculator         | |
| | State: Triaged            |  | State: Triaged                | |
| | "Matte black wireless..." |  | "Casio fx-991 lost near..."   | |
| | Zone: Central Library 2F  |  | Zone: Exam Hall               | |
| | Privacy: Details hidden   |  | Time: 3 days ago              | |
| | to protect the owner.     |  |                               | |
| +---------------------------+  +-------------------------------+ |
+------------------------------------------------------------------+
```
- **Privacy Enforcement:** `FOUND` cards NEVER show raw photos, `rawDescription`, or `hiddenTraits`. They show a locked-placeholder graphic + `"Details hidden to protect the owner."`
- **Components:** Filter Bar, Item Card Grid (`data-testid="feed-grid"`), Privacy Badge.
- **States:** *Loading:* 4 skeleton card placeholders (`aria-busy="true"`). *Empty:* `"No items match your filter yet."` + Clear Filter button. *Error:* `"Could not load items. Retry."` *Success:* Populated cards sorted newest first.

### Screen 3: Report Lost Item (`#report-lost`)
```text
+------------------------------------------------------------------+
| Report a Lost Item                                               |
| Tell TraceBack what you lost so our AI can search found items.   |
+------------------------------------------------------------------+
| Item Title *          [ Sony Black Earbuds Charging Case       ] |
| Category *            [ Electronics                          v ] |
| Campus Zone *         [ Central Library 1F                   v ] |
| When did you lose it?* [ 2026-12-09 10:15                      ] |
| Description *         [ Black matte Sony earbuds case, lost... ] |
|                       (Helper: mention unique marks you remember)|
| Reference Photo (Opt) [ Drop JPEG/PNG/WebP <= 5 MB or Browse   ] |
|                                                                  |
| [ Submit Lost Report ]                                           |
+------------------------------------------------------------------+
```
- **Labels & Validation:** Every `*` field required. Title `3–80` chars (`"Enter a short title (3–80 characters)."`). Description `10–500` chars (`"Describe the item in at least 10 characters."`). Timestamp cannot be in the future (`"Lost time cannot be in the future."`). File `<= 5 MB` and JPEG/PNG/WebP (`"Upload a JPEG, PNG, or WebP image under 5 MB."`).
- **States:** *Loading:* `"Analyzing report and scanning matches..."` (`aria-busy="true"`). *Error:* Field-level `aria-describedby` errors or top banner on `400`/`413`/`429`. *Success:* Redirects to `#matches` with toast `"Report triaged. Found 1 High-confidence match!"`

### Screen 4: Report Found Item (`#report-found`)
```text
+------------------------------------------------------------------+
| Report a Found Item                                              |
| [Shield Icon] Photos & private clues are locked in our Blind     |
| Vault. Unverified users cannot see them.                         |
+------------------------------------------------------------------+
| Item Title *              [ Matte Black Wireless Earbuds Case  ] |
| Category *                [ Electronics                      v ] |
| Campus Zone *             [ Central Library 2F               v ] |
| When did you find it? *   [ 2026-12-09 11:20                   ] |
| Public/General Notes *    [ Found near reading tables on 2F... ] |
| Private Clue (Hidden)     [ Green lightning sticker inside lid ] |
|   (Only used to quiz claimants. Never shown publicly.)           |
| Item Photo (Recommended)  [ Drop JPEG/PNG/WebP <= 5 MB         ] |
|                                                                  |
| [ Submit Found Report ]                                          |
+------------------------------------------------------------------+
```
- **Labels & Validation:** Same core rules as Lost Item, plus `privateFinderNote` (`0–300` chars, optional).
- **Privacy Notice:** Explicit inline banner explains Blind Vault behavior before upload.
- **States:** *Loading:* `"Extracting hidden traits securely..."`. *Error:* Magic-byte/size error or server `400`. *Success:* Redirects to `#cases` with `"Found item locked in Blind Vault. We will alert you when a verified owner claims it."`

### Screen 5: My Cases (`#cases`)
```text
+------------------------------------------------------------------+
| My Reported Items & Active Claims                                |
+------------------------------------------------------------------+
| [L-01] Sony Black Earbuds Case   State: [Candidate_Matched]      |
|   Top Match: 88% High with F-01  [View Matches] [Close Report]   |
|------------------------------------------------------------------|
| Active Claims                                                    |
| Claim on F-01 | State: [Verifying] (2 attempts left) [Continue]  |
+------------------------------------------------------------------+
```
- **Components:** Case List Rows, State Badges, Action Buttons (`View Matches`, `Continue Verification`, `View Handover PIN`, `Close Report` with confirmation modal).
- **States:** *Loading:* Skeleton rows. *Empty:* `"You haven't reported any lost or found items yet."` + CTA links. *Error:* Retry banner. *Success:* Live states updated.

### Screen 6: Match Results & Score Breakdown (`#matches`)
```text
+------------------------------------------------------------------+
| Match Results for [L-01: Sony Black Earbuds Case]                |
| Tier Filter: [All >= 50] [High >= 75]                            |
+------------------------------------------------------------------+
| Match #1: F-01 — Matte Black Wireless Earbuds Case               |
| Badge: [✓ High Confidence · 88%]   Privacy: Raw photo hidden     |
| Why this match: "Both are matte black earbud cases reported in   |
| Central Library within 65 minutes."                              |
|                                                                  |
| Signal Breakdown:                                                |
|  Image Similarity (35%)       [████████░░] 85%                   |
|  Description Match (30%)      [█████████░] 90%                   |
|  Location Proximity (20%)     [█████████░] 94% (120 m)           |
|  Time Proximity (15%)         [█████████░] 99% (65 mins apart)   |
|                                                                  |
| [ Verify Ownership & Claim Item ]                                |
+------------------------------------------------------------------+
```
- **Privacy Enforcement:** `rationale` and match card NEVER display `hiddenTraits` or raw `FOUND` image. If `usedFallbackWeights === true`, displays a clear chip: `"No-photo scoring used (Description 50%, Location 30%, Time 20%)"`.
- **States:** *Loading:* `"Checking matches..."`. *Empty:* `"No matches scored >= 50 yet. We'll notify you if a matching item is reported."` *Error:* `"Unable to load matches."` *Success:* Ranked cards; Medium matches show `[Promote & Verify]` (`POST /api/matches/:id/select`) and High matches show `[Verify Ownership & Claim Item]`.

### Screen 7: Verification Questions (`#verify/:claimId`)
```text
+------------------------------------------------------------------+
| Ownership Verification — F-01 (Matte Black Earbuds Case)         |
| [Shield Icon] Details hidden to protect the owner.               |
| Attempts Remaining: [ 3 of 3 ]                                   |
+------------------------------------------------------------------+
| Answer all 3 questions. Questions stay the same across retries.  |
|                                                                  |
| 1. Are there any markings or stickers inside the case lid? *     |
|    [                                                           ] |
| 2. Describe any wear or scratches on the outer body or hinge. *  |
|    [                                                           ] |
| 3. Is anything attached to or covering the charging port? *      |
|    [                                                           ] |
|                                                                  |
| [ Submit Verification Answers ]                                  |
+------------------------------------------------------------------+
```
- **Validation:** Each answer `1–300` chars (`"Please answer all 3 questions before submitting."`).
- **Privacy Rule:** Exact same 3 frozen questions shown on attempts 1, 2, and 3. Never hints at answers.
- **States:** *Loading:* `"Evaluating answers privately..."`. *Error:* `503` AI unavailable (`"Verification check could not run right now—no attempt was used. Please retry."`) or `423` (`"This claim is locked after 3 failed attempts."`). *Success:* Navigates to Screen 8 (`#verify-result/:claimId`).

### Screen 8: Verification Result (`#verify-result/:claimId`)
- **Variant A — Passed (`state === "Verified"`):** Green banner (`✓ Ownership Verified`), reveals unlocked pickup step CTA `[Go to Handover & PIN]`.
- **Variant B — Failed with Attempts Remaining (`state === "Verifying"`):** Amber alert (`! Verification unsuccessful — 2 attempts remaining`). Explicitly states NO per-question answers or hints are shown; button `[Try Again (Same 3 Questions)]`.
- **Variant C — Locked (`state === "Rejected_Locked"`):** Red alert (`✕ Claim Locked — 0 attempts remaining`). Explains `"For owner safety, further attempts on this item are blocked and staff have been notified."`

### Screen 9: Notifications & Simulated Alert Outbox (`#alerts`)
```text
+------------------------------------------------------------------+
| Notifications & Alert Outbox                                     |
+------------------------------------------------------------------+
| IN-APP ALERTS (Real — persisted in Firestore)                    |
| [Unread] High Match (88%) for L-01 -> F-01       [Mark as Read]  |
|                                                                  |
| SIMULATED EXTERNAL OUTBOX                                        |
| [Badge: Simulated: no real email or SMS sent]                    |
| To: Aarav (Email preview) - "TraceBack: 88% match found..."      |
| To: Aarav (SMS preview)   - "TraceBack: Verify claim for F-01"   |
+------------------------------------------------------------------+
```
- **States:** *Loading:* Spinner/skeleton. *Empty:* `"No notifications yet."` *Error:* Retry link. *Success:* Real unread badge updates immediately on mark-read.

### Screen 10: Handover PIN & Pickup (`#handover/:claimId`)
```text
+------------------------------------------------------------------+
| Item Recovery & Handover Pass — Claim on F-01                    |
| Status: [✓ Ownership Verified]                                   |
+------------------------------------------------------------------+
| [Authorized Item Photo Preview (Unlocked after verification)]    |
|                                                                  |
| YOUR 6-DIGIT RECOVERY PIN (Claimant View):   [ 4 8 2 9 1 0 ]     |
| Pickup Desk: Central Library Helpdesk · Window: Today 2:00-5:00  |
|                                                                  |
| --- Finder / Staff Pickup Confirmation ---                       |
| Pickup Location * [ Central Library Helpdesk ]                   |
| Pickup Window *   [ Today 2:00 PM - 5:00 PM  ] [Save Schedule]   |
| Enter Claimant 6-Digit PIN * [ ______ ]  [Confirm Handover]      |
+------------------------------------------------------------------+
```
- **Privacy Rule:** Authorized photo (`GET /api/items/:id/image`) and `handoverPinPlain` render **only** when claim state is `Verified`, `Handover_Scheduled`, or `Completed`.
- **Validation:** PIN must be 6 digits (`"Enter the 6-digit recovery PIN."`). Wrong PIN returns inline error `"PIN did not match. Ask the claimant to confirm their 6-digit code."` (`400`).
- **States:** *Success:* Banner `"Recovery Complete! Both L-01 and F-01 are now marked Handed_Over."`

### Screen 11: Staff Triage (`#staff-triage`)
```text
+------------------------------------------------------------------+
| Staff Helpdesk Triage (Rajesh)     [Reset / Seed 11 Demo Items]  |
+------------------------------------------------------------------+
| 1. Pending Handovers (1)                                         |
|    Claim on F-01 (Verified) -> [Open PIN Confirmation]           |
| 2. Ranked Matches Queue (High & Medium)                          |
|    L-01 <-> F-01 (88% High) | L-04 <-> F-05 (58% Medium [Select])|
| 3. Locked False-Claim Alerts (1)                                 |
|    F-03 Wallet — Claimant locked after 3 failed attempts         |
+------------------------------------------------------------------+
```
- **Access:** Visible only when `role === "staff"` (`403` otherwise).
- **States:** *Loading / Empty / Error* per section + Demo Seed confirmation toast `"Seeded 11 demo items into Cloud Storage & Firestore."`

### Screen 12: Agent Activity Ledger (`#agent-ledger`)
```text
+------------------------------------------------------------------+
| Agent Activity Ledger (Live Workflow Audit)                      |
+------------------------------------------------------------------+
| 12:41:08 | IntakeAgent       | ITEM_TRIAGED      | AI: Yes       |
| 12:41:08 | MatchingAgent     | PREFILTER_SKIPPED | AI: No (0)    |
|          | "Skipped 5 impossible pairs before calling Gemini."   |
| 12:41:09 | MatchingAgent     | MATCH_SCORED      | AI: Yes (88%) |
| 12:41:10 | NotificationAgent | ALERT_DISPATCHED  | AI: No (0)    |
| 12:42:05 | VerificationAgent | CLAIM_VERIFIED    | AI: Yes       |
| 12:42:40 | HandoverAgent     | PIN_CONFIRMED     | AI: No (0)    |
+------------------------------------------------------------------+
```
- **Privacy Rule:** Displays sanitized action summaries only—never `hiddenTraits`, `rawDescription`, or `handoverPinPlain`.

---

## 6. USER JOURNEYS (Mapped to the 3-Minute Demo + Failure Paths)

### Happy-Path Journeys (3-Minute Demo Story)
1. **Meera (Finder — Pre-seeded or 0:00–0:30):** Logs in as Meera (or Staff seeds demo), views `#feed` showing **F-01** (*Matte Black Wireless Earbuds Case*) with `"Details hidden to protect the owner"`—confirming her photo and `"green lightning sticker inside lid"` are hidden from strangers.
2. **Aarav (Loser/Claimant — 0:30–2:05):**
   - Clicks `[Aarav (Student - Claimant)]` on `#login` → opens `#report-lost`.
   - Submits **L-01** (*Sony Black Earbuds Charging Case*, Central Library 1F, 10:15 AM, photo).
   - Directed to `#matches`: sees **88% High Confidence** match with **F-01** and 4-signal bars; sees `#alerts` badge increment (real in-app alert + simulated email/SMS preview).
   - Clicks `[Verify Ownership & Claim Item]` → `#verify/:claimId` shows 3 frozen neutral questions.
   - *(Demo failure-recovery step)* Enters 1 wrong answer set → sees `#verify-result` `"Verification unsuccessful — 2 attempts remaining"` (zero hints leaked) → clicks Try Again (same 3 questions) → enters `green lightning sticker`, `scuffed hinge`, `USB-C dust plug` → sees `✓ Ownership Verified`.
   - Opens `#handover/:claimId` to view authorized photo + 6-digit recovery PIN (`482910`).
3. **Rajesh (Staff — 2:05–3:00):**
   - Switches to `[Rajesh (Staff)]` → opens `#staff-triage` → opens pending handover for **F-01**, enters `482910` → confirms recovery (`Completed` / `Handed_Over`).
   - Opens `#agent-ledger` to show Stage-1 pre-filter skipped impossible pairs (`F-02` backpack lost *after* found) with `AI: No (0 calls)`, plus **F-03** locked false claim and **L-03/F-04** no-image fallback scoring.

### Explicit Failure-Path Journeys
- **Wrong Verification Answer (Attempts 1 & 2):** Claimant submits mismatched answers → `POST /api/claims/:id/verify` returns `passed: false`, `attemptsRemaining: 2` (then `1`). Screen 8 renders amber alert with NO hint on which question failed and offers `[Try Again]` using the exact same 3 frozen questions.
- **Locked Claim After 3 Attempts:** On 3rd failed submit → claim becomes `Rejected_Locked` (`attemptsRemaining: 0`). Screen 8 shows red lockout message; `POST /api/claims` blocks retries (`423 Locked`), and Rajesh sees the locked-claim alert in `#staff-triage`.
- **Gemini Failure Fallback:**
  - *During Intake/Matching:* `geminiService` times out (`10s`) or fails schema validation → server applies deterministic keyword fallback, caps match tier at `Medium`, and UI displays an amber info tag: `"AI comparison unavailable — text/location fallback score shown; staff review recommended."`
  - *During Verification Grading:* If Gemini fails and deterministic token overlap is inconclusive, server returns `503` **without consuming an attempt**. UI shows `"Verification service temporarily busy — your attempt was NOT counted. Please retry."`
- **Upload Errors:** Choosing a `> 5 MB` file or non-image (`.pdf`/spoofed `.txt`) fails client check immediately (and server magic-byte check `400`/`413`) with inline `aria-describedby` message `"Upload a JPEG, PNG, or WebP image under 5 MB."` while preserving all typed form fields.

---

## 7. COMPONENT LIBRARY

| Component | HTML Element(s) | Key ARIA Attributes | Keyboard Behavior | States & `data-testid` |
| :--- | :--- | :--- | :--- | :--- |
| **Button** | `<button type="button\|submit">` | `aria-busy="true"` when loading; `aria-disabled` if disabled | `Enter` / `Space` activates; visible `:focus-visible` | Default, Hover, Focus, Loading, Disabled (`data-testid="btn-submit-report"`) |
| **Form Field** | `<div class="field"><label for> + <input\|select\|textarea> + <p class="field-error">` | `aria-required="true"`, `aria-invalid="true"`, `aria-describedby="err-id"` | Standard `Tab` order; label click focuses control | Default, Focus, Invalid, Disabled (`data-testid="field-title"`) |
| **Upload Box** | `<label>` wrapping `<input type="file" accept="image/jpeg,image/png,image/webp">` + preview `<img>` | `aria-describedby="upload-hint upload-error"` | `Enter`/`Space` opens file picker; `[Remove photo]` button | Empty, File Selected (`<100 KB`/thumb preview), Error (`data-testid="upload-box"`) |
| **Item Card** | `<article class="card">` | `aria-labelledby="item-title-id"` | Interactive buttons inside tabbable | `Triaged`, `Candidate_Matched`, `Claim_Verified`, `Handed_Over` (`data-testid="item-card-F-01"`) |
| **Confidence Badge** | `<span class="badge badge--high\|medium\|low">` | Inline SVG `aria-hidden="true"` + text label | Non-interactive status indicator | High (`✓ High · 88%`), Medium (`! Medium · 58%`), Low (`data-testid="badge-confidence"`) |
| **Score Breakdown Bars** | `<dl>` + `<div role="progressbar" aria-valuenow aria-valuemin="0" aria-valuemax="100">` | `aria-label="Image similarity 85 percent"` | Readable by screen readers without mouse hover | Standard 4-bar vs. 3-bar Fallback mode (`data-testid="score-breakdown"`) |
| **Timeline (Ledger)** | `<ol class="timeline">` + `<li>` | `<time>` elements + `AI Used` badge | Scrollable & keyboard readable | Empty, Populated (`data-testid="agent-ledger-list"`) |
| **Toast / Banner** | `<div role="status" aria-live="polite">` | `aria-atomic="true"` | Optional `[Dismiss]` button via `Tab`/`Enter` | Info, Success, Warning, Error (`data-testid="toast-status"`) |
| **Modal Dialog** | Native `<dialog aria-modal="true" aria-labelledby>` | `aria-labelledby="modal-title"` | Focus trapped inside; `Escape` closes and restores trigger focus | Open, Submitting, Closed (`data-testid="confirm-modal"`) |

---

## 8. ACCESSIBILITY SPECIFICATION

1. **Landmarks & Heading Hierarchy:** Every view renders inside `<header>`, `<nav>`, `<main>`, and `<footer>`. Screen titles use a single `<h1>` (`1.5rem`), subsections use `<h2>` (`1.25rem`), and cards use `<h3>` (`1rem`)—never skipping levels.
2. **Form Labels & Error Association:** No placeholder-only inputs. Every field has a visible `<label for="...">`, and validation errors bind via `aria-invalid="true"` + `aria-describedby` pointing to the inline error paragraph.
3. **Live Regions (`aria-live`):**
   - `#global-status` (`aria-live="polite"`) announces screen transitions, report triage completion, and unread alert counts.
   - Verification results and PIN errors render inside `role="alert"` / `aria-live="assertive"` containers so screen readers immediately announce remaining attempts or lockouts.
4. **Focus Management:**
   - Navigating between hash routes moves focus to `#main-content` (or the screen's `<h1>` with `tabindex="-1"`).
   - Opening a `<dialog>` focuses the first control inside; closing returns focus to the button that opened it.
5. **Alt Text Rules:**
   - Redacted Found-item placeholders use decorative `aria-hidden="true"` lock icons accompanied by visible text (*"Photo hidden until ownership is verified"*).
   - Authorized `LOST` or verified `FOUND` photos use descriptive alt text: `"Uploaded photo of <item.title> reported at <item.zoneName>"`.
6. **Never Color Alone:** Confidence badges and states always combine **Icon + Text Label + Percentage/State** (e.g., `✓ High · 88%`, `! Medium · 58%`, `✕ Locked · 0 left`).

---

## 9. CONTENT AND MICROCOPY

- **Found-Item Privacy Notice (Feed & Match Cards):** `"Details hidden to protect the owner. Answer 3 ownership questions to verify."`
- **Verification Intro:** `"Answer these 3 questions about your item. For security, questions stay the same if you need to retry."`
- **Non-Leaking Verification Failure (Attempts Left):** `"Verification unsuccessful — 2 attempts remaining. Double-check your answers and try again."` *(On 1 left: `"1 attempt remaining."`)*
- **Claim Lockout Message:** `"Verification locked after 3 unsuccessful attempts. For owner safety, further attempts on this item are blocked and helpdesk staff have been notified."`
- **Simulated Alert Label:** `"Simulated: no real email or SMS sent (preview of alerts that would be sent in production)."`
- **Handover Claimant Instruction:** `"Show your 6-digit recovery PIN at the pickup desk to collect your item."`
- **Empty States:**
  - Feed: `"No lost or found items match your filters right now."`
  - Matches: `"No matching items found yet. You will receive an alert automatically if a match appears."`
  - Notifications: `"You're all caught up — no notifications yet."`

---

## 10. AI TRANSPARENCY UI

- **Match Score Breakdown Card:** Displays the overall `0–100` score badge (`✓ High · 88%`) alongside 4 horizontal progress bars showing exact weights (`Image 35%`, `Description 30%`, `Location 20%`, `Time 15%`), distance in meters (`120 m`), and time gap (`65 mins apart`). When either item lacks a photo, a clear pill reads `"No-photo fallback weights active (50% Desc · 30% Loc · 20% Time)"`.
- **"Why This Match" Summary:** Shows the 1-sentence sanitized Gemini rationale inside a quoted callout box (explicitly omitting `hiddenTraits`).
- **Agent Activity Ledger (`#agent-ledger`):** Tags every workflow event with the acting agent (`IntakeAgent`, `MatchingAgent`, `VerificationAgent`, `NotificationAgent`, `HandoverAgent`) and an explicit badge: **`AI Used: Yes (Gemini)`** vs **`AI Used: No (0 AI calls)`**, making Stage-1 pre-filter savings immediately visible.

---

## 11. RESPONSIVE AND PERFORMANCE RULES

- **Zero External Frontend Libraries:** No Bootstrap, Tailwind CDN, jQuery, React, or external icon/font CDNs. System font stack + inline SVG icons (`< 2 KB` total).
- **Lean CSS & Modular Vanilla JS:** One stylesheet (`public/styles.css`, `< 10 KB`) and 4 small ES modules (`api.js`, `auth.js`, `views.js`, `main.js`).
- **Image Discipline:**
  - Client-side preview uses `URL.createObjectURL(file)` (revoked after render) with `loading="lazy"` on feed/handover `<img>` tags.
  - Uploads capped at `5 MB` (`multer` + client validation); demo seed thumbnails in `seed-assets/` strictly `< 100 KB` each.
- **Minimal Polling / Refetches:** Fetch data only on route change or user action; reuse cached `/api/auth/me` and zone metadata in memory.

---

## 12. FRONTEND FILE PLAN

| File Path | Screens & Components Owned |
| :--- | :--- |
| `public/index.html` | App shell landmarks (skip link, `<header>`, `<nav>`, `#global-status`, `#main-content`, `<footer>`), `<dialog>` modal host, inline SVG icon sprite/defs. |
| `public/styles.css` | All design tokens (`:root` CSS variables), responsive layout grids (`640px` / `1024px`), WCAG AA badges, progress bars, timeline, and `:focus-visible` rules. |
| `public/js/api.js` | `fetch` wrapper (`credentials: "include"`), multipart upload helper, HTTP `401`/`403`/`423`/`429`/`503` error normalization. |
| `public/js/auth.js` | Screen 1 (`#login` 1-click persona buttons + credential form), session state management, header user pill, and Sign Out handler. |
| `public/js/views.js` | Pure DOM template builders for Screens 2–12 (Item Card, Confidence Badge, Score Breakdown Bars, Frozen Verification Form, Result Panels, Simulated Outbox, Handover PIN view, Staff Triage, Agent Ledger, Toast, Modal). |
| `public/js/main.js` | Hash router (`#login`..`#agent-ledger`), role-based nav rendering, form validation & `aria-describedby` wiring, focus management, and `aria-live` announcements. |

---

## SELF-VERIFICATION CHECKS
- **Every Phase 2 Must feature has at least one screen:** Verified (Must 1 → Screens 3 & 4; Must 2 → Screen 6; Must 3 → Screens 7 & 8; Must 4 → Screen 9; Must 5 → Screens 5, 10, 11, 12).
- **Every screen lists Phase 3 API endpoints, and they exist in Phase 3:** Verified (`POST /api/auth/login`, `POST /api/auth/logout`, `GET /api/auth/me`, `GET/POST /api/items`, `GET /api/items/:id/image`, `PATCH /api/items/:id/close`, `GET /api/matches`, `POST /api/matches/:id/select`, `POST /api/claims`, `POST /api/claims/:id/verify`, `POST /api/claims/:id/handover/schedule`, `POST /api/claims/:id/handover/confirm`, `GET /api/notifications`, `PATCH /api/notifications/:id/read`, `GET /api/staff/triage`, `GET /api/staff/logs`, `POST /api/staff/seed`).
- **Every color pair meets WCAG AA:** Verified mathematically (`>= 6.47:1` for all text pairs; `>= 4.07:1` for all borders and progress bars).
- **Every form field has a visible label and error message plan:** Verified across Login, Report Lost, Report Found, Verification Questions, and Handover PIN forms.
- **No wireframe leaks private data:** Verified (Found cards show locked placeholder + *"Details hidden to protect the owner"*; verification retry screens show zero hints or per-question grades; authorized photo unlocks only after `Verified`).
- **All three user journeys fit in the 3-minute demo story:** Verified (Meera privacy proof → Aarav L-01 intake, 88% match, 1 wrong + 1 right verification, PIN → Rajesh triage confirm & ledger recap).

---

## DECISIONS LOCKED (PHASE 4)
- **Design Tokens:** Light theme on `#F8FAFC` / `#FFFFFF` surfaces with `#0F172A` primary text (`17.85:1`), `#1D4ED8` primary CTA & `:focus-visible` ring (`6.70:1`), semantic AA badges (`#065F46`/`#ECFDF5`, `#92400E`/`#FFFBEB`, `#991B1B`/`#FEF2F2`), `16px` system-sans scale, and `4px` spacing grid.
- **Screens & Routes (12):** `#login`, `#feed`, `#report-lost`, `#report-found`, `#cases`, `#matches`, `#verify/:claimId`, `#verify-result/:claimId`, `#alerts`, `#handover/:claimId`, `#staff-triage`, `#agent-ledger`.
- **Reusable Components:** Button, Form Field (`aria-describedby` errors), Upload Box, Item Card (privacy-redacted for unverified `FOUND`), Confidence Badge (icon + label + `%`), Score Breakdown Bars (4-signal & 3-signal fallback), Agent Timeline, Toast (`aria-live="polite"`), Native `<dialog>` Modal.
- **Accessibility Rules:** Skip-to-content link, `<header>/<nav>/<main>/<footer>` landmarks, strict `h1–h3` hierarchy, visible `<label>` on every input, `aria-live` status/alert updates, modal/route focus management, descriptive `alt` rules, never color alone, stable `data-testid` hooks.
- **Frontend File Plan:** `public/index.html`, `public/styles.css`, `public/js/api.js`, `public/js/auth.js`, `public/js/views.js`, `public/js/main.js` (zero external libraries or icon CDNs).
