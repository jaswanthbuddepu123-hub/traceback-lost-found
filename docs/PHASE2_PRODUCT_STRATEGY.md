# PHASE 2: PRODUCT STRATEGY AND UNIQUE SOLUTION
**Project:** The Lost & Found Detective (PromptWars × NIAT-Aurora Hackathon)

---

## 1. TARGET USERS

### Persona 1: Aarav — The Hurried Campus Student (Loser / Claimant)
- **Goal:** Recover his lost headphones or wallet quickly without broadcasting his personal details to strangers or scrolling through dozens of unorganized posts.
- **Pain Point:** Campus WhatsApp groups and physical notice boards bury posts within hours, descriptions are vague ("found black case near canteen"), and anyone can falsely claim high-value items.
- **How He Uses the Product:** Submits a 30-second lost report with an optional reference photo, brief description, approximate time lost, and campus zone. Receives an in-app match alert when a compatible found item appears, answers 3 tailored ownership questions, and gets a 6-digit handover code to collect his item.

### Persona 2: Meera — The Good Samaritan / Lab Assistant (Finder)
- **Goal:** Hand in a found item responsibly in under a minute without getting spammed by dozens of false claimants asking "is it mine?".
- **Pain Point:** If she posts a clear photo publicly, opportunistic people see every sticker or scratch and pretend the item belongs to them; if she leaves it at a desk without logging it, nobody knows it is there.
- **How She Uses the Product:** Snaps a photo of the found item, picks the time and campus zone where she found it, and optionally adds a private note (e.g., "initials inside zipper"). She never has to screen claimants manually—the system hides private details, quizzes claimants, and only alerts her once ownership is verified to arrange pickup.

### Persona 3: Rajesh — The Campus Security / Helpdesk Handler (Staff Admin)
- **Goal:** Clear the physical lost-and-found shelf accurately, prevent wrongful handovers, and resolve disputed or near-match cases quickly.
- **Pain Point:** The physical desk has boxes of lookalike chargers, bottles, and IDs with paper tags, zero searchability, and manual verification relies on guesswork.
- **How He Uses the Product:** Opens the Staff Triage View to inspect AI-ranked matches (High and Medium confidence), review verification attempt logs (including locked false claims), confirm physical handover using the claimant's 6-digit recovery code, and close resolved cases.

---

## 2. PROBLEM INSIGHT
1. **Vague, mismatched reporting:** Losers write emotional, incomplete descriptions while finders post terse labels ("black pouch"), causing simple keyword search to miss real matches.
2. **Unstructured time and location noise:** Standard feeds mix items across different days and buildings without checking whether a found timestamp is even possible relative to when the item was lost.
3. **Zero ownership proof (or leaked proof):** Posting clear photos publicly exposes unique marks (stickers, scratches, keychains) that let dishonest claimants pass basic checks.
4. **Slow, manual back-and-forth:** Finders and helpdesk staff burn time messaging candidates one by one and forget to follow up once items sit on a shelf.
5. **No recovery closure:** Even when a match is found, systems lack a verified handoff step, leaving items stuck in limbo and duplicate listings active.

---

## 3. PRODUCT CONCEPT

- **Product Name:** **TraceBack**
- **One-Line Pitch:** An AI Lost & Found detective that matches lost and found reports across photos, descriptions, timestamps, and campus zones, verifies ownership through hidden-detail questions, and guides both parties to a PIN-confirmed handover.

### Three Buildable Differentiators
1. **Two-Stage Match Funnel (Deterministic Pre-Filter + Multimodal Gemini Scoring):**
   Before invoking Gemini, plain logic eliminates impossible pairs using item polarity, category compatibility, temporal causality (found cannot be far before lost), and zone distance. Only surviving pairs are sent to Gemini for visual and semantic comparison, combined with deterministic time/location decay into a 0–100 score.
   - *Why it impresses an AI code judge:* Directly demonstrates Efficiency (zero wasted LLM calls on impossible pairs), Testing (pure math and filter rules can be unit-tested independently), and explainable Alignment.
   - *Why it impresses a human reader:* Immediately explains *why* two items matched (e.g., "84/100: visual match + 45 mins apart + 120m away") instead of acting as a black box.

2. **Blind-Vault Secret-Trait Verification:**
   When a finder submits a photo or private note, Gemini extracts 2–3 non-obvious, item-specific traits (e.g., a sticker inside a lid, a scratch on the left hinge, a charm on the zipper) and stores them strictly server-side. Public listings show only sanitized summaries, while claimants must answer 3 non-leading questions generated from those hidden traits within a hard 3-attempt limit.
   - *Why it impresses an AI code judge:* Directly addresses Security and privacy (no leakage of hidden traits or raw close-up photos to unverified users, plus brute-force prevention).
   - *Why it impresses a human reader:* Solves the most relatable real-world flaw of lost-and-found platforms—preventing strangers from claiming items using details visible in a public photo.

3. **Auditable Agentic Case Ledger & 6-Digit Handover Pass:**
   Every report and claim progresses through an explicit state machine driven by 5 single-responsibility agents, recording every triage, match, verification attempt, and notification in a visible timeline, ending in a 6-digit handover PIN confirmed at pickup.
   - *Why it impresses an AI code judge:* Enforces clean Code Quality (clear state transitions and separation of Gemini calls from deterministic business rules) and end-to-end Alignment with "facilitate item recovery through an agentic workflow."
   - *Why it impresses a human reader:* Makes the autonomous workflow observable in real time during a 3-minute live demo.

---

## 4. AGENTIC WORKFLOW DESIGN

### Agents Overview

| Agent | Input | Output | AI vs. Plain Logic | Responsibility |
| :--- | :--- | :--- | :--- | :--- |
| **1. Intake Agent** | Raw submission (polarity `LOST`/`FOUND`, optional photo, description, timestamp, campus zone, optional private finder note) | Normalized item traits (category, color, brand, sanitized public summary) + server-private `hidden_traits` (for `FOUND` items) | **Hybrid:** Plain logic validates inputs, timestamps, and zone bounds; **Gemini** extracts public traits and private `hidden_traits` from photo/notes. | Prevents malformed records, sanitizes public descriptions, and locks secret traits away from public feeds. |
| **2. Matching Agent** | Newly triaged item + active opposite-polarity items | Ranked match candidates with 4-signal score breakdown (`0–100`) and confidence tier (`High`/`Medium`/`Low`) | **Hybrid:** Plain logic runs Stage-1 pre-filter, calculates time/location scores, and computes weighted sum; **Gemini** scores visual + description similarity on survivors only. | Autonomously discovers and ranks potential matches without burning AI calls on impossible pairs. |
| **3. Verification Agent** | Claim request, claimant answers, server-private `hidden_traits`, attempt counter | 3 non-leading verification questions OR pass/fail verdict (`Verified` / `Attempts Remaining` / `Rejected_Locked`) | **Hybrid:** Plain logic enforces the 3-attempt cap and computes pass/fail threshold; **Gemini** generates neutral questions and grades answers against hidden traits. | Proves ownership without revealing secret traits or confirming partial guesses. |
| **4. Notification Agent** | Workflow state-transition events (high match, verification pass/fail, handover ready) | **Real** in-app notification feed entries + **Simulated** email/SMS dispatch log entries | **Plain Logic:** Deterministic event-to-template formatting (no Gemini call needed). | Keeps loser, finder, and staff informed inside the app and displays simulated external alerts clearly. |
| **5. Handover Agent** | Verified claim ID, finder/staff pickup window & desk/zone, claimant 6-digit recovery PIN | 6-digit recovery pass + pickup instructions; final PIN verification closing Claim and paired Items | **Plain Logic:** Deterministic 6-digit PIN generation, validation, and closure transition. | Completes real-world recovery and removes resolved items from future matching. |

*(Simulation clarity: In-app notifications stored and displayed in the live UI are **REAL**; external email and SMS notifications are **SIMULATED** in an on-screen "Simulated Alert Outbox" log so no third-party mail/SMS credentials are required.)*

### Entity States

**Item States (Lost or Found):**
- `Reported` — Initial submission received, awaiting validation and AI profiling.
- `Triaged` — Validated, public summary and (for Found items) hidden traits extracted; eligible for matching.
- `Candidate_Matched` — Paired with at least one High-confidence (`>= 75`) or user-selected Medium-confidence (`50–74`) opposite item.
- `Claim_Verified` — Ownership proven by a claimant; awaiting physical pickup.
- `Handed_Over` — Physical recovery confirmed via 6-digit PIN; item archived from active search.
- `Closed_Expired` — Manually withdrawn by owner/staff or closed after retention window.

**Claim States (Links one Claimant/Lost Report to one Found Item):**
- `Pending_Questions` — Claim opened; Verification Agent preparing 3 non-leading questions.
- `Verifying` — Questions active; claimant has 1 to 3 attempts remaining.
- `Verified` — Ownership verified; 6-digit recovery PIN issued.
- `Rejected_Locked` — 3 failed attempts reached; claimant permanently blocked from this Found item.
- `Handover_Scheduled` — Pickup time window and campus desk/spot confirmed.
- `Completed` — 6-digit PIN matched at pickup; recovery finished.

### State-Transition List
- **Item `Reported` → `Triaged`**: Triggered by *Intake Agent* after input validation and Gemini trait extraction.
- **Item `Triaged` → `Candidate_Matched`**: Triggered by *Matching Agent* when a candidate pair scores `>= 75` (auto) or `50–74` (when user/staff selects it for verification).
- **Claim (new) → `Pending_Questions` → `Verifying`**: Triggered when claimant initiates verification on a matched Found item (*Verification Agent* generates 3 questions).
- **Claim `Verifying` → `Verified`**: Triggered by *Verification Agent* when >= 2 of 3 answers grade as `MATCH` (and overall grade >= 0.70); triggers *Notification Agent* and transitions paired Lost & Found Items from `Candidate_Matched` → `Claim_Verified`.
- **Claim `Verifying` → `Verifying`**: Triggered by *Verification Agent* on a failed attempt when `attempts_used < 3` (decrements remaining attempts; triggers *Notification Agent*).
- **Claim `Verifying` → `Rejected_Locked`**: Triggered by *Verification Agent* on the 3rd failed attempt (`attempts_used == 3`); triggers *Notification Agent* to alert staff and returns Found Item to `Triaged` if no other active high matches remain.
- **Claim `Verified` → `Handover_Scheduled`**: Triggered by *Handover Agent* when finder or staff sets pickup spot and generates the 6-digit PIN (*Notification Agent* delivers PIN to claimant).
- **Claim `Handover_Scheduled` → `Completed`**: Triggered by *Handover Agent* when claimant's 6-digit PIN is confirmed at pickup; transitions both Lost and Found Items from `Claim_Verified` → `Handed_Over` and notifies both parties.
- **Item `Triaged` / `Candidate_Matched` → `Closed_Expired`**: Triggered by owner or staff cancellation/expiry.

---

## 5. MATCHING DESIGN

### Stage 1: Cheap Deterministic Pre-Filter (Zero AI Calls)
Before calling Gemini, every candidate pair `(Lost Item L, Found Item F)` must pass 6 deterministic checks:
1. **Opposite Polarity:** `L.type == LOST` and `F.type == FOUND`.
2. **Active Status:** Both items are in `Triaged` or `Candidate_Matched` (never `Claim_Verified`, `Handed_Over`, or `Closed_Expired`).
3. **Category Compatibility:** `L.category == F.category`, or either item is tagged `Other`.
4. **Temporal Causality:** Found time cannot precede lost time beyond a 2-hour memory buffer, nor exceed a 30-day window:
   `−2 hours <= (F.timestamp − L.timestamp) <= 30 days`.
5. **Spatial Bound:** Haversine distance between `L.zone_coords` and `F.zone_coords` is `<= 15 km` (same campus/city perimeter).
6. **No Duplicate / Locked Pair:** Skip pairs already evaluated (unless edited) or previously `Rejected_Locked` for the same claimant.

### Stage 2: Explainable 4-Signal Scoring Formula
Pairs passing Stage 1 are scored on a `0` to `100` scale using four normalized sub-scores in `[0.0, 1.0]`:

- **Image Similarity ($S_{\text{img}} \in [0, 1]$):** Gemini multimodal visual comparison of `L.image` and `F.image` (shape, primary color, material, visible logos/marks).
- **Description Similarity ($S_{\text{desc}} \in [0, 1]$):** Gemini semantic comparison of `L.description` and `F.description` plus structured tag overlap (brand, model, contents).
- **Timestamp Proximity ($S_{\text{time}} \in [0, 1]$):** Deterministic linear decay over $T_{\max} = 168\text{ hours}$ (7 days), where any $\Delta t \le 0$ within the 2-hour grace buffer gets full credit ($\Delta t_{\text{eff}} = \max(0,\; t_{\text{found}} - t_{\text{lost}})$):
  $$S_{\text{time}} = \max\left(0,\; 1 - \frac{\Delta t_{\text{eff}}}{168}\right)$$
- **Location Proximity ($S_{\text{loc}} \in [0, 1]$):** Deterministic linear decay over $D_{\max} = 2000\text{ meters}$ using Haversine distance $d$ between campus zone coordinates:
  $$S_{\text{loc}} = \max\left(0,\; 1 - \frac{d}{2000}\right)$$

**Combined Formula (When Both Items Have Photos):**
$$\text{MatchScore} = 100 \times \left(0.35\,S_{\text{img}} + 0.30\,S_{\text{desc}} + 0.15\,S_{\text{time}} + 0.20\,S_{\text{loc}}\right)$$

**Missing-Photo Fallback Formula (When Either Item Has No Photo):**
To avoid unfairly penalizing text-only reports, the `0.35` image weight is redistributed cleanly across the remaining 3 signals:
$$\text{MatchScore}_{\text{no-img}} = 100 \times \left(0.50\,S_{\text{desc}} + 0.20\,S_{\text{time}} + 0.30\,S_{\text{loc}}\right)$$

### Confidence Thresholds
- **High Confidence (`75 – 100`):** Auto-promotes pair to `Candidate_Matched`, sends immediate match notification to claimant, and places pair at the top of the Staff Triage queue.
- **Medium Confidence (`50 – 74`):** Saved as a potential match on the user/staff dashboard for manual inspection; claimant can choose to trigger Verification.
- **Low Confidence (`0 – 49`):** Filtered out from notifications and hidden from main feeds (logged only for auditability).

---

## 6. OWNERSHIP VERIFICATION DESIGN

### Question Generation from Hidden Details
1. During Found-Item Intake, Gemini inspects the uploaded photo and optional private finder note to extract **2–3 objective, non-obvious `hidden_traits`** (e.g., *"faded blue tape on charging cable"*, *"initials 'A.M.' on inner pocket tag"*, *"cracked bottom-left corner"*).
2. If an item has fewer than 2 visible/noted hidden traits, Intake prompts the finder with one optional quick field (*"Name one detail only the owner would know"*), ensuring every verifiable item has concrete anchor facts.
3. When a claimant opens verification, Gemini receives `hidden_traits` and generates **3 neutral, non-leading questions** (e.g., *"Are there any markings, stickers, or wear inside the front flap?"* rather than *"What initials are written inside?"*).

### Answer Grading & Pass Rule
- Gemini grades each of the 3 answers independently against `hidden_traits` as `MATCH` (`1.0`), `PARTIAL` (`0.5`), or `MISMATCH` (`0.0`).
- **Deterministic Pass Rule:** A claim passes **only if** total score `>= 2.0 / 3.0` AND at least 2 questions are `MATCH` (with zero direct contradiction on an explicit unique identifier such as initials or lockscreen subject).

### Attempt Limits
- Hard server-side limit of **3 attempts per `(claimant, found_item)` pair**.
- Each failed attempt decrements `attempts_remaining` (`2`, `1`, `0`). On the 3rd failure, the claim transitions to `Rejected_Locked`, blocking any further attempts by that user on that item and alerting staff.

### Preventing Secret-Detail Leakage
- **Split Public vs. Private Payload:** `hidden_traits`, private finder notes, and grading rationales are never included in public feed queries or claimant-facing responses.
- **Image Redaction / Gating:** Public and pre-verification match views display a sanitized AI summary and a generic category card (or blurred/low-res preview), never the raw high-resolution found photo stored in Cloud Storage.
- **Zero-Hint Feedback:** Failed attempts return only *"Verification unsuccessful — N attempts remaining"* without revealing which question failed or what the expected trait was.
- **Generic Error on Lock:** Locked users see only that the attempt limit was reached and staff review is required.

---

## 7. MVP SCOPE (4 to 5 Hour Solo Build)

| Priority | Feature | Official Problem Statement Phrase | Time Estimate |
| :--- | :--- | :--- | :--- |
| **Must 1** | **Multimodal Lost & Found Intake & Privacy Vault** (form + photo upload to Cloud Storage, Firebase Auth/demo login, Gemini public summary + private `hidden_traits` extraction) | *"lost and found items using images, descriptions, timestamps, and locations"* | **60 mins** |
| **Must 2** | **Two-Stage Autonomous Matching Engine** (deterministic pre-filter, 4-signal scoring formula with no-image fallback, Gemini visual/text comparison, unit-tested math) | *"intelligently matches ... autonomously identify potential matches"* | **65 mins** |
| **Must 3** | **Blind-Vault Ownership Verification** (3 neutral questions from hidden traits, Gemini answer grading, 3-attempt lockout, non-leaking responses) | *"verify ownership through relevant questions"* | **60 mins** |
| **Must 4** | **In-App Notifications & Simulated Alert Outbox** (Firestore-backed notification feed for matches/claims/lockouts + simulated email/SMS log panel) | *"notify users"* | **35 mins** |
| **Must 5** | **Agentic Workflow Ledger, Handover Pass & Cloud Run Deploy** (state machine, 6-digit recovery PIN flow, staff triage view, Secret Manager + Cloud Run deploy & smoke test) | *"facilitate item recovery through an agentic workflow"* | **65 mins** |
| **Should 1** | **Pre-loaded Demo Reset / Seed Button** (1-click restore of the 11 seed items for clean live judging) | Supports reliable demonstration | *(If ahead)* |
| **Should 2** | **Confidence Filter & Manual Medium-Match Promotion** (staff/loser toggle to inspect 50–74 matches) | Enhances match discovery | *(If ahead)* |
| **Should 3** | **Accessible High-Contrast & Keyboard-Navigable Stepper** (ARIA live regions for verification feedback, clear focus states) | Supports Accessibility parameter | *(Baseline semantics in Musts; polish if ahead)* |
| **Won't 1** | **Real SMS / Email Delivery (Twilio / SendGrid)** | Excluded: paid/credential setup overhead; simulated clearly in UI instead | — |
| **Won't 2** | **Interactive Google Maps Embed / Live GPS Tracking** | Excluded: Maps billing/key setup overhead; campus zone coordinates + Haversine work faster and unit-test cleanly | — |
| **Won't 3** | **Live Chat Between Finder & Claimant** | Excluded: increases scam/social-engineering leakage risk before verification | — |
| **Won't 4** | **Native Mobile App / Multi-Language Translation** | Excluded: responsive web app on Cloud Run covers desktop and mobile within 5 hours | — |

**Total Must Time Estimate:** `60 + 65 + 60 + 35 + 65 = 285 minutes` (**4 hours 45 minutes**, fitting cleanly in the 4–5 hour build window).

---

## 8. DEMO DATA AND DEMO STORY

### Seed Dataset (11 Realistic Campus Items: 6 Found, 5 Lost)

| ID | Polarity | Item Title | Photo? | Time & Zone | Purpose in Demo |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **F-01** | Found | Matte Black Wireless Earbuds Case | Yes | Today 11:20 AM, Central Library 2F | **Flagship Match Target** — hidden traits: green lightning sticker inside lid, scuffed hinge, USB-C dust plug. |
| **L-01** | Lost | Sony Black Earbuds Charging Case | Yes | Today 10:15 AM, Central Library 1F | **Flagship Pair (`~88/100` High)** — matches F-01 across all 4 signals; walks through live Verification & Handover. |
| **F-02** | Found | Navy Canvas Backpack | Yes | Yesterday 2:00 PM, Engineering Block B | **Pre-Filter Decoy** — tests temporal causality against L-02 (lost *today*, so impossible match filtered out at 0 AI cost). |
| **L-02** | Lost | Dark Blue College Backpack | Yes | Today 9:00 AM, Engineering Block A | **Temporal Rejection Case** — proves F-02 is discarded cheaply before Gemini runs. |
| **F-03** | Found | Brown Leather Bifold Wallet | Yes | Today 1:05 PM, Main Cafeteria | **False-Claimant / Lockout Demo** — hidden traits: metro card in back slot, torn corner on ID window; used to show 3-attempt lock. |
| **F-04** | Found | Silver Steel Water Bottle | No | Today 12:30 PM, Sports Complex | **No-Image Fallback Case** — tests `MatchScore_no-img` re-normalized weights against L-03. |
| **L-03** | Lost | Metallic Insulated Bottle (Dent on base) | No | Today 11:45 AM, Sports Complex | **No-Image Medium/High Match (`~78/100`)** — proves matching works cleanly without photos. |
| **F-05** | Found | Keyring with 3 Keys & Red Tag | Yes | Yesterday 5:30 PM, Main Gate | **Spatial Distance Check** — same campus category pool; tests location decay vs. distant lost reports. |
| **L-04** | Lost | Hostel Room Keys on Lanyard | Yes | Yesterday 4:00 PM, Hostel Block C (~1.6 km away) | **Medium Confidence (`~58/100`)** — demonstrates `50–74` Medium tier appearing for review without auto-triggering urgent alerts. |
| **F-06** | Found | Transparent Rim Prescription Glasses | Yes | 2 days ago, Lecture Hall 4 | **Already Verified / Handover Pending** — shows active `Claim_Verified` state in Staff Triage View. |
| **L-05** | Lost | Scientific Calculator (Casio fx-991) | No | 3 days ago, Exam Hall | **Unmatched Active Baseline** — demonstrates `Triaged` state waiting for a future match. |

### 3-Minute End-to-End Demo Story
- **0:00 – 0:30 (Problem & Privacy Hook):** Open TraceBack on the public Cloud Run URL. Show the Found Feed where **F-01** (Black Earbuds Case) displays only a sanitized AI summary and generic badge—no raw photo or hidden traits exposed—proving thieves cannot copy stickers from public listings.
- **0:30 – 1:15 (Intake & Two-Stage Matching):** Log in as Student Aarav (demo quick-login) and submit **L-01** (photo of his earbuds case, lost 10:15 AM at Central Library 1F). Show the live Agent Activity Ledger: *Intake Agent* triages L-01; *Matching Agent* Stage-1 pre-filter instantly discards **F-02** (wrong category/time) with 0 AI calls, then Gemini scores **F-01** at **88/100 (High Confidence)** with a 4-signal breakdown (`Image`, `Description`, `Time`, `Location`).
- **1:15 – 2:05 (Blind-Vault Verification & Anti-Leakage):** Aarav receives a real in-app alert (plus simulated email/SMS preview in the Alert Outbox) and clicks *Verify Ownership*. Show the 3 neutral Gemini-generated questions (*"Are there any stickers inside the lid?"*, *"Describe any wear on the hinge"*, *"Is anything attached to the charging port?"*). First enter one intentionally wrong guess to show the non-leaking feedback (*"2 attempts remaining"*), then submit the correct answers (`green lightning sticker`, `scuffed hinge`, `dust plug`). Claim transitions `Verifying` → `Verified`.
- **2:05 – 2:45 (Handover & Staff Closure):** Switch to Staff Handler Rajesh's view. Show the verified claim, generate/display the 6-digit recovery PIN (e.g., `482-910`), enter the PIN at the "Library Helpdesk" confirmation panel, and transition both **L-01** and **F-01** to `Handed_Over` and Claim to `Completed`.
- **2:45 – 3:00 (Edge Cases Recap):** Briefly point to **F-03** (showing a `Rejected_Locked` false claim after 3 wrong guesses) and **L-03/F-04** (showing no-image fallback scoring), proving the system handles edge cases cleanly.

---

## 9. EVALUATION MAPPING

| Judging Parameter | Product / Design Decision Supporting It |
| :--- | :--- |
| **Code Quality** | Strict separation of 5 single-responsibility agents and deterministic scoring/state rules isolated from Gemini prompts; explicit item/claim state machine prevents invalid transitions. |
| **Security** | Server-side Blind Vault strips `hidden_traits` and raw found photos from unverified responses; 3-attempt lockout stops brute-force claims; Firebase Auth enforces user/staff role checks; Secret Manager holds the Gemini API key outside the repo; strict input/file validation at Intake. |
| **Efficiency** | Stage-1 deterministic pre-filter eliminates impossible pairs (wrong polarity, category, impossible timestamps, >15 km distance) before calling Gemini; Notification and Handover Agents use zero AI calls; image assets stored in Cloud Storage keep the repo well under 10 MB. |
| **Testing** | Time decay ($S_{\text{time}}$), distance decay ($S_{\text{loc}}$), weighted score combination, no-image weight re-normalization, Stage-1 pre-filter rules, threshold bucketing, and 3-attempt lockout logic are all pure deterministic rules designed for fast unit tests without mocking live APIs. |
| **Accessibility** | Semantic HTML landmarks, keyboard-only navigable intake and verification forms, clear contrast badges for confidence tiers (text + icon + percentage, not color alone), and screen-reader-friendly status updates during verification and handover. |
| **Alignment** | Every Must feature maps directly to a clause in the official problem statement: 4-signal intake, intelligent autonomous matching, question-based verification, user notifications, and agentic handover recovery. |
| **Google Services** | Every selected service has one distinct, non-redundant role: **Gemini API** (multimodal extraction, matching, Q&A grading), **Cloud Firestore** (items, masked traits, states, notifications, logs), **Cloud Storage** (private image storage), **Firebase Authentication** (finder/claimant/staff identity), **Secret Manager** (API key protection), **Cloud Run** (public HTTPS deployment). *(Google Maps Platform omitted intentionally because campus zone coordinates + Haversine satisfy distance scoring faster with zero billing/key risk.)* |

---

## 10. RISKS AND CUTS

| Rank | Risk | Mitigation & What Gets Cut First if Time Runs Short |
| :--- | :--- | :--- |
| **1** | **Gemini API latency, rate limits, or malformed JSON responses** during matching/verification | Enforce strict structured output prompts + defensive fallback defaults; if live Gemini throttles during testing, **cut** live re-scoring on every page load (score only once on Intake and cache results in Firestore). |
| **2** | **Firebase Auth + Cloud Storage CORS/permissions setup eating >60 mins** | Use a single unified Firebase/GCP project config early. **Cut first if blocked past Hour 2:** simplify Auth to a lightweight signed role-session selector (keeping server-side Blind Vault & attempt locks intact) and store resized compressed thumbnails or fallback safely so Must 2–5 stay on schedule. |
| **3** | **Cloud Run container build/deploy failing close to the 5:00 PM deadline** | Deploy a minimal "hello + healthcheck" revision to Cloud Run by Hour 3 (`~2:00 PM`) to verify IAM, Secret Manager binding, and URL early, rather than deploying for the first time at 4:30 PM. |
| **4** | **Scope creep in UI polish or Should features** | Strictly freeze Must 1–5 first. **Cut in order:** (1) `Should 3` polish beyond baseline semantic accessibility, (2) `Should 2` manual Medium-match promotion UI, (3) `Should 1` in-UI reset button (use a quick CLI/admin seed call instead). |
| **5** | **Demo data getting mutated or locked right before final presentation** | Keep dedicated untouched flagship pair (`L-01`/`F-01`) or quick re-seed script ready so a fresh clean run is always 10 seconds away before recording/judging. |

---

## SELF-VERIFICATION CHECKS
- **Every Must feature maps to a phrase in the official problem statement:** Verified (Must 1 → images/descriptions/timestamps/locations; Must 2 → intelligently matches / autonomously identify potential matches; Must 3 → verify ownership through relevant questions; Must 4 → notify users; Must 5 → facilitate item recovery through an agentic workflow).
- **Every agent has a clear input, output, and states:** Verified (all 5 agents define Input, Output, AI vs. Plain Logic, and map to explicit Item and Claim state transitions).
- **The scoring formula is explainable and testable:** Verified (linear time/distance decay, explicit 4-signal weights summing to 1.00, no-image fallback weights summing to 1.00, and High/Medium/Low thresholds).
- **Total Must time fits in about 4 to 5 hours:** Verified (`60 + 65 + 60 + 35 + 65 = 285` minutes = 4 hours 45 minutes).
- **Every Google service listed has one clear purpose:** Verified (6 services listed, each with one distinct purpose; Google Maps Platform explicitly excluded as unnecessary overhead).

---

## DECISIONS LOCKED
- **Product Name:** TraceBack
- **One-Line Pitch:** An AI Lost & Found detective that matches lost and found reports across photos, descriptions, timestamps, and campus zones, verifies ownership through hidden-detail questions, and guides both parties to a PIN-confirmed handover.
- **Differentiators (3):**
  - Two-Stage Match Funnel (deterministic pre-filter before Gemini + explainable 4-signal scoring with no-image fallback).
  - Blind-Vault Secret-Trait Verification (server-private hidden traits, neutral 3-question check, 3-attempt lockout, redacted public previews).
  - Auditable Agentic Case Ledger & 6-Digit Handover Pass (real-time state timeline + PIN-confirmed recovery).
- **Agents (5):**
  - Intake Agent (Plain validation + Gemini attribute & hidden-trait extraction)
  - Matching Agent (Plain pre-filter & time/location math + Gemini visual/description scoring)
  - Verification Agent (Plain 3-attempt lock & pass rule + Gemini non-leading Q&A grading)
  - Notification Agent (Plain logic: real in-app Firestore feed + simulated email/SMS log)
  - Handover Agent (Plain logic: 6-digit recovery PIN generation & pickup closure)
- **Must Features (5):**
  - Must 1: Multimodal Lost & Found Intake & Privacy Vault (60 mins)
  - Must 2: Two-Stage Autonomous Matching Engine (65 mins)
  - Must 3: Blind-Vault Ownership Verification (60 mins)
  - Must 4: In-App Notifications & Simulated Alert Outbox (35 mins)
  - Must 5: Agentic Workflow Ledger, Handover Pass & Cloud Run Deploy (65 mins)
- **Google Services (6):**
  - Gemini API: Multimodal attribute/hidden-trait extraction, visual+text match scoring, and verification Q&A grading.
  - Cloud Firestore: Persistent storage for items, masked traits, claims, agent logs, and in-app notifications.
  - Cloud Storage: Private storage for uploaded lost/found item images outside the repository.
  - Firebase Authentication: Role and ownership verification for finders, claimants, and staff handlers.
  - Secret Manager: Secure runtime storage for the Gemini API key and app secrets.
  - Cloud Run: Public HTTPS hosting for the containerized web application.
