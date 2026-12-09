# PHASE 3: TECHNICAL ARCHITECTURE
**Project:** TraceBack — The Lost & Found Detective (PromptWars × NIAT-Aurora Hackathon)
**Upstream Spec:** [PHASE2_PRODUCT_STRATEGY.md](./PHASE2_PRODUCT_STRATEGY.md)

---

## LOCKED DECISIONS ALIGNMENT & ARCHITECTURAL UPDATES
Locked decisions from `docs/PHASE2_PRODUCT_STRATEGY.md` are preserved with **one explicit, justified change** (plus tightened security/build rules):
- **Preserved:** **TraceBack** product concept, all 3 differentiators, all 5 agents (`IntakeAgent`, `MatchingAgent`, `VerificationAgent`, `NotificationAgent`, `HandoverAgent`), all 5 Must features, single verification pass rule (`>= 2 of 3 MATCH` AND `total >= 2.0`), and omission of Google Maps Platform.
- **Explicit Change — Authentication Decision (`Firebase Authentication` → `Signed Role-Session with Server-Side Role Checks`):**
  - *Decision:* Replaced Firebase Auth (Google Sign-In) with an **HMAC-SHA256 Signed Role-Session** (`HttpOnly; SameSite=Lax` cookie verified server-side using `SESSION_SECRET` from Secret Manager).
  - *Why (~25–30 min build vs. ~60+ min OAuth risk):* Real Google Sign-In requires OAuth consent configuration, Firebase Web SDK keys, and dynamic Cloud Run `.run.app` authorized-domain whitelisting, and adds friction when demonstrating 3 personas (`Aarav`, `Meera`, `Rajesh`) in 3 minutes. A signed role-session works identically on `localhost` and Cloud Run, is cryptographically unforgeable (`crypto.timingSafeEqual`), never trusts client-supplied roles (`uid` and `role` are assigned strictly from a server-side account registry), and takes ~30 minutes to build and unit-test.
- **Google Services (5):** Gemini API, Cloud Firestore, Cloud Storage, Secret Manager, Cloud Run.

---

## 1. ARCHITECTURE OVERVIEW

```mermaid
flowchart TD
    Browser["Browser SPA (HTML / CSS / Vanilla JS)"]
    CloudRun["Cloud Run Container (Node.js 20 + Express)"]
    Middleware["Security Middleware (Helmet, Rate Limit, Signed Session, Multer)"]
    Routes["Express REST Routes"]
    Orchestrator["Agent Orchestrator"]
    Domain["Pure Domain Logic (Prefilter, Scoring, Geo, State Machine)"]
    Agents["5 Agents (Intake, Matching, Verification, Notification, Handover)"]
    Gemini["Gemini API (gemini-2.5-flash)"]
    Firestore["Cloud Firestore (items, item_secrets, matches, claims, logs)"]
    Storage["Cloud Storage (Private Item Photos)"]
    Secrets["Google Secret Manager (GEMINI_API_KEY, SESSION_SECRET)"]

    Browser -->|"HTTPS + HttpOnly Signed Session Cookie"| CloudRun
    CloudRun --> Middleware
    Middleware -->|"Verify HMAC-SHA256 Session"| Routes
    Routes --> Orchestrator
    Orchestrator --> Agents
    Agents --> Domain
    Agents -->|"Structured JSON Calls"| Gemini
    Agents -->|"Read / Write"| Firestore
    Agents -->|"Upload / Stream Proxy"| Storage
    Secrets -.->|"Runtime Env Injection"| CloudRun
```

### Example Request Flow: Submitting a Lost Report (`POST /api/items`)
1. **Session & Upload Validation:** The browser sends a multipart form request (description, timestamp, campus zone, optional photo, and signed `HttpOnly` session cookie) to Cloud Run. `auth.js` verifies the HMAC-SHA256 session signature and attaches `req.user` (`uid`, `role`), `rateLimit.js` checks quotas, `upload.js` validates image size (`<= 5 MB`) and magic bytes (`JPEG`/`PNG`/`WebP`), and `itemValidator.js` validates fields with Zod.
2. **Intake Agent Execution:** `orchestrator.js` triggers `intakeAgent.js`. If a photo is attached, `storageService.js` saves it to the private Cloud Storage bucket. `geminiService.js` extracts normalized category, tags, and a sanitized `publicSummary` (plus `hiddenTraits` if `polarity === "FOUND"`), writing the item to `items` (and any secrets to `item_secrets`) in state `Triaged`.
3. **Autonomous Matching Funnel:** `orchestrator.js` immediately invokes `matchingAgent.js`. First, pure `prefilter.js` eliminates impossible `FOUND` items (wrong category, impossible timestamps, >15 km away, or inactive states) at zero AI cost. Only surviving pairs call `geminiService.js` for visual/description comparison, then pure `scoring.js` computes the 0–100 score.
4. **Notification & Response:** Any High-confidence match (`>= 75`) promotes the pair to `Candidate_Matched`, writes a real in-app notification + simulated email/SMS preview via `notificationAgent.js`, logs every step to `agent_logs`, and returns the sanitized item + ranked matches to the browser.

---

## 2. TECH STACK TABLE

| Layer | Technology | Version | Why Chosen |
| :--- | :--- | :--- | :--- |
| **Runtime** | Node.js | `20 LTS` | Fast cold starts on Cloud Run, native `fetch` and `crypto` (HMAC-SHA256 & `timingSafeEqual`), and built-in `node:test` runner. |
| **Web Server** | Express | `^4.21.2` | Minimalist, battle-tested HTTP API router that also serves static frontend files from one container. |
| **AI SDK** | `@google/genai` | `^0.14.0` | Official Google Gemini SDK supporting multimodal image+text prompts and strict JSON `responseSchema` with `gemini-2.5-flash`. |
| **Database SDK** | `@google-cloud/firestore` | `^7.11.0` | Official Firestore client using Cloud Run Application Default Credentials with zero Firebase Auth client overhead. |
| **Storage SDK** | `@google-cloud/storage` | `^7.15.0` | Official GCS client for private image uploads and authorized stream proxying. |
| **Validation** | `zod` | `^3.24.2` | Enforces strict schema validation on both incoming HTTP payloads and outgoing Gemini structured JSON outputs. |
| **File Upload** | `multer` | `^1.4.5-lts.1` | Parses multipart image uploads strictly in memory (`5 MB` cap) without writing temporary files to container disk. |
| **Security Middleware** | `helmet`, `express-rate-limit` | `^8.0.0`, `^7.5.0` | Adds secure HTTP headers (CSP, frameguard) and protects login, AI, and verification endpoints from abuse. |
| **Frontend** | Plain HTML5, CSS3, Vanilla JS | ES2022 | Zero build step, zero frontend `node_modules`, fast page loads, full ARIA semantic control, keeps repo well under `10 MB`. |
| **Testing** | Node.js `node:test` & `node:assert/strict` | Built-in (Node 20) | Zero external devDependencies; runs deterministic unit tests in milliseconds. |
| **Container & Hosting** | Docker + Cloud Run | `node:20-slim` | One portable container deployed to a public HTTPS URL with runtime secrets injected from Secret Manager. |

*(Total runtime npm dependencies: 8 packages. Total devDependencies: 0.)*

---

## 3. COMPLETE FOLDER STRUCTURE

```text
PromptWars-Hackathon/
├── .dockerignore                      # Excludes docs, tests, git metadata, and env files from Docker image
├── .env.example                       # Documents required runtime env vars (never contains real secrets)
├── .gitignore                         # Ignores node_modules, local .env, and build artifacts
├── Dockerfile                         # Single-container Node 20 build for Cloud Run on port 8080
├── package.json                       # Minimal manifest with 8 runtime deps and native node --test scripts
├── README.md                          # Setup, architecture summary, test commands, and Cloud Run deploy steps
├── docs/
│   ├── PHASE2_PRODUCT_STRATEGY.md     # Product strategy, personas, MVP scope, and demo story
│   └── PHASE3_ARCHITECTURE.md         # This technical architecture specification
├── seed-assets/                       # Tiny compressed demo thumbnails (< 100 KB each, < 500 KB total) uploaded to GCS by seedService
├── src/
│   ├── app.js                         # Creates Express app, wires middleware, mounts API routes, serves public/
│   ├── server.js                      # Loads config, starts HTTP listener on PORT, handles graceful shutdown
│   ├── config/
│   │   ├── env.js                     # Reads and validates env vars (GEMINI_API_KEY, SESSION_SECRET, bucket, project)
│   │   ├── gcp.js                     # Initializes Firestore and Cloud Storage clients via ADC
│   │   ├── accounts.js                # Authoritative server-side demo/user account & role registry (never trusts client roles)
│   │   └── zones.js                   # Static campus zone catalog (id, label, lat, lng) for spatial scoring
│   ├── middleware/
│   │   ├── auth.js                    # Verifies HMAC-SHA256 signed session cookie, enforces expiry, attaches req.user (uid, role)
│   │   ├── rateLimit.js               # Rate limiters: global API, login, AI-intensive routes, and claim verification
│   │   ├── upload.js                  # Multer memory upload (5 MB max) + JPEG/PNG/WebP magic-byte verification
│   │   └── errorHandler.js            # Maps thrown errors to clean JSON responses without leaking stack traces
│   ├── validators/
│   │   ├── itemValidator.js           # Zod schemas for item creation, query params, and close actions
│   │   ├── claimValidator.js          # Zod schemas for starting claims, verification answers, and PIN handover
│   │   └── aiSchemas.js               # Zod schemas validating all 4 Gemini JSON output payloads
│   ├── domain/                        # Pure deterministic modules (no DB, no network, no Gemini imports)
│   │   ├── geo.js                     # Haversine distance calculation between campus zone coordinates
│   │   ├── prefilter.js               # Stage-1 6-rule compatibility filter eliminating impossible item pairs
│   │   ├── scoring.js                 # Time/location decay, 4-signal formula, no-image fallback, tier thresholds
│   │   ├── privacy.js                 # Pure DTO mappers stripping private fields and redacting unverified photos
│   │   └── stateMachine.js            # Item/Claim transition guards, 3-attempt lock check, single pass-score evaluator
│   ├── services/
│   │   ├── sessionService.js          # Signs/verifies HMAC-SHA256 role-session tokens using timingSafeEqual
│   │   ├── geminiService.js           # @google/genai wrapper with 10s timeout, 1 retry, Zod check, safe fallbacks
│   │   ├── firestoreService.js        # Firestore CRUD & atomic transactions for items, secrets, matches, claims
│   │   ├── storageService.js          # Uploads images to Cloud Storage and streams authorized image previews
│   │   └── seedService.js             # Idempotent loader uploading tiny seed-assets to GCS and writing 11 demo items
│   ├── agents/
│   │   ├── orchestrator.js            # Coordinates multi-agent flows (Report->Match->Notify, Verify->Notify->Handover)
│   │   ├── intakeAgent.js             # Validates input, stores image, invokes Gemini for summary & hidden traits
│   │   ├── matchingAgent.js           # Runs Stage-1 prefilter, calls Gemini on survivors, persists scored matches
│   │   ├── verificationAgent.js       # Freezes 3 neutral questions on start, enforces 3-attempt lock, grades answers
│   │   ├── notificationAgent.js       # Writes real in-app Firestore alerts + simulated email/SMS log entries
│   │   └── handoverAgent.js           # Issues 6-digit recovery PIN, sets pickup details, closes recovered items
│   └── routes/
│       ├── healthRoutes.js            # GET /api/health readiness probe (deployed in Milestone 1)
│       ├── authRoutes.js              # POST /api/auth/login, POST /api/auth/logout, GET /api/auth/me
│       ├── itemRoutes.js              # Item reporting, sanitized listing, authorized image proxy, closing
│       ├── matchRoutes.js             # Ranked match retrieval and manual promotion of Medium matches
│       ├── claimRoutes.js             # Claim creation, answer verification, handover scheduling & PIN confirm
│       ├── notificationRoutes.js      # User notification feed and mark-as-read endpoints
│       └── staffRoutes.js             # Staff triage queue, agent audit ledger, and protected demo seed trigger
├── public/
│   ├── index.html                     # Accessible SPA shell (Feed, Report, Verify/Cases, Alerts, Staff Triage)
│   ├── styles.css                     # High-contrast responsive styles, status badges, accessible focus states
│   └── js/
│       ├── api.js                     # Fetch client using credentials: "include" and normalizing API error states
│       ├── auth.js                    # Persona/credential login form & sign-out UI (calls POST /api/auth/login)
│       ├── views.js                   # Renders sanitized feeds, match scorecards, Q&A modal, PIN flow, alert outbox
│       └── main.js                    # Tab state, form handlers, polling/refresh, ARIA live announcements
└── tests/
    ├── geo.test.js                    # Unit tests for Haversine distance calculations
    ├── prefilter.test.js              # Unit tests for all 6 Stage-1 pre-filter rules and 2-hour grace edge case
    ├── scoring.test.js                # Unit tests for 4-signal math, no-image fallback weights, and tier thresholds
    ├── privacy.test.js                # Unit tests proving hidden traits and raw found photos never leak in public DTOs
    ├── session.test.js                # Unit tests for HMAC role-session signing, tamper rejection, and expiry
    └── stateMachine.test.js           # Unit tests for Item/Claim transitions, >=2 MATCH & >=2.0 rule, and 3-attempt lock
```

---

## 4. DATA MODELS (Cloud Firestore)

> **Security Isolation Rule:** Secret details of found items (`hiddenTraits`, `privateFinderNote`) live in a dedicated **`item_secrets`** collection rather than inside `items`, ensuring standard feed queries cannot accidentally read or serialize secrets.

### 1. `items/{itemId}`
| Field | Type | Visibility | Description |
| :--- | :--- | :--- | :--- |
| `id` | `string` | Public | Document ID (e.g., `F-01`, `L-01`, or UUID). |
| `polarity` | `"LOST" \| "FOUND"` | Public | Whether the item was lost or found. |
| `reporterUid` | `string` | Owner / Staff | Server-assigned user UID of submitter (masked in public feeds). |
| `title` | `string` | Public | Short item title (`3–80` chars). |
| `category` | `string` | Public | `Electronics`, `Wallet/ID`, `Keys`, `Bags`, `Bottle/Gear`, `Documents`, or `Other`. |
| `publicSummary` | `string` | Public | Gemini-sanitized description stripped of hidden identifiers (`hiddenTraits`). |
| `rawDescription` | `string` | **PRIVATE** (Reporter & Staff) | Original unredacted description submitted by user. |
| `tags` | `string[]` | Public | Normalized attributes (color, brand, material) used in matching. |
| `zoneId` | `string` | Public | Campus zone key from `zones.js`. |
| `zoneName` | `string` | Public | Human-readable campus location label. |
| `coords` | `{ lat: number, lng: number }` | Public (Zone-level) | Fixed zone coordinates used by Haversine distance math. |
| `eventTimestamp` | `number` | Public | Unix epoch ms when item was lost or found. |
| `hasImage` | `boolean` | Public | Whether an image was uploaded. |
| `imageObjectPath` | `string \| null` | **PRIVATE** (Server-only) | Cloud Storage object path; never sent raw to unverified claimants for `FOUND` items. |
| `state` | `string` | Public | `Reported`, `Triaged`, `Candidate_Matched`, `Claim_Verified`, `Handed_Over`, `Closed_Expired`. |
| `isSeed` | `boolean` | Internal | Marks demo seed records for clean idempotent reset. |
| `createdAt` | `number` | Public | Creation timestamp (epoch ms). |
| `updatedAt` | `number` | Public | Last update timestamp (epoch ms). |

### 2. `item_secrets/{itemId}` (**100% PRIVATE — Server & Staff Only**)
| Field | Type | Visibility | Description |
| :--- | :--- | :--- | :--- |
| `itemId` | `string` | **PRIVATE** | Foreign key matching `items/{itemId}`. |
| `hiddenTraits` | `string[]` | **PRIVATE** | 2–3 non-obvious details extracted by Gemini or finder note (NEVER returned to claimants). |
| `privateFinderNote` | `string \| null` | **PRIVATE** | Optional secret clue entered directly by the finder. |
| `extractionSource` | `string` | **PRIVATE** | `"gemini"`, `"finder_note"`, or `"combined"`. |
| `createdAt` | `number` | **PRIVATE** | Timestamp (epoch ms). |

### 3. `matches/{matchId}`
| Field | Type | Visibility | Description |
| :--- | :--- | :--- | :--- |
| `id` | `string` | Authorized Parties / Staff | Deterministic key `${lostItemId}__${foundItemId}`. |
| `lostItemId` | `string` | Authorized | Lost item reference. |
| `foundItemId` | `string` | Authorized | Found item reference. |
| `lostReporterUid` | `string` | Authorized | Loser UID (grants read access to match). |
| `foundReporterUid` | `string` | Authorized | Finder UID. |
| `scores` | `{ image: number\|null, description: number, time: number, location: number, total: number }` | Authorized | Sub-scores in `[0, 1]` and total score in `[0, 100]`. |
| `usedFallbackWeights` | `boolean` | Authorized | `true` when either item lacks an image. |
| `tier` | `"High" \| "Medium" \| "Low"` | Authorized | Confidence band (`>=75`, `50-74`, `<50`). |
| `rationale` | `string` | Authorized | Sanitized 1-sentence explanation (prompted to exclude `hiddenTraits`). |
| `status` | `"Pending" \| "Promoted" \| "Claimed" \| "Dismissed"` | Authorized | Match lifecycle status. |
| `evaluatedAt` | `number` | Authorized | Epoch ms. |

### 4. `claims/{claimId}`
| Field | Type | Visibility | Description |
| :--- | :--- | :--- | :--- |
| `id` | `string` | Claimant / Finder / Staff | Claim document ID. |
| `matchId` | `string` | Authorized | Linked match ID. |
| `foundItemId` | `string` | Authorized | Target Found item ID. |
| `lostItemId` | `string \| null` | Authorized | Optional linked Lost item ID. |
| `claimantUid` | `string` | Authorized | Claimant UID. |
| `state` | `string` | Authorized | `Pending_Questions`, `Verifying`, `Verified`, `Rejected_Locked`, `Handover_Scheduled`, `Completed`. |
| `questions` | `Array<{ id: string, prompt: string }>` | Claimant (when active) | 3 neutral non-leading questions generated from `hiddenTraits`. |
| `attemptsUsed` | `number` | Claimant / Staff | Integer `0` to `3`. |
| `maxAttempts` | `number` | Claimant / Staff | Fixed constant `3`. |
| `attemptHistory` | `Array<{ attemptNo: number, answers: string[], grades: string[], internalReason: string, passed: boolean, ts: number }>` | **PRIVATE** (Server & Staff Only) | Full answers & per-question Gemini verdicts; never returned to claimant so failed questions stay unrevealed. |
| `handoverPinHash` | `string \| null` | **PRIVATE** | SHA-256 hash of 6-digit recovery PIN + salt. |
| `handoverPinPlain` | `string \| null` | **PRIVATE** (Returned ONLY to verified `claimantUid` & `staff`) | 6-digit recovery PIN shown to claimant once `Verified` / `Handover_Scheduled`. |
| `pickupLocation` | `string \| null` | Verified Claimant / Finder / Staff | Campus pickup desk or spot. |
| `pickupWindow` | `string \| null` | Verified Claimant / Finder / Staff | Scheduled pickup window. |
| `verifiedAt` | `number \| null` | Authorized | Epoch ms when verified. |
| `completedAt` | `number \| null` | Authorized | Epoch ms when handover PIN confirmed. |
| `createdAt` | `number` | Authorized | Epoch ms. |

### 5. `notifications/{notificationId}`
| Field | Type | Visibility | Description |
| :--- | :--- | :--- | :--- |
| `id` | `string` | Recipient / Staff | Notification ID. |
| `recipientUid` | `string` | Recipient / Staff | Target user UID (or `"STAFF_DESK"`). |
| `eventType` | `string` | Recipient | `MATCH_HIGH`, `VERIFICATION_PASSED`, `VERIFICATION_FAILED`, `CLAIM_LOCKED`, `HANDOVER_READY`, `ITEM_RECOVERED`. |
| `title` | `string` | Recipient | Short headline for real in-app alert feed. |
| `message` | `string` | Recipient | Actionable body text (zero secret traits). |
| `simulatedExternal` | `{ channel: "email_sms_simulated", emailText: string, smsText: string }` | Recipient | **Simulated** external dispatch payload rendered in the UI Alert Outbox. |
| `relatedItemId` | `string \| null` | Recipient | Linked item ID. |
| `relatedClaimId` | `string \| null` | Recipient | Linked claim ID. |
| `read` | `boolean` | Recipient | Read toggle. |
| `createdAt` | `number` | Recipient | Epoch ms. |

### 6. `agent_logs/{logId}`
| Field | Type | Visibility | Description |
| :--- | :--- | :--- | :--- |
| `id` | `string` | Staff / Demo Ledger | Audit log entry ID. |
| `agentName` | `string` | Staff / Demo Ledger | `IntakeAgent`, `MatchingAgent`, `VerificationAgent`, `NotificationAgent`, or `HandoverAgent`. |
| `action` | `string` | Staff / Demo Ledger | E.g., `ITEM_TRIAGED`, `PREFILTER_SKIPPED`, `MATCH_SCORED`, `CLAIM_LOCKED`, `PIN_CONFIRMED`. |
| `itemId` | `string \| null` | Staff / Demo Ledger | Associated item ID. |
| `claimId` | `string \| null` | Staff / Demo Ledger | Associated claim ID. |
| `usedGemini` | `boolean` | Staff / Demo Ledger | Explicitly proves AI efficiency (shows 0 AI calls on filtered/notification/handover steps). |
| `summary` | `string` | Staff / Demo Ledger | Non-secret execution summary (e.g., `"Filtered 4 impossible pairs; called Gemini on 1 survivor"`). |
| `createdAt` | `number` | Staff / Demo Ledger | Epoch ms. |

---

## 5. AGENT DESIGN & STATE MACHINE

### Agent Modules & Orchestration

1. **`orchestrator.js` (Workflow Coordinator):**
   - `handleNewReport(payload, file, user)`: Executes `intakeAgent` → `matchingAgent` → `notificationAgent` in sequence, wrapping state changes in explicit transition checks via `stateMachine.js`.
   - `handleStartClaim(matchOrItemId, claimantUid)`: Opens claim, invokes `verificationAgent.prepareQuestions`, logs to `agent_logs`.
   - `handleSubmitVerification(claimId, answers, claimantUid)`: Invokes `verificationAgent.evaluateAnswers`, triggers `notificationAgent` on pass/fail/lock, and on pass transitions both items to `Claim_Verified`.
   - `handleHandoverSchedule(...)` & `handleHandoverConfirm(...)`: Invokes `handoverAgent`, triggers `notificationAgent`, and marks paired items `Handed_Over`.

2. **`intakeAgent.js`:**
   - Calls `itemValidator` + `storageService.uploadImage` (if photo exists) + `geminiService.extractItemProfile`.
   - Separates output: writes public summary/tags to `items` and `hiddenTraits`/`privateFinderNote` to `item_secrets`. Moves item `Reported` → `Triaged`.

3. **`matchingAgent.js`:**
   - Queries active opposite-polarity items in `Triaged` or `Candidate_Matched`.
   - Runs pure `prefilter.passesPrefilter(lost, found)` across all pairs **first** (logs skipped count with `usedGemini: false`).
   - Only for surviving pairs, calls `geminiService.compareItems` (`S_img`, `S_desc`, `rationale`) and feeds results into pure `scoring.computeMatchScore`.
   - Saves `High` (`>=75`) and `Medium` (`50-74`) matches; auto-promotes `High` pairs to `Candidate_Matched`.

4. **`verificationAgent.js`:**
   - Checks `stateMachine.canAttemptVerification(claim)` (`attemptsUsed < 3` and not `Rejected_Locked`).
   - **Frozen Question Set Across Attempts:** On claim start (`Pending_Questions` → `Verifying`), fetches `item_secrets` server-side and calls `geminiService.generateQuestions(hiddenTraits)` **once**, saving the 3 neutral questions on `claims/{claimId}.questions`. On attempts 2 and 3, the **exact same 3 questions** are reused (never regenerated) so a false claimant cannot probe different angles or extract hints across retries.
   - **Single Unified Pass Rule:** On submit, calls `geminiService.gradeAnswers(hiddenTraits, questions, answers)` (`MATCH = 1.0`, `PARTIAL = 0.5`, `MISMATCH = 0.0`) and evaluates `stateMachine.evaluateVerificationPass(grades)` using ONE rule everywhere: **at least 2 of 3 answers are `MATCH` AND `totalScore >= 2.0` (out of `3.0`)**. (No fractional `0.70` rule exists anywhere in the system.)
   - **Zero-Leakage Failure Response:** Updates `claims` atomically in a Firestore transaction (`Verified`, `Verifying` with decremented `attemptsRemaining`, or `Rejected_Locked`). Failed attempts NEVER return expected answers, `hiddenTraits`, per-question verdicts, or `attemptHistory`.

5. **`notificationAgent.js` (Pure Logic — Zero AI Calls):**
   - Maps state transitions to concise in-app `notifications` documents + simulated email/SMS preview strings.

6. **`handoverAgent.js` (Pure Logic — Zero AI Calls):**
   - Uses `crypto.randomInt(100000, 999999)` for the 6-digit recovery PIN, stores salted SHA-256 hash (`handoverPinHash`) + restricted `handoverPinPlain` for the verified claimant, transitions `Verified` → `Handover_Scheduled`, and confirms PIN match via `crypto.timingSafeEqual` to transition `Handover_Scheduled` → `Completed` and paired items → `Handed_Over`.

### Entity State Machine Diagram

```mermaid
stateDiagram-v2
    [*] --> Item_Reported: "User submits Lost or Found"
    Item_Reported --> Item_Triaged: "IntakeAgent extracts profile and secrets"
    Item_Triaged --> Item_Candidate_Matched: "MatchingAgent finds High >= 75 or promoted Medium"
    Item_Triaged --> Item_Closed_Expired: "Owner or Staff closes report"
    Item_Candidate_Matched --> Item_Closed_Expired: "Owner or Staff closes report"

    Item_Candidate_Matched --> Claim_Pending_Questions: "Claimant starts claim"
    Claim_Pending_Questions --> Claim_Verifying: "VerificationAgent freezes 3 neutral questions"
    Claim_Verifying --> Claim_Verifying: "Failed attempt and attemptsUsed < 3 (same 3 questions, 0 hints)"
    Claim_Verifying --> Claim_Rejected_Locked: "3rd failed attempt (attemptsUsed == 3)"
    Claim_Rejected_Locked --> Item_Triaged: "Found item returns to pool if no other match"

    Claim_Verifying --> Claim_Verified: "At least 2 of 3 MATCH and total score >= 2.0"
    Claim_Verified --> Item_Claim_Verified: "Paired Lost and Found items locked"
    Claim_Verified --> Claim_Handover_Scheduled: "HandoverAgent sets spot and 6-digit PIN"
    Claim_Handover_Scheduled --> Claim_Completed: "6-digit PIN confirmed at pickup"
    Claim_Completed --> Item_Handed_Over: "Paired Lost and Found items recovered"
```

---

## 6. MATCHING AND SCORING MODULE

All deterministic matching logic lives in `src/domain/geo.js`, `src/domain/prefilter.js`, and `src/domain/scoring.js` with **zero I/O or Gemini dependencies** so every rule is fast and unit-testable.

### Stage 1: Deterministic Pre-Filter (`prefilter.js`)
A pair `(lost, found)` must satisfy **all 6 conditions** before Gemini is ever called:
1. `lost.polarity === "LOST" && found.polarity === "FOUND"`
2. Both `lost.state` and `found.state` are in `["Triaged", "Candidate_Matched"]`.
3. `lost.category === found.category || lost.category === "Other" || found.category === "Other"`.
4. Temporal causality with a 2-hour grace buffer and 30-day max age:
   `found.eventTimestamp - lost.eventTimestamp >= -7200000` (2 hours in ms) **AND** `<= 2592000000` (30 days in ms).
5. Spatial perimeter: `haversineMeters(lost.coords, found.coords) <= 15000` (15 km).
6. Not already evaluated at current item versions, and `lost.reporterUid` does not hold a `Rejected_Locked` claim on `found.id`.

### Stage 2: Scoring Formula (`scoring.js`)
Let $\Delta t_{\text{hours}} = \max\left(0,\; \frac{\text{found.eventTimestamp} - \text{lost.eventTimestamp}}{3600000}\right)$ and $d_{\text{meters}} = \text{haversineMeters}(\text{lost.coords}, \text{found.coords})$:

- **Time Score:**
  $$S_{\text{time}} = \max\left(0,\; 1 - \frac{\Delta t_{\text{hours}}}{168}\right)$$
- **Location Score:**
  $$S_{\text{loc}} = \max\left(0,\; 1 - \frac{d_{\text{meters}}}{2000}\right)$$
- **Standard 4-Signal Score (Both items have photos):**
  $$\text{MatchScore} = \text{round}\!\left(100 \times \left(0.35\,S_{\text{img}} + 0.30\,S_{\text{desc}} + 0.15\,S_{\text{time}} + 0.20\,S_{\text{loc}}\right)\right)$$
- **No-Photo Fallback Score (Either item lacks a photo):**
  $$\text{MatchScore}_{\text{no-img}} = \text{round}\!\left(100 \times \left(0.50\,S_{\text{desc}} + 0.20\,S_{\text{time}} + 0.30\,S_{\text{loc}}\right)\right)$$

### Thresholds
- **`>= 75`:** `"High"` (auto-promotes to `Candidate_Matched`, notifies user).
- **`50 – 74`:** `"Medium"` (saved for user/staff review; can be manually promoted).
- **`< 50`:** `"Low"` (excluded from notifications and active match cards).

### Pure Unit-Testable Functions
- `haversineMeters(coordsA, coordsB)`
- `passesPrefilter(lostItem, foundItem, lockedFoundIdsForReporter)`
- `computeTimeScore(lostTs, foundTs)`
- `computeLocationScore(coordsA, coordsB)`
- `computeMatchScore({ imageScore, descriptionScore, timeScore, locationScore, hasBothImages })`
- `classifyTier(totalScore)`
- `evaluateVerificationPass(grades)` *(Enforces the single rule: `matchCount >= 2 && totalScore >= 2.0`, where `MATCH=1.0`, `PARTIAL=0.5`, `MISMATCH=0.0`)*
- `canTransitionItem(fromState, toState)` / `canTransitionClaim(fromState, toState)`
- `toPublicItemDTO(item, viewerUid, viewerRole, isVerifiedClaimant)`

---

## 7. API DESIGN

All endpoints except `GET /api/health` and `POST /api/auth/login` require a valid HMAC-SHA256 signed `HttpOnly` session cookie (`traceback_session`). Role (`user` or `staff`) is read strictly from the verified server-signed token, never from request headers or bodies.

| Method | Path | Role | Request Body / Query | Success Response | Validation & Error Codes |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `GET` | `/api/health` | Public | None | `200` `{ ok, service, geminiReady }` | `503` if Firestore unreachable |
| `POST` | `/api/auth/login` | Public | `{ accountId, passcode }` | `200` `{ uid, displayName, role }` + `Set-Cookie` (`HttpOnly; SameSite=Lax`) | Looks up `accountId` in server-side `accounts.js` registry; `401` invalid credentials, `429` rate limit |
| `POST` | `/api/auth/logout` | Authenticated | None | `200` `{ ok: true }` (clears cookie) | None |
| `GET` | `/api/auth/me` | Authenticated | None | `200` `{ uid, displayName, role }` | `401` invalid/missing/expired session |
| `POST` | `/api/items` | User / Staff | `multipart/form-data`: `polarity`, `title`, `category`, `description`, `zoneId`, `eventTimestamp`, optional `privateFinderNote`, optional `image` file | `201` `{ item, matches, agentLog }` | Zod checks + 5 MB image check; `400` invalid input, `413` file too large, `429` rate limit |
| `GET` | `/api/items` | Authenticated | Query: `polarity`, `category`, `state`, `mineOnly` | `200` `{ items: PublicItemDTO[] }` | Strips `item_secrets`, `rawDescription` (for Found), and raw photo URLs; `400` bad query |
| `GET` | `/api/items/:id` | Authenticated | Param: `id` | `200` `{ item: PublicItemDTO }` | `404` not found; DTO masks private fields unless owner/staff/verified |
| `GET` | `/api/items/:id/image` | Authenticated | Param: `id` | `200` image binary stream | Allowed ONLY for item reporter, staff, or verified claimant of that item; `403` forbidden for unverified `FOUND` items, `404` no image |
| `PATCH` | `/api/items/:id/close` | Owner / Staff | Param: `id` | `200` `{ item }` | State guard via `canTransitionItem`; `403` not owner/staff, `409` invalid transition |
| `GET` | `/api/matches` | Authenticated | Query: `itemId`, `minTier` (`High`\|`Medium`) | `200` `{ matches }` | Returns matches where user owns Lost/Found item (or all for Staff); `403` unauthorized |
| `POST` | `/api/matches/:id/select` | Lost Owner / Staff | Param: `id` | `200` `{ match }` | Promotes a `Medium` match to `Candidate_Matched` for verification; `404`, `409` |
| `POST` | `/api/claims` | Claimant | `{ foundItemId, lostItemId? }` | `201` `{ claim: { id, state, questions, attemptsRemaining } }` | Blocks if user has `Rejected_Locked` claim on item or item is already `Claim_Verified`; `403`, `409`, `423` Locked |
| `POST` | `/api/claims/:id/verify` | Claimant | `{ answers: [string, string, string] }` | `200` `{ claimId, state, passed, attemptsRemaining, message, handoverPin? }` | Exactly 3 non-empty answers (`1–300` chars); NEVER returns expected answers, `hiddenTraits`, or per-question grades; keeps questions frozen across retries; `403`, `423` Locked, `429` rate limit |
| `POST` | `/api/claims/:id/handover/schedule` | Finder / Staff | `{ pickupLocation, pickupWindow }` | `200` `{ claimId, state, pickupLocation, pickupWindow, handoverPin }` | Requires claim `Verified`; `403` not finder/staff, `409` invalid state |
| `POST` | `/api/claims/:id/handover/confirm` | Finder / Staff | `{ pin: "6-digit string" }` | `200` `{ claimId, state: "Completed", recoveredItemIds }` | Validates 6-digit PIN via `timingSafeEqual`; `400` wrong PIN, `403`, `409` |
| `GET` | `/api/notifications` | Authenticated | None | `200` `{ notifications }` | Filtered to `req.user.uid` (plus `STAFF_DESK` if staff) |
| `PATCH` | `/api/notifications/:id/read` | Recipient | Param: `id` | `200` `{ id, read: true }` | `403` not recipient, `404` |
| `GET` | `/api/staff/triage` | Staff | None | `200` `{ matches, lockedClaims, pendingHandovers }` | `403` if `req.user.role !== "staff"` |
| `GET` | `/api/staff/logs` | Staff / Demo | Query: `limit` (`<= 50`) | `200` `{ logs }` | Sanitized `agent_logs` timeline for the Audit Ledger |
| `POST` | `/api/staff/seed` | Staff | None | `200` `{ seededCount }` | Enabled only when `ENABLE_DEMO_SEED=true` and `req.user.role === "staff"`; uploads tiny `seed-assets` to GCS; `403` otherwise |

---

## 8. AI DESIGN (Gemini API Integration)

All calls use model **`gemini-2.5-flash`**, a **`10,000 ms` timeout**, **`1` automatic retry** on transient network/5xx/schema errors, **`temperature: 0.2`** for deterministic JSON, and **Zod validation** via `aiSchemas.js`.

| Use Case | Prompt Purpose & Guardrails | Expected Structured JSON Output | Safe Fallback if Gemini Fails |
| :--- | :--- | :--- | :--- |
| **1. Intake Understanding** (`intakeAgent`) | Inspect uploaded image (if any) + user description + private finder note. Produce a sanitized public summary WITHOUT secret details, normalize category/tags, and (for `FOUND` items) extract 2–3 objective `hiddenTraits`. Untrusted text wrapped in `<user_input>` tags. | `{ category: string, tags: string[], publicSummary: string, hiddenTraits: string[] }` | Use user-selected `category`, keyword tokens from `title` as `tags`, generic category template as `publicSummary` (never raw `FOUND` description if sensitive), and `privateFinderNote` as `hiddenTraits` (or flag for staff trait entry). |
| **2. Multimodal Match Comparison** (`matchingAgent`) | Compare `LOST` and `FOUND` images (when both exist) and sanitized descriptions/tags. Prompt explicitly forbids mentioning `hiddenTraits` in `rationale`. | `{ imageScore: number (0..1), descriptionScore: number (0..1), rationale: string }` | Compute deterministic Jaccard token overlap on `tags` + title words for `descriptionScore`, set `imageScore = null` (activating no-image fallback weights), cap tier at `Medium` with `"Fallback text-tag match; staff review recommended."` |
| **3. Verification Question Gen** (`verificationAgent`) | Given server-private `hiddenTraits`, generate 3 short, neutral, non-leading questions **once** per claim that test ownership without hinting at expected answers. | `{ questions: Array<{ id: string, prompt: string }> }` (length 3) | Generate 3 safe template questions mapped to category/traits (e.g., `"Describe any unique markings, stickers, or wear inside/under the item."`, `"What specific contents or attachments were with the item?"`, `"Describe any subtle damage or personalization."`). |
| **4. Verification Answer Grading** (`verificationAgent`) | Grade each claimant answer against `hiddenTraits` + question prompt strictly as `MATCH`, `PARTIAL`, or `MISMATCH`, plus internal reason for staff logs only. | `{ evaluations: Array<{ questionId: string, verdict: "MATCH"\|"PARTIAL"\|"MISMATCH", internalReason: string }> }` (length 3) | Do NOT auto-pass on AI failure. Run conservative normalized keyword overlap against `hiddenTraits` tokens (`>=60%` token hit -> `PARTIAL`, exact multi-word match -> `MATCH`) and if inconclusive, return `503` retryable status without consuming an attempt! |

---

## 9. SECURITY

1. **Secrets Management:** `GEMINI_API_KEY`, `SESSION_SECRET`, and `PIN_HASH_SALT` are stored in **Google Secret Manager** and mounted into Cloud Run as runtime environment variables (`--set-secrets`). No keys, service-account JSONs, or `.env` files are committed to GitHub.
2. **Signed Role-Session & Server-Side Role Checks:**
   - `POST /api/auth/login` verifies credentials against `src/config/accounts.js` (with `crypto.timingSafeEqual`) and issues an `HttpOnly; SameSite=Lax; Secure` (in prod) cookie signed with `HMAC-SHA256` (`{ uid, displayName, role, exp }`).
   - `auth.js` verifies the signature and expiration on every protected request; clients can never tamper with `uid` or escalate to `role: "staff"`.
   - Every item close, match select, verification submit, handover schedule/confirm, and staff triage route checks `req.user.uid` ownership or `req.user.role === "staff"` on the server.
3. **Blind-Vault & Repeated-Attempt Privacy Controls:**
   - Secret traits reside exclusively in `item_secrets` and are never queried in public feed handlers.
   - `GET /api/items/:id/image` proxies images from a **private** Cloud Storage bucket (`uniformBucketLevelAccess: true`, zero public read ACLs) and returns `403` if a user requests a `FOUND` item's photo before achieving `Verified` status.
   - **Frozen Questions & Zero-Leakage Retries:** The 3 neutral questions are generated once and frozen on `claims/{claimId}.questions` across all 3 attempts. Failed attempts return ONLY `{ state, passed: false, attemptsRemaining, message }`—never expected answers, `hiddenTraits`, `attemptHistory`, or per-question `MATCH`/`PARTIAL`/`MISMATCH` verdicts.
4. **Input, Upload & Prompt-Injection Defense:**
   - All request bodies/params are validated with strict Zod schemas (`max` string lengths, enum allowlists).
   - `multer` limits uploads to `5 MB` in memory; `upload.js` inspects actual file header magic bytes (`FFD8FF` JPEG, `89504E47` PNG, `52494646` WebP) before accepting.
   - All user-supplied text sent to Gemini is enclosed in explicit delimiter tags with system instructions to ignore embedded commands, and Gemini JSON outputs are validated with Zod before use.
5. **HTTP Hardening & Rate Limiting:** `helmet()` sets restrictive CSP and security headers; `express-rate-limit` caps global requests (`100/min/IP`), login attempts (`20/15min/IP`), AI-triggering routes (`15/min/user`), and verification attempts (`10/15min/user`) alongside the hard per-claim 3-attempt database lock.

---

## 10. TESTING STRATEGY

- **Unit Tests (Zero Network / Zero Mocks Needed):** Executed via `node --test tests/*.test.js` in `< 1 second`:
  1. `geo.test.js`: Verifies Haversine accuracy across known campus zone pairs and identical-point `0 m` boundary.
  2. `prefilter.test.js`: Tests all 6 pre-filter rules—same-polarity rejection, closed-item rejection, category mismatch, `Other` wildcard, `-2h` temporal grace pass, `-3h` temporal fail, `>30d` fail, `>15 km` fail, and `Rejected_Locked` exclusion.
  3. `scoring.test.js`: Tests exact 4-signal weighted output, `168h` time decay cap, `2000m` distance cap, missing-photo fallback re-normalization (`0.50 / 0.20 / 0.30`), and `75`/`50` threshold boundaries.
  4. `privacy.test.js`: Verifies `toPublicItemDTO` and match/claim/verify serializers strip `rawDescription`, `imageObjectPath`, `hiddenTraits`, `attemptHistory`, expected answers, and `handoverPinPlain` for unauthorized viewers.
  5. `session.test.js`: Verifies HMAC-SHA256 role-session signing, tampered-cookie rejection, expired-token rejection, and server-side role enforcement.
  6. `stateMachine.test.js`: Verifies valid vs. illegal transitions, the single verification pass rule (`matchCount >= 2 && totalScore >= 2.0`, confirming `1 MATCH + 2 PARTIAL = 2.0` fails and `2 MATCH + 1 MISMATCH = 2.0` passes), and hard lockout on the 3rd failure.
- **API Smoke Test:** Before final submission, run a local/staging smoke check across `GET /api/health`, `POST /api/auth/login`, `POST /api/items` (L-01 matching F-01), `POST /api/claims`, 1 wrong + 1 right `/verify`, and `/handover/confirm`.

---

## 11. ACCESSIBILITY & FRONTEND DESIGN

- **Semantic Structure:** Uses `<header>`, `<nav role="tablist">`, `<main>`, `<section>`, and `<dialog>` / modal landmarks with proper `<h1>`–`<h3>` hierarchy and associated `<label for="...">` elements on every form control.
- **Keyboard & Focus Support:** Full `Tab` / `Enter` / `Escape` navigation across feed cards, intake forms, the 3-question verification panel, and the handover PIN modal with visible `:focus-visible` outlines.
- **Non-Color Indicators & Live Feedback:** Confidence tiers (`High 88%`, `Medium 58%`) and item states pair high-contrast colors (`>= 4.5:1`) with explicit text labels and icons. Verification errors, match arrivals, and handover confirmations announce updates inside an `aria-live="polite"` status region.

---

## 12. DEPLOYMENT, SEED ASSETS & `< 10 MB` REPO PLAN

- **Container:** Single `Dockerfile` based on `node:20-slim`, running `npm ci --omit=dev`, copying `src/`, `public/`, and `seed-assets/`, exposing port `8080`, running as non-root `node` user.
- **Seed Images & `< 10 MB` GitHub Budget:**
  - Any demo seed images in `seed-assets/` are strictly tiny compressed thumbnails (`< 100 KB` each, targeting `30–60 KB` WebP/JPEG; 6 seed photos total `< 400 KB`). Raw multi-MB phone photos are **never** committed.
  - During `POST /api/staff/seed`, `seedService.js` uploads those tiny assets from `seed-assets/` into the private **Cloud Storage** bucket and stores only `imageObjectPath` in Firestore—keeping Firestore documents small and the entire GitHub repo (`src/`, `public/`, `docs/`, `tests/`, `seed-assets/`) under **`2 MB`** (well below the `10 MB` cap).
  - `.gitignore` and `.dockerignore` exclude `node_modules/`, `.env`, `.git`, and temporary binaries.
- **Cloud Run Settings:**
  - Region: single region matching Firestore & Cloud Storage (e.g., `asia-south1` or `us-central1`).
  - Resources: `1 vCPU`, `512 MiB` memory, concurrency `40`, `--min-instances 0`, `--max-instances 3`.
  - Secrets & IAM: Dedicated runtime service account granted `roles/datastore.user`, `roles/storage.objectAdmin` (bucket-scoped), and `roles/secretmanager.secretAccessor` for `GEMINI_API_KEY`, `SESSION_SECRET`, and `PIN_HASH_SALT`.
  - Healthcheck: Cloud Run HTTP startup/liveness probe pointed at `GET /api/health`.

---

## 13. BUILD-ORDER MILESTONES (4.5-Hour Execution Plan)

| Milestone | Window | Scope & Exit Criteria |
| :--- | :--- | :--- |
| **M1: Early Cloud Run Health-Check Deploy** | **0:00 – 0:35 (35m)** | Create `package.json`, `env.js`, `gcp.js`, `healthRoutes.js` (`GET /api/health`), `app.js`, `server.js`, `Dockerfile`, `.dockerignore`. **Deploy minimal health-check app to Cloud Run NOW**, bind Secret Manager secrets + IAM, and confirm public `https://*.run.app/api/health` returns `200 OK` before writing feature logic. |
| **M2: Pure Domain Core + Unit Tests** | **0:35 – 1:15 (40m)** | Build `geo.js`, `prefilter.js`, `scoring.js`, `privacy.js`, `stateMachine.js` (`>= 2 MATCH && total >= 2.0`), plus `tests/*.test.js`. Confirm `node --test` passes 100%. |
| **M3: Signed Role-Session Auth + Intake & Storage** | **1:15 – 2:05 (50m)** | Build `accounts.js`, `sessionService.js`, `auth.js`, `authRoutes.js`, `upload.js`, `storageService.js`, `firestoreService.js`, `geminiService.js`, `intakeAgent.js`, `itemRoutes.js`. |
| **M4: Matching, Verification, Notification & Handover** | **2:05 – 3:15 (70m)** | Build `matchingAgent.js`, `verificationAgent.js` (frozen questions + zero-leakage retries + 3-attempt lock), `notificationAgent.js`, `handoverAgent.js`, `orchestrator.js`, remaining routes, and `seedService.js` (`seed-assets` `< 100 KB` each). |
| **M5: Accessible Frontend SPA + Seed Demo** | **3:15 – 4:05 (50m)** | Build `public/index.html`, `styles.css`, `api.js`, `auth.js`, `views.js`, `main.js` covering Feed, Report, Verify Q&A, Alerts/Simulated Outbox, Handover PIN, and Staff Triage. |
| **M6: Final Tests, Cloud Run Redeploy & 3-Min Smoke** | **4:05 – 4:35 (30m)** | Run full `node --test`, check repo size (`< 2 MB`), deploy final container to Cloud Run, seed 11 items, and run end-to-end 3-minute demo smoke check on live URL. |
