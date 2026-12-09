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
