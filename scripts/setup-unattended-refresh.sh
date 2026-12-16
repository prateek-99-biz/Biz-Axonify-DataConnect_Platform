#!/usr/bin/env bash
# One-time Google Cloud setup for the dashboard's unattended daily refresh (docs/DATA_REFRESH.md, Option B).
#
# Who runs it: an Owner (or IAM Admin) of project cosmic-kite-473215-j8 ("AxonifyDataConnect-EMEA").
# Where: Google Cloud Shell (console.cloud.google.com, the >_ button), signed in as that person. Paste the whole file.
#
# What it creates, and nothing else:
#   - service account biz-dash-sync: may run BigQuery queries in this project and read its data (read only)
#   - workload identity pool "vercel" with provider "biz-dashboard": trusts tokens from Vercel, and only those issued to
#     the production deployment of project biz-axonify-data-connect-platform
#   - permission for that one Vercel deployment to act as the service account
# No key file is created. Nobody can sign in as the service account; only that Vercel deployment can use it.
set -euo pipefail

PROJECT_ID="cosmic-kite-473215-j8"
PROJECT_NUMBER="646248542457"
SA_NAME="biz-dash-sync"
SA_EMAIL="${SA_NAME}@${PROJECT_ID}.iam.gserviceaccount.com"
POOL_ID="vercel"
PROVIDER_ID="biz-dashboard"
VERCEL_TEAM="prateeks-projects-ec2aca9b"
VERCEL_SUBJECT="owner:${VERCEL_TEAM}:project:biz-axonify-data-connect-platform:environment:production"

gcloud config set project "$PROJECT_ID"

echo "1/5 Enabling the APIs the sign-in uses"
gcloud services enable iam.googleapis.com iamcredentials.googleapis.com sts.googleapis.com bigquery.googleapis.com

echo "2/5 Creating the read-only service account"
gcloud iam service-accounts describe "$SA_EMAIL" >/dev/null 2>&1 \
  || gcloud iam service-accounts create "$SA_NAME" --display-name="Biz Customer Intelligence daily refresh (read only)"

echo "3/5 Letting it run queries and read the data in this project"
gcloud projects add-iam-policy-binding "$PROJECT_ID" --member="serviceAccount:${SA_EMAIL}" --role="roles/bigquery.jobUser" --condition=None >/dev/null
gcloud projects add-iam-policy-binding "$PROJECT_ID" --member="serviceAccount:${SA_EMAIL}" --role="roles/bigquery.dataViewer" --condition=None >/dev/null

echo "4/5 Trusting the Vercel production deployment"
gcloud iam workload-identity-pools describe "$POOL_ID" --location=global >/dev/null 2>&1 \
  || gcloud iam workload-identity-pools create "$POOL_ID" --location=global --display-name="Vercel"
gcloud iam workload-identity-pools providers describe "$PROVIDER_ID" --location=global --workload-identity-pool="$POOL_ID" >/dev/null 2>&1 \
  || gcloud iam workload-identity-pools providers create-oidc "$PROVIDER_ID" --location=global --workload-identity-pool="$POOL_ID" \
       --display-name="Biz dashboard (production)" \
       --issuer-uri="https://oidc.vercel.com/${VERCEL_TEAM}" \
       --allowed-audiences="https://vercel.com/${VERCEL_TEAM}" \
       --attribute-mapping="google.subject=assertion.sub" \
       --attribute-condition="assertion.sub == '${VERCEL_SUBJECT}'"

echo "5/5 Letting only that deployment act as the service account"
gcloud iam service-accounts add-iam-policy-binding "$SA_EMAIL" --role="roles/iam.workloadIdentityUser" \
  --member="principal://iam.googleapis.com/projects/${PROJECT_NUMBER}/locations/global/workloadIdentityPools/${POOL_ID}/subject/${VERCEL_SUBJECT}" >/dev/null

cat <<EOF

Done. Send these four values back (none of them is a secret):
  GCP_PROJECT_NUMBER                      ${PROJECT_NUMBER}
  GCP_WORKLOAD_IDENTITY_POOL_ID           ${POOL_ID}
  GCP_WORKLOAD_IDENTITY_POOL_PROVIDER_ID  ${PROVIDER_ID}
  GCP_SERVICE_ACCOUNT_EMAIL               ${SA_EMAIL}

If step 4 failed with "constraints/iam.workloadIdentityPoolProviders": the organisation limits identity providers.
Add https://oidc.vercel.com/${VERCEL_TEAM} to that organisation policy's allowed list, then run this again.
EOF
