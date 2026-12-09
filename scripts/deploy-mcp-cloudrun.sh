#!/usr/bin/env bash
set -euo pipefail

PROJECT_ID="${GOOGLE_CLOUD_PROJECT:-acute-notes}"
REGION="${CLOUD_RUN_REGION:-us-central1}"
SERVICE_NAME="${CLOUD_RUN_SERVICE:-acute-notes-mcp}"
MIN_INSTANCES="${CLOUD_RUN_MIN_INSTANCES:-0}"
REMOTE_PROFILE="${MCP_REMOTE_PROFILE:-restricted}"

ENV_VARS="NODE_ENV=production,AI_HOST_MODE=server,MCP_FEATURE=on,MCP_OAUTH_FEATURE=on,MCP_REMOTE_PROFILE=${REMOTE_PROFILE}"

if [[ -n "${MCP_PUBLIC_BASE_URL:-}" ]]; then
  ENV_VARS="${ENV_VARS},MCP_PUBLIC_BASE_URL=${MCP_PUBLIC_BASE_URL}"
fi

if [[ -n "${MCP_ALLOWED_HOSTS:-}" ]]; then
  ENV_VARS="${ENV_VARS},MCP_ALLOWED_HOSTS=${MCP_ALLOWED_HOSTS}"
fi

if [[ -n "${MCP_OAUTH_REDIRECT_URIS:-}" ]]; then
  ENV_VARS="${ENV_VARS},MCP_OAUTH_REDIRECT_URIS=${MCP_OAUTH_REDIRECT_URIS}"
fi

echo "Deploying ${SERVICE_NAME} to Cloud Run (${PROJECT_ID} / ${REGION})..."
# --max-instances=1 and --session-affinity keep in-memory MCP relays, credentials, and OAuth grants on one instance.
# --timeout=600 and --no-cpu-throttling keep the /api/mcp/bridge NDJSON stream alive between requests.
gcloud run deploy "${SERVICE_NAME}" \
  --quiet \
  --source . \
  --project "${PROJECT_ID}" \
  --region "${REGION}" \
  --platform managed \
  --allow-unauthenticated \
  --memory=1Gi \
  --cpu=1 \
  --min-instances="${MIN_INSTANCES}" \
  --max-instances=1 \
  --session-affinity \
  --no-cpu-throttling \
  --timeout=600 \
  --set-env-vars "${ENV_VARS}"

SERVICE_URL="$(gcloud run services describe "${SERVICE_NAME}" --project "${PROJECT_ID}" --region "${REGION}" --format='value(status.url)')"

if [[ -z "${MCP_PUBLIC_BASE_URL:-}" && -n "${SERVICE_URL}" ]]; then
  echo "Configuring MCP_PUBLIC_BASE_URL=${SERVICE_URL} on ${SERVICE_NAME}..."
  gcloud run services update "${SERVICE_NAME}" \
    --project "${PROJECT_ID}" \
    --region "${REGION}" \
    --update-env-vars "MCP_PUBLIC_BASE_URL=${SERVICE_URL}"
fi

echo ""
echo "Deployment complete:"
echo "  Service URL : ${SERVICE_URL}"
echo "  Health      : ${SERVICE_URL}/api/health"
echo "  MCP (OAuth) : ${SERVICE_URL}/api/mcp"
echo "  MCP (NoAuth): ${SERVICE_URL}/api/mcp/s/<secret-token>"
