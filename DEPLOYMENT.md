# Deployment

## Local
- Prereqs: Node.js 18+.
- Configure `.env` from `.env.example`.
- Run: `npm install` then `node index.js` (listens on `PORT` or 3000).
- Healthcheck: `curl http://localhost:3000/health`.

## Docker
- Build: `docker build -t ms-teams-agent:local .`
- Run: `docker run --env-file ./.env -p 3000:3000 ms-teams-agent:local`
- Image uses Node 20 Alpine and runs `node index.js`.

## Docker Compose
- Dev (file watch): `docker compose up --watch`
  - Uses Compose Watch to sync changes and restart the service.
  - Rebuilds automatically when `package.json` or `package-lock.json` change.
- Prod-like: `docker compose up --build -d`
  - Builds with the Dockerfile and runs detached on port 3000.
  - Config loaded from `.env`.

## Azure Web App (Container)
A helper script builds and deploys to Azure App Service using Azure Container Registry (ACR).

- Prereqs: Azure CLI (`az`), Docker, logged in (`az login`) with subscription selected.
- Script: `scripts/azure/deploy-webapp.sh`
- Configurable env vars:
  - `RG_NAME`, `LOC`, `ACR_NAME`, `APP_NAME`, `IMAGE_TAG` (defaults provided).
- Steps performed:
  1) Create RG and ACR
  2) Build and push image to ACR
  3) Create Linux App Service Plan + Web App
  4) Configure container with ACR credentials
- Output: site URL `https://$APP_NAME.azurewebsites.net`.

After creation, set app settings (in Azure Portal or CLI) for required env keys:
- `TEAMS_INCOMING_WEBHOOK_URL` (optional for /api/teams/notify)
- `TEAMS_OUTGOING_WEBHOOK_SECRET` (base64; optional for /api/teams/webhook)
- `AZURE_TENANT_ID`, `AZURE_CLIENT_ID`, `AZURE_CLIENT_SECRET` (Graph)
- `PUBLIC_BASE_URL` for Graph subscriptions callback (deploy script now auto-sets this from the Container App FQDN)

Validate:
- `GET /health` for liveness
- `GET /health/ready` for readiness (checks Graph creds and `PUBLIC_BASE_URL` when Graph is enabled)
- `POST /api/graph/subscribe` to create Graph subscriptions

Notes:
- Docker/Cloud health checks now use `/health/ready` for safer rollouts.
- Ensure Azure AD credentials are from TS_Teams_Agent. If using Key Vault, set `AZURE_KEY_VAULT_NAME` and the script grants the app MI access.
