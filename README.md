# TraceBack — The Lost & Found Detective

## Phase 5.4 Status

Phase 5.4 adds matching, ownership verification, PIN-based handover, staff
triage, and an idempotent demo seed. Demo seeding is controlled by
`ENABLE_DEMO_SEED`; set it to `false` outside a demo environment.

Claim verification and PIN confirmation are rate limited. PINs are derived
from `PIN_SECRET` when shown to the verified claimant and are never stored.

AI-powered Lost & Found platform that matches lost and found reports across photos, descriptions, timestamps, and campus zones, verifies ownership using hidden-detail questions, and completes PIN-confirmed recovery.

## Local Setup

```bash
npm install
cp .env.example .env
npm test
npm start
```

For an offline, disposable local demo, set `DATA_STORE=memory` in the
process environment before `npm start`.
The in-memory item, claim, notification, and image data is lost when the
process stops. Firestore remains the default, and startup rejects the memory
store when `NODE_ENV=production`.

## Environment Variables

| Variable | Purpose |
| --- | --- |
| `PORT` | HTTP port; defaults to `8080`. |
| `NODE_ENV` | `development`, `test`, or `production`; production requires explicit secrets. |
| `DATA_STORE` | `firestore` by default; `memory` is an optional, disposable local demo only. |
| `GOOGLE_CLOUD_PROJECT` | Google Cloud project used by Firestore and Cloud Storage clients. |
| `GCS_BUCKET` | Private Cloud Storage bucket for uploaded item photos. |
| `GEMINI_API_KEY` | Gemini API credential; leave empty to use the safe non-AI fallbacks locally. |
| `GEMINI_MODEL` | Gemini model name; defaults to `gemini-2.5-flash`. |
| `SESSION_SECRET` | Signs authenticated session cookies; required in production. |
| `PIN_SECRET` | Derives claimant handover PINs; required in production. |
| `ENABLE_DEMO_LOGIN` | Enables the demo persona login endpoint. |
| `ENABLE_DEMO_SEED` | Enables repeatable demo data seeding; disable outside controlled demos. |

Use Application Default Credentials locally for Google Cloud access. On Cloud
Run, use the runtime service account and inject `GEMINI_API_KEY`,
`SESSION_SECRET`, and `PIN_SECRET` from Secret Manager as shown in the deploy
steps below. Never put credentials in source control.

## Google Services Used

| Service | Purpose | Implementation |
| --- | --- | --- |
| Gemini | Extracts item profiles, compares public lost/found details, and drafts/verifies ownership questions. | `src/server.js:13-14`, `src/services/geminiService.js:21,66,82,151,174` |
| Cloud Firestore | Persists items, matches, claims, notifications, and agent logs; supports bounded feed pages and totals. | `src/config/gcp.js:11-21`, `src/services/firestoreService.js:7,29` |
| Cloud Storage | Stores private item images; the app serves them through an authenticated image route. | `src/config/gcp.js:24-42`, `src/services/storageService.js:3-20` |
| Secret Manager | Provides the Gemini and application secrets to Cloud Run as environment variables; the app validates them at startup. | Cloud Run deployment steps 4-6 below; `src/config/env.js:10-28` |
| Cloud Logging | Cloud Run collects structured JSON records written to standard output/error, including severity and timestamp. | `src/services/logger.js:1-31` |

Firestore and Cloud Storage use the Cloud Run service account through
Application Default Credentials. The bucket must remain private; item photos
are uploaded and streamed by the server, not exposed through public URLs.

## Problem Statement Alignment

| TraceBack feature | Problem it addresses |
| --- | --- |
| Structured lost/found reports with campus zones and times | Reports are scattered and hard to compare consistently. |
| Cheap prefiltering, scoring, and Gemini comparison | Manual searching is slow; ranking narrows staff and owner review to plausible pairs. |
| Hidden finder clues, private image access, and allowlisted responses | Public reports can expose identifying details or invite false claims. |
| Frozen ownership questions with a three-attempt limit | A claimant must demonstrate knowledge without seeing the private answers. |
| Claimant-only PIN and staff/finder handover confirmation | Verified ownership still needs a controlled, traceable physical return. |
| User alerts, staff triage, and the agent ledger | Owners and staff need timely coordination and an audit trail. |
| Simulated email/SMS outbox | The demo can show notification intent without sending real messages. |

## Agents

The five task agents are `IntakeAgent` (validates and stores a report),
`MatchingAgent` (filters, scores, and saves likely pairs),
`VerificationAgent` (freezes questions and evaluates ownership attempts),
`HandoverAgent` (schedules pickup and confirms the PIN), and
`NotificationAgent` (writes safe in-app alerts and simulated external messages).
`orchestrator.js` coordinates the report, matching, verification, and handover
flows; it is a coordinator rather than a sixth task agent.

## Cloud Run Logging

The server writes one-line JSON records with Cloud Logging's `severity` field
and a timestamp. Error logs include only safe error codes and HTTP status—not
exception messages, request bodies, credentials, or PINs. Cloud Run automatically
collects these standard output/error records.

Check health locally:

```bash
curl http://localhost:8080/api/health
```

## Cloud Run Deployment

Replace `<PROJECT_ID>`, `<REGION>`, and `<BUCKET_NAME>` with your values:

1. **Authenticate and select project:**
   ```bash
   gcloud auth login
   gcloud config set project <PROJECT_ID>
   ```

2. **Enable required Google Cloud APIs:**
   ```bash
   gcloud services enable run.googleapis.com cloudbuild.googleapis.com artifactregistry.googleapis.com firestore.googleapis.com secretmanager.googleapis.com storage.googleapis.com
   ```

3. **Create Firestore (Native mode) and private Cloud Storage bucket:**
   ```bash
   gcloud firestore databases create --location=<REGION> --type=firestore-native
   gcloud storage buckets create gs://<BUCKET_NAME> --location=<REGION> --uniform-bucket-level-access --public-access-prevention
   ```

4. **Create runtime secrets in Secret Manager:**
   ```bash
   openssl rand -hex 32 | gcloud secrets create SESSION_SECRET --data-file=-
   openssl rand -hex 32 | gcloud secrets create PIN_SECRET --data-file=-
   printf '%s' '<YOUR_GEMINI_API_KEY>' | gcloud secrets create GEMINI_API_KEY --data-file=-
   ```

5. **Grant IAM roles to the Cloud Run runtime service account:**
   ```bash
   PROJECT_NUMBER=$(gcloud projects describe <PROJECT_ID> --format='value(projectNumber)')
   SA="${PROJECT_NUMBER}-compute@developer.gserviceaccount.com"

   gcloud projects add-iam-policy-binding <PROJECT_ID> \
     --member="serviceAccount:${SA}" \
     --role="roles/datastore.user"

   gcloud storage buckets add-iam-policy-binding gs://<BUCKET_NAME> \
     --member="serviceAccount:${SA}" \
     --role="roles/storage.objectAdmin"

   for SECRET in SESSION_SECRET PIN_SECRET GEMINI_API_KEY; do
     gcloud secrets add-iam-policy-binding "${SECRET}" \
       --member="serviceAccount:${SA}" \
       --role="roles/secretmanager.secretAccessor"
   done
   ```

6. **Deploy to Cloud Run:**
   ```bash
   gcloud run deploy traceback \
     --source . \
     --region <REGION> \
     --allow-unauthenticated \
     --set-secrets="GEMINI_API_KEY=GEMINI_API_KEY:latest,SESSION_SECRET=SESSION_SECRET:latest,PIN_SECRET=PIN_SECRET:latest" \
     --set-env-vars="NODE_ENV=production,GOOGLE_CLOUD_PROJECT=<PROJECT_ID>,GCS_BUCKET=<BUCKET_NAME>,ENABLE_DEMO_LOGIN=true,ENABLE_DEMO_SEED=false"
   ```

7. **Verify live deployment:**
   ```bash
   curl <CLOUD_RUN_URL>/api/health
   ```
